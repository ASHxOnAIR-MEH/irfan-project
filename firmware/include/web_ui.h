#pragma once

// Phase 8 — Lightweight Self-Contained ESP32 Mobile Recorder Interface
// (http://192.168.4.1/) Zero external CDNs, fonts, or scripts: works offline on
// AmbientPendant-WiFi SoftAP.
static const char EMBEDDED_INDEX_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>AMBIENT — Pendant Recorder</title>
<style>
:root{
  --bg:#050807;--surface:#101813;--surface2:#16221b;--line:rgba(0,229,138,.18);
  --emerald:#00E58A;--dark:#073B28;--titanium:#A7B1AD;--text:#F3F7F5;--red:#FF4545;--amber:#F5B742;
}
*{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent;}
body{background:radial-gradient(circle at 50% -10%,rgba(0,229,138,.14),transparent 52%),var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:16px 14px 42px;min-height:100vh;display:flex;justify-content:center;}
.wrap{width:100%;max-width:480px;display:flex;flex-direction:column;gap:14px;}
.hdr{display:flex;justify-content:space-between;align-items:center;padding:4px 2px;}
.brand{display:flex;align-items:center;gap:10px;}
.brand-mark{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,#0d3f2c,#071611);border:1px solid rgba(0,229,138,.4);display:flex;align-items:center;justify-content:center;box-shadow:0 0 18px rgba(0,229,138,.2);}
.brand-title{font-size:15px;font-weight:700;letter-spacing:.18em;color:var(--text);}
.brand-sub{font-size:11px;color:var(--titanium);letter-spacing:.08em;}
.pill{font-size:11px;font-weight:700;letter-spacing:.08em;padding:6px 11px;border-radius:999px;border:1px solid var(--line);background:var(--surface);color:var(--titanium);text-transform:uppercase;}
.pill.ok{color:var(--emerald);border-color:rgba(0,229,138,.45);background:rgba(0,229,138,.1);}
.pill.rec{color:#fff;border-color:rgba(255,69,69,.65);background:rgba(255,69,69,.22);animation:pulse 1.3s infinite;}
.pill.warn{color:var(--amber);border-color:rgba(245,183,66,.5);background:rgba(245,183,66,.12);}
@keyframes pulse{0%,100%{box-shadow:0 0 0 0 rgba(255,69,69,.35);}50%{box-shadow:0 0 0 8px rgba(255,69,69,0);}}
.card{background:linear-gradient(180deg,var(--surface2),var(--surface));border:1px solid var(--line);border-radius:20px;padding:18px;box-shadow:0 12px 34px rgba(0,0,0,.45);}
.hero{display:flex;flex-direction:column;align-items:center;text-align:center;gap:14px;padding:22px 18px;}
.timer{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:38px;font-weight:700;letter-spacing:.04em;}
.timer-sub{font-size:12px;color:var(--titanium);letter-spacing:.06em;}
.ctl-btn{width:108px;height:108px;border-radius:999px;border:2px solid rgba(0,229,138,.55);background:radial-gradient(circle at 35% 30%,rgba(0,229,138,.28),rgba(7,59,40,.9));color:var(--text);font-size:13px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;cursor:pointer;box-shadow:0 0 28px rgba(0,229,138,.24);transition:transform .15s,border-color .15s,background .15s;}
.ctl-btn:active{transform:scale(.96);}
.ctl-btn.recording{border-color:rgba(255,69,69,.85);background:radial-gradient(circle at 35% 30%,rgba(255,69,69,.42),#3a0e10);box-shadow:0 0 32px rgba(255,69,69,.32);}
.ctl-btn:disabled{opacity:.45;cursor:not-allowed;box-shadow:none;}
canvas{width:100%;height:56px;background:rgba(5,8,7,.75);border:1px solid rgba(167,177,173,.16);border-radius:12px;display:block;}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;}
.stat{background:rgba(5,8,7,.55);border:1px solid rgba(167,177,173,.12);border-radius:12px;padding:10px 12px;}
.stat-k{font-size:11px;color:var(--titanium);text-transform:uppercase;letter-spacing:.08em;}
.stat-v{margin-top:4px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:14px;font-weight:600;color:var(--text);}
.notice{border-radius:14px;padding:12px 14px;font-size:13px;line-height:1.45;border:1px solid rgba(0,229,138,.25);background:rgba(7,59,40,.28);color:var(--text);}
.notice.warn{border-color:rgba(245,183,66,.45);background:rgba(245,183,66,.1);color:#ffe4a6;}
.notice.err{border-color:rgba(255,69,69,.45);background:rgba(255,69,69,.12);color:#ffc7c7;}
.btn-row{display:flex;gap:10px;flex-wrap:wrap;}
.btn{flex:1;min-height:46px;border-radius:14px;border:1px solid var(--line);background:rgba(7,59,40,.55);color:var(--text);font-size:14px;font-weight:600;padding:10px 14px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;}
.btn-primary{background:var(--emerald);color:#04130c;border-color:var(--emerald);}
.btn:disabled{opacity:.4;cursor:not-allowed;}
audio{width:100%;height:42px;margin-top:8px;}
.sess{background:rgba(5,8,7,.6);border:1px solid rgba(167,177,173,.15);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;}
.small{font-size:12px;color:var(--titanium);}
.hide{display:none!important;}
</style>
</head>
<body>
<div class="wrap">
  <header class="hdr">
    <div class="brand">
      <div class="brand-mark">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00E58A" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
      </div>
      <div>
        <div class="brand-title">AMBIENT</div>
        <div class="brand-sub">LOCAL PENDANT STREAMER</div>
      </div>
    </div>
    <span id="statePill" class="pill">CONNECTING</span>
  </header>

  <section class="card hero">
    <div>
      <div id="timer" class="timer">00:00</div>
      <div id="remainingText" class="timer-sub">Remaining 10:00 · 16 kHz PCM</div>
    </div>

    <button id="mainBtn" class="ctl-btn" disabled>
      <svg id="mainBtnIcon" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="7"/></svg>
      <span id="mainBtnText">Connecting</span>
    </button>

    <div class="btn-row" style="width:100%;" id="presetRow">
      <button type="button" class="btn preset-btn btn-primary" data-sec="0" style="min-height:34px;padding:6px 8px;font-size:12px;">Manual</button>
      <button type="button" class="btn preset-btn" data-sec="10" style="min-height:34px;padding:6px 8px;font-size:12px;">10s</button>
      <button type="button" class="btn preset-btn" data-sec="120" style="min-height:34px;padding:6px 8px;font-size:12px;">2m</button>
      <button type="button" class="btn preset-btn" data-sec="240" style="min-height:34px;padding:6px 8px;font-size:12px;">4m</button>
      <button type="button" class="btn preset-btn" data-sec="600" style="min-height:34px;padding:6px 8px;font-size:12px;">10m</button>
    </div>

    <canvas id="meter" width="420" height="56"></canvas>

    <div id="limitWarn" class="notice warn hide">
      9:30 reached — recording will auto-finalize at 10:00 (30s left).
    </div>
    <div id="errBanner" class="notice err hide"></div>
  </section>

  <section class="card" style="display:flex;flex-direction:column;gap:10px;">
    <div class="grid">
      <div class="stat"><div class="stat-k">Microphone</div><div id="stMic" class="stat-v">Checking</div></div>
      <div class="stat"><div class="stat-k">Connection</div><div id="stConn" class="stat-v">Offline</div></div>
      <div class="stat"><div class="stat-k">Audio Received</div><div id="stBytes" class="stat-v">0 KB</div></div>
      <div class="stat"><div class="stat-k">Packet Integrity</div><div id="stPkts" class="stat-v">0 / 0 OK</div></div>
    </div>
    <div id="wakeInfo" class="notice">
      Keep this page open and your phone screen awake while recording. Screen Wake Lock status: checking...
    </div>
  </section>

  <section id="outputCard" class="card hide" style="display:flex;flex-direction:column;gap:10px;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong>Completed Recording</strong>
      <span id="wavVerifyBadge" class="pill ok">VERIFIED</span>
    </div>
    <div id="wavSummary" class="small"></div>
    <audio id="player" controls></audio>
    <div class="btn-row">
      <a id="downloadLink" class="btn btn-primary" download="pendant-recording.wav">Download / Save WAV</a>
    </div>
    <div class="small">After downloading the WAV file, switch back to your installed Ambient PWA and tap <b>Import WAV</b>.</div>
  </section>

  <section class="card" style="display:flex;flex-direction:column;gap:10px;">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong>IndexedDB Recovery Cache</strong>
      <button id="refreshCacheBtn" class="btn" style="flex:0;min-height:34px;padding:6px 12px;font-size:12px;">Refresh</button>
    </div>
    <div id="cacheList" class="small">Checking IndexedDB...</div>
  </section>
</div>

<script>
(() => {
  const SAMPLE_RATE = 16000;
  const CHANNELS = 1;
  const BITS = 16;
  const MAX_SECONDS = 600;
  const PKT_MAGIC = 0x414D5031;
  const FLAG_FINAL = 1;
  const DB_NAME = "ambient-pendant-stream-cache";
  const DB_VER = 1;

  // IEEE CRC-32 lookup table
  const CRC_TBL = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TBL[i] = c >>> 0;
  }
  function crc32Bytes(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TBL[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  let db = null;
  function openDb() {
    if (db) return Promise.resolve(db);
    return new Promise((res, rej) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("sessions")) d.createObjectStore("sessions", { keyPath: "sessionId" });
        if (!d.objectStoreNames.contains("chunks")) {
          const cs = d.createObjectStore("chunks", { keyPath: "id" });
          cs.createIndex("bySession", "sessionId", { unique: false });
        }
      };
      req.onsuccess = () => { db = req.result; res(db); };
      req.onerror = () => rej(req.error);
    });
  }

  const els = {
    pill: document.getElementById("statePill"),
    timer: document.getElementById("timer"),
    rem: document.getElementById("remainingText"),
    btn: document.getElementById("mainBtn"),
    btnTxt: document.getElementById("mainBtnText"),
    btnIcon: document.getElementById("mainBtnIcon"),
    meter: document.getElementById("meter"),
    limitWarn: document.getElementById("limitWarn"),
    errBanner: document.getElementById("errBanner"),
    stMic: document.getElementById("stMic"),
    stConn: document.getElementById("stConn"),
    stBytes: document.getElementById("stBytes"),
    stPkts: document.getElementById("stPkts"),
    wakeInfo: document.getElementById("wakeInfo"),
    outputCard: document.getElementById("outputCard"),
    wavVerifyBadge: document.getElementById("wavVerifyBadge"),
    wavSummary: document.getElementById("wavSummary"),
    player: document.getElementById("player"),
    downloadLink: document.getElementById("downloadLink"),
    cacheList: document.getElementById("cacheList"),
    refreshCacheBtn: document.getElementById("refreshCacheBtn")
  };

  let ws = null;
  let reconnectTimer = null;
  let pingTimer = null;
  let wakeLock = null;
  let deviceState = "IDLE";
  let activeSession = null; // { sessionId, seenSeqs:Set, contiguousSeq, receivedBytes, receivedSamples, missingCount, retransmitCount, pendingBatch:[], writing:false }
  let pendingFinalize = null;
  let flushQueue = Promise.resolve();
  let lastWavUrl = null;
  const meterBars = new Array(48).fill(0);

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function showErr(msg) {
    if (!msg) { els.errBanner.classList.add("hide"); els.errBanner.textContent = ""; return; }
    els.errBanner.classList.remove("hide");
    els.errBanner.textContent = msg;
  }

  function drawMeter(rmsNorm) {
    meterBars.shift();
    meterBars.push(Math.min(1, Math.max(0.03, rmsNorm)));
    const ctx = els.meter.getContext("2d");
    const w = els.meter.width, h = els.meter.height;
    ctx.clearRect(0, 0, w, h);
    const barW = w / meterBars.length;
    for (let i = 0; i < meterBars.length; i++) {
      const bh = Math.max(3, meterBars[i] * (h - 10));
      ctx.fillStyle = deviceState === "RECORDING" ? "#00E58A" : "rgba(167,177,173,0.45)";
      ctx.fillRect(i * barW + 2, (h - bh) / 2, Math.max(2, barW - 4), bh);
    }
  }

  async function requestWakeLock() {
    if (!("wakeLock" in navigator)) {
      els.wakeInfo.className = "notice warn";
      els.wakeInfo.textContent = "Screen Wake Lock API is unavailable in this HTTP browser context. Set your phone Auto-Lock to 5+ minutes and keep this page visible while recording.";
      return;
    }
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      els.wakeInfo.className = "notice";
      els.wakeInfo.textContent = "Screen Wake Lock active — keep this page visible during recording.";
      wakeLock.addEventListener("release", () => {
        els.wakeInfo.textContent = "Wake Lock released. Keep screen visible while recording.";
      });
    } catch {
      els.wakeInfo.className = "notice warn";
      els.wakeInfo.textContent = "Browser declined automatic Wake Lock on local HTTP. Keep your screen on and this tab visible during recording.";
    }
  }

  function releaseWakeLock() {
    if (wakeLock) { try { wakeLock.release(); } catch {} wakeLock = null; }
  }

  function createSessionTracker(sessionId) {
    return {
      sessionId,
      seenSeqs: new Set(),
      contiguousSeq: -1,
      highestSeq: -1,
      receivedBytes: 0,
      receivedSamples: 0,
      missingWarnings: 0,
      retransmits: 0,
      pendingBatch: [],
      lastUiMs: 0
    };
  }

  // Reusable scratch buffer prevents per-packet GC churn
  const crcScratch = new Uint8Array(24 + 2048);
  function crc32Slice(u8, len) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < len; i++) c = CRC_TBL[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  let meterPending = -1;
  let meterRafScheduled = false;
  function queueMeterDraw(rmsNorm) {
    meterPending = rmsNorm;
    if (!meterRafScheduled) {
      meterRafScheduled = true;
      requestAnimationFrame(() => {
        meterRafScheduled = false;
        if (meterPending >= 0) drawMeter(meterPending);
      });
    }
  }

  function enqueueBatchFlush(sess, forceAll = false) {
    if (!sess || sess.pendingBatch.length === 0) return flushQueue;
    if (!forceAll && sess.pendingBatch.length < 50) return flushQueue;
    const batch = sess.pendingBatch.splice(0, sess.pendingBatch.length);
    const snap = {
      sessionId: sess.sessionId,
      createdAt: Date.now(),
      state: deviceState,
      receivedPackets: sess.seenSeqs.size,
      contiguousSeq: sess.contiguousSeq,
      highestSeq: sess.highestSeq,
      receivedBytes: sess.receivedBytes,
      receivedSamples: sess.receivedSamples,
      missingWarnings: sess.missingWarnings
    };
    flushQueue = flushQueue.then(async () => {
      const d = await openDb();
      await new Promise((resolve, reject) => {
        const tx = d.transaction(["chunks", "sessions"], "readwrite");
        const cs = tx.objectStore("chunks");
        for (const item of batch) {
          cs.put({
            id: `${item.sessionId}_${String(item.seq).padStart(7, "0")}`,
            sessionId: item.sessionId,
            seq: item.seq,
            sampleOffset: item.sampleOffset,
            pcm: item.pcm
          });
        }
        tx.objectStore("sessions").put(snap);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    }).catch((e) => {
      showErr("IndexedDB write error: " + (e?.message || e));
    });
    return flushQueue;
  }

  function buildWavHeader(pcmBytes) {
    const buf = new ArrayBuffer(44);
    const v = new DataView(buf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, "RIFF");
    v.setUint32(4, 36 + pcmBytes, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, CHANNELS, true);
    v.setUint32(24, SAMPLE_RATE, true);
    v.setUint32(28, SAMPLE_RATE * CHANNELS * (BITS / 8), true);
    v.setUint16(32, CHANNELS * (BITS / 8), true);
    v.setUint16(34, BITS, true);
    writeStr(36, "data");
    v.setUint32(40, pcmBytes, true);
    return buf;
  }

  async function buildWavFromIndexedDb(sessionId, expectedSamples, expectedPackets) {
    const d = await openDb();
    const chunks = await new Promise((resolve, reject) => {
      const tx = d.transaction(["chunks"], "readonly");
      const idx = tx.objectStore("chunks").index("bySession");
      const req = idx.getAll(IDBKeyRange.only(sessionId));
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    chunks.sort((a, b) => a.seq - b.seq);
    let totalPcm = 0;
    const parts = [];
    let gapCount = 0;
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].seq !== i) gapCount++;
      totalPcm += chunks[i].pcm.byteLength;
      parts.push(chunks[i].pcm);
    }
    const header = buildWavHeader(totalPcm);
    const wavBlob = new Blob([header, ...parts], { type: "audio/wav" });
    const expectedWavBytes = expectedSamples ? (expectedSamples * 2 + 44) : wavBlob.size;
    const exactMatch = (expectedSamples ? (wavBlob.size === expectedWavBytes && chunks.length === expectedPackets) : (chunks.length > 0)) && gapCount === 0;
    return { wavBlob, totalPcm, packetCount: chunks.length, expectedWavBytes, exactMatch, gapCount };
  }

  function showCompletedWav(sessionId, built, noteText) {
    if (lastWavUrl) URL.revokeObjectURL(lastWavUrl);
    lastWavUrl = URL.createObjectURL(built.wavBlob);
    els.outputCard.classList.remove("hide");
    els.player.preload = "auto";
    els.player.src = lastWavUrl;
    els.player.load();
    const fname = `ambient-${sessionId}.wav`;
    els.downloadLink.href = lastWavUrl;
    els.downloadLink.download = fname;
    const durSec = (built.totalPcm / (SAMPLE_RATE * 2)).toFixed(2);
    els.wavVerifyBadge.textContent = built.exactMatch ? "SIZE VERIFIED" : "PARTIAL / RECOVERED";
    els.wavVerifyBadge.className = "pill " + (built.exactMatch ? "ok" : "warn");
    els.wavSummary.textContent = `${fname} · ${durSec}s · ${built.wavBlob.size.toLocaleString()} bytes (${built.packetCount} packets)${noteText ? " · " + noteText : ""}`;
  }

  async function refreshCacheList() {
    try {
      const d = await openDb();
      const list = await new Promise((resolve, reject) => {
        const tx = d.transaction(["sessions"], "readonly");
        const req = tx.objectStore("sessions").getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      if (!list.length) {
        els.cacheList.textContent = "No cached pendant sessions in IndexedDB yet.";
        return;
      }
      els.cacheList.innerHTML = "";
      for (const s of list.slice(0, 6)) {
        const div = document.createElement("div");
        div.className = "sess";
        const sec = ((s.receivedBytes || 0) / 32000).toFixed(1);
        div.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;"><b>${s.sessionId}</b><span class="small">${sec}s · ${((s.receivedBytes||0)+44).toLocaleString()} B</span></div><div class="small">State: ${s.state || "CACHED"} · Packets: ${s.receivedPackets || 0}</div>`;
        const row = document.createElement("div");
        row.className = "btn-row";
        const expBtn = document.createElement("button");
        expBtn.className = "btn";
        expBtn.textContent = "Build & Recover WAV";
        expBtn.onclick = async () => {
          const built = await buildWavFromIndexedDb(s.sessionId, s.expectedSamples || 0, s.expectedPackets || 0);
          showCompletedWav(s.sessionId, built, built.gapCount ? `${built.gapCount} missing packet(s)` : "Recovered from IndexedDB");
        };
        const delBtn = document.createElement("button");
        delBtn.className = "btn";
        delBtn.textContent = "Clear";
        delBtn.onclick = async () => {
          const tx = d.transaction(["sessions", "chunks"], "readwrite");
          tx.objectStore("sessions").delete(s.sessionId);
          const idx = tx.objectStore("chunks").index("bySession");
          idx.openCursor(IDBKeyRange.only(s.sessionId)).onsuccess = (ev) => {
            const c = ev.target.result; if (c) { c.delete(); c.continue(); }
          };
          tx.oncomplete = () => refreshCacheList();
        };
        row.appendChild(expBtn);
        row.appendChild(delBtn);
        div.appendChild(row);
        els.cacheList.appendChild(div);
      }
    } catch (e) {
      els.cacheList.textContent = "IndexedDB unavailable: " + (e?.message || e);
    }
  }
  els.refreshCacheBtn.onclick = refreshCacheList;

  function updateControlsUi(status) {
    deviceState = status.state || deviceState;
    els.pill.textContent = deviceState;
    els.pill.className = "pill " + (
      deviceState === "RECORDING" ? "rec" :
      deviceState === "READY" || deviceState === "COMPLETED" ? "ok" :
      deviceState === "RECONNECTING" || deviceState === "FINALIZING" ? "warn" : ""
    );

    const micOk = !!status.micOk;
    els.stMic.textContent = micOk ? "READY" : (status.micError || "ERR");
    els.stMic.style.color = micOk ? "#00E58A" : "#FF4545";

    const elapsedSec = Math.floor((status.elapsedMs || 0) / 1000);
    const remSec = Math.max(0, MAX_SECONDS - elapsedSec);
    els.timer.textContent = fmtTime(elapsedSec);
    els.rem.textContent = `Remaining ${fmtTime(remSec)} · Buffer ${Math.round(status.bufferSeconds || 0)}s PSRAM`;
    els.limitWarn.classList.toggle("hide", !(deviceState === "RECORDING" && elapsedSec >= 570));

    if (typeof status.rms === "number") {
      drawMeter(Math.min(1, status.rms / 8000));
    }

    const isRec = deviceState === "RECORDING" || deviceState === "RECONNECTING";
    const isFin = deviceState === "FINALIZING";
    const connected = ws && ws.readyState === WebSocket.OPEN;

    els.btn.disabled = !connected || isFin || (!isRec && !micOk);
    els.btn.classList.toggle("recording", isRec);
    if (!connected) {
      els.btnTxt.textContent = "Connecting";
    } else if (isFin) {
      els.btnTxt.textContent = "Saving...";
    } else if (isRec) {
      els.btnTxt.textContent = "Stop & Save";
      els.btnIcon.innerHTML = '<rect x="6" y="6" width="12" height="12" rx="2"/>';
    } else {
      els.btnTxt.textContent = "Start";
      els.btnIcon.innerHTML = '<circle cx="12" cy="12" r="7"/>';
    }
  }

  function updatePacketStatsUi() {
    if (!activeSession) return;
    els.stBytes.textContent = `${(activeSession.receivedBytes / 1024).toFixed(1)} KB`;
    els.stPkts.textContent = activeSession.missingWarnings > 0
      ? `${activeSession.seenSeqs.size} OK (${activeSession.missingWarnings} gap)`
      : `${activeSession.seenSeqs.size} OK · 0 loss`;
    els.stPkts.style.color = activeSession.missingWarnings > 0 ? "#F5B742" : "#00E58A";
  }

  function sendJson(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  function handleBinaryPacketSync(arrayBuf) {
    if (arrayBuf.byteLength < 28) return;
    const dv = new DataView(arrayBuf);
    const magic = dv.getUint32(0, true);
    if (magic !== PKT_MAGIC) return;

    const sessNum = dv.getUint32(4, true);
    const seq = dv.getUint32(8, true);
    const sampleLo = dv.getUint32(12, true);
    const sampleHi = dv.getUint32(16, true);
    const sampleOffset = sampleHi * 4294967296 + sampleLo;
    const payloadBytes = dv.getUint16(20, true);
    const flags = dv.getUint16(22, true);
    const expectedCrc = dv.getUint32(24, true);

    if (28 + payloadBytes > arrayBuf.byteLength || payloadBytes > 2048) return;

    // Zero-allocation CRC-32 validation over header[0..23] + payload
    crcScratch.set(new Uint8Array(arrayBuf, 0, 24), 0);
    crcScratch.set(new Uint8Array(arrayBuf, 28, payloadBytes), 24);
    if (crc32Slice(crcScratch, 24 + payloadBytes) !== expectedCrc) {
      if (activeSession) activeSession.missingWarnings++;
      return;
    }

    const sidStr = "S" + sessNum.toString(16).toUpperCase().padStart(8, "0");
    if (!activeSession || activeSession.sessionId !== sidStr) {
      activeSession = createSessionTracker(sidStr);
    }

    const pcmCopy = arrayBuf.slice(28, 28 + payloadBytes);
    if (!activeSession.seenSeqs.has(seq)) {
      activeSession.seenSeqs.add(seq);
      activeSession.receivedBytes += payloadBytes;
      activeSession.receivedSamples += Math.floor(payloadBytes / 2);
      if (seq > activeSession.highestSeq) {
        if (seq > activeSession.highestSeq + 1) activeSession.missingWarnings++;
        activeSession.highestSeq = seq;
      }
      while (activeSession.seenSeqs.has(activeSession.contiguousSeq + 1)) {
        activeSession.contiguousSeq++;
      }
      activeSession.pendingBatch.push({ sessionId: sidStr, seq, sampleOffset, pcm: pcmCopy });

      // Non-blocking background IndexedDB batch commit (every 50 packets = ~2s)
      if ((flags & FLAG_FINAL) !== 0 || activeSession.pendingBatch.length >= 50) {
        enqueueBatchFlush(activeSession, (flags & FLAG_FINAL) !== 0);
      }

      if (payloadBytes >= 64 && (seq % 2 === 0)) {
        let sum = 0;
        const pDv = new DataView(pcmCopy);
        let cnt = 0;
        for (let off = 0; off < payloadBytes; off += 16) {
          const s = pDv.getInt16(off, true);
          sum += s * s; cnt++;
        }
        if (cnt > 0) queueMeterDraw(Math.sqrt(sum / cnt) / 6000);
      }
    }

    if (activeSession.contiguousSeq >= 0 && (seq % 4 === 0 || (flags & FLAG_FINAL) !== 0)) {
      sendJson({ cmd: "ACK_CHUNK", sessionId: sidStr, seq: activeSession.contiguousSeq });
    }

    const now = performance.now();
    if ((flags & FLAG_FINAL) !== 0 || now - activeSession.lastUiMs >= 160) {
      activeSession.lastUiMs = now;
      updatePacketStatsUi();
    }

    if (pendingFinalize && pendingFinalize.sessionId === sidStr && activeSession.seenSeqs.size >= pendingFinalize.packetCount) {
      finalizeAndVerifyStorage();
    }
  }

  async function finalizeAndVerifyStorage() {
    if (!pendingFinalize || !activeSession) return;
    const fin = pendingFinalize;
    if (activeSession.seenSeqs.size < fin.packetCount) return; // wait briefly for trailing flush/retransmit

    pendingFinalize = null;
    await enqueueBatchFlush(activeSession, true);

    const d = await openDb();
    await new Promise((resolve) => {
      const tx = d.transaction(["sessions"], "readwrite");
      tx.objectStore("sessions").put({
        sessionId: fin.sessionId,
        createdAt: Date.now(),
        state: "VERIFYING",
        expectedPackets: fin.packetCount,
        expectedSamples: fin.sampleCount,
        receivedPackets: activeSession.seenSeqs.size,
        receivedBytes: activeSession.receivedBytes,
        receivedSamples: activeSession.receivedSamples
      });
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });

    const built = await buildWavFromIndexedDb(fin.sessionId, fin.sampleCount, fin.packetCount);
    const ok = built.exactMatch;
    sendJson({
      cmd: "STORAGE_CONFIRMED",
      sessionId: fin.sessionId,
      verified: ok,
      wavBytes: built.wavBlob.size,
      packetCount: built.packetCount
    });
    showCompletedWav(fin.sessionId, built, ok ? "Exact size match" : "Mismatch");
    releaseWakeLock();
    refreshCacheList();
  }

  function connectWs() {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    const url = `ws://${location.host}/ws`;
    ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";

    ws.onopen = () => {
      els.stConn.textContent = "WS Connected";
      els.stConn.style.color = "#00E58A";
      showErr("");
      if (activeSession && (deviceState === "RECORDING" || deviceState === "RECONNECTING" || deviceState === "FINALIZING")) {
        sendJson({ cmd: "RESUME_SESSION", sessionId: activeSession.sessionId, lastContiguousSeq: activeSession.contiguousSeq });
      }
      sendJson({ cmd: "GET_STATUS" });
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => sendJson({ cmd: "PING", ts: Date.now() }), 3000);
    };

    ws.onmessage = async (ev) => {
      if (typeof ev.data !== "string") {
        handleBinaryPacketSync(ev.data);
        return;
      }
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }

      if (msg.type === "status") {
        updateControlsUi(msg);
      } else if (msg.type === "session_started") {
        activeSession = createSessionTracker(msg.sessionId);
        pendingFinalize = null;
        els.outputCard.classList.add("hide");
        showErr("");
        updatePacketStatsUi();
        requestWakeLock();
      } else if (msg.type === "stream_end") {
        pendingFinalize = {
          sessionId: msg.sessionId,
          packetCount: msg.packetCount || 0,
          sampleCount: msg.sampleCount || 0
        };
        if (activeSession && activeSession.contiguousSeq >= 0) {
          sendJson({ cmd: "ACK_CHUNK", sessionId: activeSession.sessionId, seq: activeSession.contiguousSeq });
        }
        if (activeSession && activeSession.seenSeqs.size >= pendingFinalize.packetCount) {
          await finalizeAndVerifyStorage();
        } else {
          // Request ONLY missing sequences surgically rather than re-streaming already received packets
          const missing = [];
          const totalPkts = pendingFinalize.packetCount || 0;
          for (let s = 0; s < totalPkts && missing.length < 24; s++) {
            if (!activeSession || !activeSession.seenSeqs.has(s)) missing.push(s);
          }
          if (missing.length > 0) {
            sendJson({ cmd: "NACK_CHUNKS", sessionId: msg.sessionId, seqs: missing });
          } else {
            sendJson({ cmd: "RESUME_SESSION", sessionId: msg.sessionId, lastContiguousSeq: activeSession ? activeSession.contiguousSeq : -1 });
          }
          setTimeout(async () => {
            if (pendingFinalize && pendingFinalize.sessionId === msg.sessionId && activeSession) {
              await enqueueBatchFlush(activeSession, true);
              const built = await buildWavFromIndexedDb(msg.sessionId, msg.sampleCount, msg.packetCount);
              showCompletedWav(msg.sessionId, built, `Missing ${Math.max(0, (msg.packetCount||0) - built.packetCount)} packet(s)`);
              sendJson({ cmd: "STORAGE_CONFIRMED", sessionId: msg.sessionId, verified: built.exactMatch, wavBytes: built.wavBlob.size, packetCount: built.packetCount });
              pendingFinalize = null;
              releaseWakeLock();
              refreshCacheList();
            }
          }, 3000);
        }
      } else if (msg.type === "error") {
        showErr(msg.message || "Pendant error");
        releaseWakeLock();
      }
    };

    ws.onclose = () => {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      els.stConn.textContent = "Reconnecting...";
      els.stConn.style.color = "#F5B742";
      els.btn.disabled = true;
      if (!reconnectTimer) reconnectTimer = setTimeout(connectWs, 1000);
    };
  }

  let targetDurationSec = 0;
  document.querySelectorAll(".preset-btn").forEach((b) => {
    b.onclick = () => {
      targetDurationSec = Number(b.getAttribute("data-sec") || "0");
      document.querySelectorAll(".preset-btn").forEach((x) => x.classList.remove("btn-primary"));
      b.classList.add("btn-primary");
    };
  });

  els.btn.onclick = () => {
    if (deviceState === "RECORDING" || deviceState === "RECONNECTING") {
      sendJson({ cmd: "STOP_RECORDING" });
    } else {
      sendJson({ cmd: "START_RECORDING", durationSec: targetDurationSec });
    }
  };

  requestWakeLock();
  refreshCacheList();
  connectWs();
})();
</script>
</body>
</html>)rawliteral";
