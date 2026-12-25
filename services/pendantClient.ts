import { PendantTelemetry } from "@/types/ambient";
import { buildWavHeader, computeWaveformPeaksFromChunks } from "@/services/wav";
import { saveRecording } from "@/services/db";

export const PENDANT_HTTP_URL = "http://192.168.4.1/";
export const PENDANT_WS_URL = "ws://192.168.4.1/ws";
const PKT_MAGIC = 0x414d5031;
// ESP32 RETRANSMIT_RETRY_MS is 1500ms; ACKing every 10 packets (~400ms) keeps a
// 3.75x margin while cutting phone Wi-Fi TX radio wakeups by 60%.
const ACK_EVERY_PACKETS = 10;
const STATS_UI_THROTTLE_MS = 450;

const CRC_TBL = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TBL[i] = c >>> 0;
}

export function crc32Bytes(u8: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TBL[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function crc32UpdateSlice(crc: number, u8: Uint8Array, start: number, end: number): number {
  let c = crc;
  for (let i = start; i < end; i++) {
    c = CRC_TBL[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  }
  return c;
}

function readU16LE(u8: Uint8Array, off: number): number {
  return u8[off] | (u8[off + 1] << 8);
}

function readU32LE(u8: Uint8Array, off: number): number {
  return (u8[off] | (u8[off + 1] << 8) | (u8[off + 2] << 16) | (u8[off + 3] << 24)) >>> 0;
}

export function isMixedContentRestricted(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.protocol === "https:";
}

export async function probeDirectStatus(): Promise<PendantTelemetry> {
  if (isMixedContentRestricted()) {
    return {
      reachable: false,
      transport: "unavailable",
      reason: "HTTPS browser security blocks direct http:// or ws:// calls to 192.168.4.1. Use Open Pendant Controls or the Universal Fallback workflow.",
    };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      reachable: false,
      transport: "unavailable",
      reason: "Browser is currently offline.",
    };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2200);
  try {
    const res = await fetch(`${PENDANT_HTTP_URL}api/status`, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      reachable: true,
      transport: "http-status",
      state: data.state,
      micOk: !!data.micOk,
      micHealth: data.micHealth,
      rms: data.rms,
      peak: data.peak,
      elapsedMs: data.elapsedMs,
      bufferSeconds: data.bufferSeconds,
      wifiClients: data.wifiClients,
      ledOn: !!data.ledOn,
    };
  } catch {
    return {
      reachable: false,
      transport: "unavailable",
      reason: "Pendant unreachable on 192.168.4.1. Join Wi-Fi AmbientPendant-WiFi first.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export interface DirectSessionHandle {
  close: () => void;
  start: (durationSec?: number) => void;
  stop: () => void;
}

export function connectDirectPendant(callbacks: {
  onStatus: (telemetry: PendantTelemetry) => void;
  onAudioStats: (bytesReceived: number, packetsOk: number, missing: number) => void;
  onCompleted: (recordingId: string) => void;
  onError: (msg: string) => void;
  onClosed?: () => void;
}): DirectSessionHandle | null {
  let ws: WebSocket;
  try {
    ws = new WebSocket(PENDANT_WS_URL);
  } catch {
    callbacks.onError(
      "This browser blocks the secure app from linking to the pendant. Use the Android app version of AMBIENT, or import a recording."
    );
    return null;
  }
  ws.binaryType = "arraybuffer";
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let activeSid = "";
  const chunks = new Map<number, ArrayBuffer>();
  let contiguousSeq = -1;
  let highestSeq = -1;
  let totalBytes = 0;
  let missingCount = 0;
  let expectedEnd: { sessionId: string; packetCount: number; sampleCount: number } | null = null;
  let finalizeNackSent = false;
  let finalizing = false;
  let lastStatsPushMs = 0;
  let lastReportedMissing = 0;
  let lastTxMs = 0;

  const sendJson = (obj: Record<string, unknown>) => {
    if (ws.readyState === WebSocket.OPEN) {
      lastTxMs = Date.now();
      ws.send(JSON.stringify(obj));
    }
  };

  const resetSession = (sid: string) => {
    activeSid = sid;
    chunks.clear();
    contiguousSeq = -1;
    highestSeq = -1;
    totalBytes = 0;
    missingCount = 0;
    lastReportedMissing = 0;
    lastStatsPushMs = 0;
    finalizeNackSent = false;
    finalizing = false;
  };

  const tryFinalize = () => {
    if (!expectedEnd || finalizing) return;
    if (chunks.size < expectedEnd.packetCount) {
      if (!finalizeNackSent && activeSid === expectedEnd.sessionId) {
        finalizeNackSent = true;
        const missing: number[] = [];
        for (let s = 0; s < expectedEnd.packetCount && missing.length < 24; s++) {
          if (!chunks.has(s)) missing.push(s);
        }
        if (missing.length > 0) {
          sendJson({ cmd: "NACK_CHUNKS", sessionId: expectedEnd.sessionId, seqs: missing });
        }
      }
      return;
    }

    finalizing = true;
    const fin = expectedEnd;
    expectedEnd = null;

    const ordered: ArrayBuffer[] = new Array(fin.packetCount);
    let orderedLen = 0;
    let pcmBytes = 0;
    for (let i = 0; i < fin.packetCount; i++) {
      const part = chunks.get(i);
      if (part) {
        ordered[orderedLen++] = part;
        pcmBytes += part.byteLength;
      }
    }
    ordered.length = orderedLen;

    // Free packet Map immediately before allocating Blob/IndexedDB write
    chunks.clear();

    const waveformPeaks = computeWaveformPeaksFromChunks(ordered, pcmBytes, 72);
    const header = buildWavHeader(pcmBytes);
    const wavBlob = new Blob([header, ...ordered], { type: "audio/wav" });
    ordered.length = 0;

    const verifiedSize = wavBlob.size === fin.sampleCount * 2 + 44;
    const durationSec = pcmBytes / (16000 * 2);
    const recId = `pendant-${fin.sessionId}`;

    void saveRecording({
      id: recId,
      title: `Pendant ${fin.sessionId}`,
      createdAt: Date.now(),
      durationSec,
      sizeBytes: wavBlob.size,
      sampleRate: 16000,
      channels: 1,
      bitsPerSample: 16,
      source: "direct-stream",
      verifiedSize,
      wavBlob,
      waveformPeaks,
    })
      .then(() => {
        sendJson({
          cmd: "STORAGE_CONFIRMED",
          sessionId: fin.sessionId,
          verified: verifiedSize,
          wavBytes: wavBlob.size,
          packetCount: orderedLen,
        });
        callbacks.onCompleted(recId);
      })
      .catch(() => {
        callbacks.onError("Could not save recording on this device. Free some storage and try again.");
      })
      .finally(() => {
        finalizing = false;
      });
  };

  ws.onopen = () => {
    sendJson({ cmd: "GET_STATUS" });
    // Only send PING when idle so active recording doesn't fire redundant radio wakeups
    pingTimer = setInterval(() => {
      if (Date.now() - lastTxMs >= 3000) {
        sendJson({ cmd: "PING", ts: Date.now() });
      }
    }, 4000);
  };

  ws.onmessage = (ev) => {
    if (typeof ev.data !== "string") {
      const ab = ev.data as ArrayBuffer;
      if (ab.byteLength < 28) return;
      const u8 = new Uint8Array(ab);
      if (readU32LE(u8, 0) !== PKT_MAGIC) return;

      const sidNum = readU32LE(u8, 4);
      const seq = readU32LE(u8, 8);
      const payloadBytes = readU16LE(u8, 20);
      const flags = readU16LE(u8, 22);
      const expectedCrc = readU32LE(u8, 24);
      if (28 + payloadBytes > ab.byteLength || payloadBytes > 2048) return;

      // Two-pass zero-copy CRC-32 directly over header[0..23] and PCM payload
      let crc = crc32UpdateSlice(0xffffffff, u8, 0, 24);
      crc = (crc32UpdateSlice(crc, u8, 28, 28 + payloadBytes) ^ 0xffffffff) >>> 0;
      if (crc !== expectedCrc) {
        missingCount++;
        return;
      }

      const sid = "S" + sidNum.toString(16).toUpperCase().padStart(8, "0");
      if (activeSid !== sid) {
        resetSession(sid);
      }

      const isFinal = (flags & 1) !== 0;
      if (!chunks.has(seq)) {
        chunks.set(seq, ab.slice(28, 28 + payloadBytes));
        totalBytes += payloadBytes;
        if (seq > highestSeq + 1) missingCount++;
        if (seq > highestSeq) highestSeq = seq;
        while (chunks.has(contiguousSeq + 1)) contiguousSeq++;
      }

      if (contiguousSeq >= 0 && (seq % ACK_EVERY_PACKETS === 0 || isFinal)) {
        sendJson({ cmd: "ACK_CHUNK", sessionId: sid, seq: contiguousSeq });
      }

      const now = performance.now();
      if (isFinal || missingCount !== lastReportedMissing || now - lastStatsPushMs >= STATS_UI_THROTTLE_MS) {
        lastStatsPushMs = now;
        lastReportedMissing = missingCount;
        callbacks.onAudioStats(totalBytes, chunks.size, missingCount);
      }

      if (expectedEnd !== null && chunks.size >= expectedEnd.packetCount) {
        tryFinalize();
      }
      return;
    }

    try {
      const msg = JSON.parse(ev.data);
      if (msg.type === "status") {
        callbacks.onStatus({
          reachable: true,
          transport: "ws-direct",
          state: msg.state,
          micOk: !!msg.micOk,
          micHealth: msg.micHealth,
          rms: msg.rms,
          peak: msg.peak,
          elapsedMs: msg.elapsedMs,
          bufferSeconds: msg.bufferSeconds,
          wifiClients: msg.wifiClients,
          ledOn: !!msg.ledOn,
          warningNearLimit: !!msg.warningNearLimit,
        });
      } else if (msg.type === "session_started") {
        resetSession(msg.sessionId);
        expectedEnd = null;
        callbacks.onAudioStats(0, 0, 0);
      } else if (msg.type === "stream_end") {
        expectedEnd = { sessionId: msg.sessionId, packetCount: msg.packetCount || 0, sampleCount: msg.sampleCount || 0 };
        if (contiguousSeq >= 0) sendJson({ cmd: "ACK_CHUNK", sessionId: msg.sessionId, seq: contiguousSeq });
        tryFinalize();
      } else if (msg.type === "error") {
        callbacks.onError(msg.message || "Pendant reported an error.");
      }
    } catch {
      // ignore invalid JSON
    }
  };

  ws.onerror = () => {
    callbacks.onError("Couldn't reach the pendant. Make sure it is switched on and your phone is joined to its Wi-Fi network.");
  };

  ws.onclose = () => {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    callbacks.onClosed?.();
  };

  return {
    close: () => {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      chunks.clear();
      expectedEnd = null;
      try { ws.close(); } catch {}
    },
    start: (durationSec = 0) => sendJson({ cmd: "START_RECORDING", durationSec }),
    stop: () => sendJson({ cmd: "STOP_RECORDING" }),
  };
}
