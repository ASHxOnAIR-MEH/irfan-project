import { PendantTelemetry } from "@/types/ambient";
import { buildWavHeader, inspectWavBlob } from "@/services/wav";
import { saveRecording } from "@/services/db";

export const PENDANT_HTTP_URL = "http://192.168.4.1/";
export const PENDANT_WS_URL = "ws://192.168.4.1/ws";
const PKT_MAGIC = 0x414d5031;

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
  const crcScratch = new Uint8Array(24 + 2048);

  const sendJson = (obj: Record<string, unknown>) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
  };

  const tryFinalize = async () => {
    if (!expectedEnd) return;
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
    const ordered: ArrayBuffer[] = [];
    let pcmBytes = 0;
    for (let i = 0; i < expectedEnd.packetCount; i++) {
      const part = chunks.get(i);
      if (part) {
        ordered.push(part);
        pcmBytes += part.byteLength;
      }
    }
    const header = buildWavHeader(pcmBytes);
    const wavBlob = new Blob([header, ...ordered], { type: "audio/wav" });
    const parsed = await inspectWavBlob(wavBlob);
    const recId = `pendant-${expectedEnd.sessionId}`;
    await saveRecording({
      id: recId,
      title: `Pendant ${expectedEnd.sessionId}`,
      createdAt: Date.now(),
      durationSec: parsed.durationSec,
      sizeBytes: wavBlob.size,
      sampleRate: parsed.sampleRate,
      channels: parsed.channels,
      bitsPerSample: parsed.bitsPerSample,
      source: "direct-stream",
      verifiedSize: wavBlob.size === expectedEnd.sampleCount * 2 + 44,
      wavBlob,
      waveformPeaks: parsed.waveformPeaks,
    });
    sendJson({
      cmd: "STORAGE_CONFIRMED",
      sessionId: expectedEnd.sessionId,
      verified: wavBlob.size === expectedEnd.sampleCount * 2 + 44,
      wavBytes: wavBlob.size,
      packetCount: ordered.length,
    });
    expectedEnd = null;
    callbacks.onCompleted(recId);
  };

  ws.onopen = () => {
    sendJson({ cmd: "GET_STATUS" });
    pingTimer = setInterval(() => sendJson({ cmd: "PING", ts: Date.now() }), 3000);
  };

  ws.onmessage = async (ev) => {
    if (typeof ev.data !== "string") {
      const ab = ev.data as ArrayBuffer;
      if (ab.byteLength < 28) return;
      const dv = new DataView(ab);
      if (dv.getUint32(0, true) !== PKT_MAGIC) return;
      const sidNum = dv.getUint32(4, true);
      const seq = dv.getUint32(8, true);
      const payloadBytes = dv.getUint16(20, true);
      const flags = dv.getUint16(22, true);
      const expectedCrc = dv.getUint32(24, true);
      if (28 + payloadBytes > ab.byteLength || payloadBytes > 2048) return;

      crcScratch.set(new Uint8Array(ab, 0, 24), 0);
      crcScratch.set(new Uint8Array(ab, 28, payloadBytes), 24);
      if (crc32Bytes(crcScratch.subarray(0, 24 + payloadBytes)) !== expectedCrc) {
        missingCount++;
        return;
      }
      const sid = "S" + sidNum.toString(16).toUpperCase().padStart(8, "0");
      if (activeSid !== sid) {
        activeSid = sid;
        chunks.clear();
        contiguousSeq = -1;
        highestSeq = -1;
        totalBytes = 0;
        missingCount = 0;
        finalizeNackSent = false;
      }
      if (!chunks.has(seq)) {
        chunks.set(seq, ab.slice(28, 28 + payloadBytes));
        totalBytes += payloadBytes;
        if (seq > highestSeq + 1) missingCount++;
        if (seq > highestSeq) highestSeq = seq;
        while (chunks.has(contiguousSeq + 1)) contiguousSeq++;
      }
      if (contiguousSeq >= 0 && (seq % 4 === 0 || (flags & 1) !== 0)) {
        sendJson({ cmd: "ACK_CHUNK", sessionId: sid, seq: contiguousSeq });
      }
      callbacks.onAudioStats(totalBytes, chunks.size, missingCount);
      await tryFinalize();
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
        activeSid = msg.sessionId;
        chunks.clear();
        contiguousSeq = -1;
        highestSeq = -1;
        totalBytes = 0;
        missingCount = 0;
        expectedEnd = null;
      } else if (msg.type === "stream_end") {
        expectedEnd = { sessionId: msg.sessionId, packetCount: msg.packetCount || 0, sampleCount: msg.sampleCount || 0 };
        if (contiguousSeq >= 0) sendJson({ cmd: "ACK_CHUNK", sessionId: msg.sessionId, seq: contiguousSeq });
        await tryFinalize();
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
    if (pingTimer) clearInterval(pingTimer);
    callbacks.onClosed?.();
  };

  return {
    close: () => {
      if (pingTimer) clearInterval(pingTimer);
      try { ws.close(); } catch {}
    },
    start: (durationSec = 0) => sendJson({ cmd: "START_RECORDING", durationSec }),
    stop: () => sendJson({ cmd: "STOP_RECORDING" }),
  };
}
