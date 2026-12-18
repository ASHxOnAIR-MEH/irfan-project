import assert from "node:assert/strict";

const SAMPLE_RATE = 16000;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;
const BYTES_PER_SECOND = SAMPLE_RATE * CHANNELS * (BITS_PER_SAMPLE / 8); // 32,000 B/s
const WAV_HEADER_BYTES = 44;
const PKT_MAGIC = 0x414d5031;

// Exact mirror of firmware AudioStreamManager::crc32Update & browser CRC_TBL
const CRC_TBL = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TBL[i] = c >>> 0;
}
function crc32Bytes(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC_TBL[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function packAudioPacket({ sessionId, seq, sampleOffset, pcmBytes, flags }) {
  const buf = new ArrayBuffer(28 + pcmBytes.byteLength);
  const dv = new DataView(buf);
  dv.setUint32(0, PKT_MAGIC, true);
  dv.setUint32(4, sessionId, true);
  dv.setUint32(8, seq, true);
  dv.setUint32(12, sampleOffset >>> 0, true);
  dv.setUint32(16, Math.floor(sampleOffset / 4294967296), true);
  dv.setUint16(20, pcmBytes.byteLength, true);
  dv.setUint16(22, flags, true);
  new Uint8Array(buf, 28).set(pcmBytes);

  const checkBuf = new Uint8Array(24 + pcmBytes.byteLength);
  checkBuf.set(new Uint8Array(buf, 0, 24), 0);
  checkBuf.set(pcmBytes, 24);
  dv.setUint32(24, crc32Bytes(checkBuf), true);
  return new Uint8Array(buf);
}

function unpackAndValidatePacket(frame) {
  if (frame.byteLength < 28) return { valid: false, reason: "SHORT_FRAME" };
  const dv = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  if (dv.getUint32(0, true) !== PKT_MAGIC) return { valid: false, reason: "BAD_MAGIC" };
  const sessionId = dv.getUint32(4, true);
  const seq = dv.getUint32(8, true);
  const sampleOffset = dv.getUint32(16, true) * 4294967296 + dv.getUint32(12, true);
  const payloadBytes = dv.getUint16(20, true);
  const flags = dv.getUint16(22, true);
  const expectedCrc = dv.getUint32(24, true);
  if (28 + payloadBytes > frame.byteLength) return { valid: false, reason: "TRUNCATED_PAYLOAD" };

  const checkBuf = new Uint8Array(24 + payloadBytes);
  checkBuf.set(frame.subarray(0, 24), 0);
  checkBuf.set(frame.subarray(28, 28 + payloadBytes), 24);
  if (crc32Bytes(checkBuf) !== expectedCrc) return { valid: false, reason: "CRC_MISMATCH" };
  return { valid: true, sessionId, seq, sampleOffset, payloadBytes, flags, pcm: frame.subarray(28, 28 + payloadBytes) };
}

function buildWavHeader(pcmBytes) {
  const buf = new ArrayBuffer(WAV_HEADER_BYTES);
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
  v.setUint32(28, BYTES_PER_SECOND, true);
  v.setUint16(32, CHANNELS * (BITS_PER_SAMPLE / 8), true);
  v.setUint16(34, BITS_PER_SAMPLE, true);
  writeStr(36, "data");
  v.setUint32(40, pcmBytes, true);
  return new Uint8Array(buf);
}

// 1. Verify expected uninterrupted WAV file sizes (Phase 8 & 13)
const expectedSizes = [
  { label: "10 seconds", sec: 10, bytes: 320044 },
  { label: "2 minutes", sec: 120, bytes: 3840044 },
  { label: "4 minutes", sec: 240, bytes: 7680044 },
  { label: "10 minutes", sec: 600, bytes: 19200044 },
];
for (const tc of expectedSizes) {
  const pcmLen = tc.sec * BYTES_PER_SECOND;
  const hdr = buildWavHeader(pcmLen);
  const dv = new DataView(hdr.buffer);
  assert.equal(hdr.byteLength + pcmLen, tc.bytes, `${tc.label} WAV total byte count`);
  assert.equal(dv.getUint32(4, true), tc.bytes - 8, `${tc.label} RIFF chunk size`);
  assert.equal(dv.getUint32(40, true), pcmLen, `${tc.label} data chunk size`);
}

// 2. Verify binary packet packing, CRC validation & corruption rejection
const pcm = new Uint8Array(960);
pcm.fill(0x5a);
const pkt = packAudioPacket({ sessionId: 0x1234abcd, seq: 7, sampleOffset: 3360, pcmBytes: pcm, flags: 0 });
assert.equal(pkt.byteLength, 988);
const decoded = unpackAndValidatePacket(pkt);
assert.equal(decoded.valid, true);
assert.equal(decoded.seq, 7);
assert.equal(decoded.sampleOffset, 3360);
assert.equal(decoded.payloadBytes, 960);

const corrupted = new Uint8Array(pkt);
corrupted[100] ^= 0xff;
assert.equal(unpackAndValidatePacket(corrupted).reason, "CRC_MISMATCH");

// 3. Verify deduplication, missing-packet gap detection & interrupted session integrity check
function simulateReceiver(frames, expectedPacketCount) {
  const seen = new Map();
  let contiguous = -1;
  let missingGaps = 0;
  let duplicates = 0;
  for (const f of frames) {
    const u = unpackAndValidatePacket(f);
    if (!u.valid) continue;
    if (seen.has(u.seq)) {
      duplicates++;
      continue;
    }
    if (u.seq > seen.size && u.seq > contiguous + 1) missingGaps++;
    seen.set(u.seq, u.pcm);
    while (seen.has(contiguous + 1)) contiguous++;
  }
  return {
    receivedPackets: seen.size,
    contiguous,
    missingGaps,
    duplicates,
    complete: seen.size === expectedPacketCount && contiguous === expectedPacketCount - 1,
  };
}

const p0 = packAudioPacket({ sessionId: 1, seq: 0, sampleOffset: 0, pcmBytes: pcm, flags: 0 });
const p1 = packAudioPacket({ sessionId: 1, seq: 1, sampleOffset: 480, pcmBytes: pcm, flags: 0 });
const p2 = packAudioPacket({ sessionId: 1, seq: 2, sampleOffset: 960, pcmBytes: pcm, flags: 1 });

// Drop p1 initially -> incomplete & gap detected
const interrupted = simulateReceiver([p0, p2], 3);
assert.equal(interrupted.complete, false);
assert.equal(interrupted.contiguous, 0);
assert.equal(interrupted.missingGaps, 1);

// Retransmit p1 + duplicate p2 -> recovers cleanly to complete!
const recovered = simulateReceiver([p0, p2, p1, p2], 3);
assert.equal(recovered.complete, true);
assert.equal(recovered.duplicates, 1);
assert.equal(recovered.receivedPackets, 3);

// 4. Verify Gemini upload threshold logic
function selectUploadMode(wavBytes) {
  const estInline = Math.ceil((wavBytes * 4) / 3) + 2048;
  return wavBytes <= 13_500_000 && estInline < 19_000_000 ? "inlineData" : "filesApi";
}
assert.equal(selectUploadMode(320044), "inlineData");
assert.equal(selectUploadMode(7680044), "inlineData");
assert.equal(selectUploadMode(19200044), "filesApi");

console.log("ALL PROTOCOL, WAV SIZE, CORRUPTION, GAP/DUPLICATE RECOVERY, AND UPLOAD MODE TESTS PASSED!");
