export interface ParsedWavMeta {
  valid: boolean;
  reason?: string;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  dataBytes: number;
  durationSec: number;
  verifiedSize: boolean;
  waveformPeaks: number[];
}

export function buildWavHeader(pcmBytes: number, sampleRate = 16000, channels = 1, bitsPerSample = 16): ArrayBuffer {
  const buf = new ArrayBuffer(44);
  const v = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  v.setUint32(4, 36 + pcmBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * channels * (bitsPerSample / 8), true);
  v.setUint16(32, channels * (bitsPerSample / 8), true);
  v.setUint16(34, bitsPerSample, true);
  writeStr(36, "data");
  v.setUint32(40, pcmBytes, true);
  return buf;
}

export async function inspectWavBlob(blob: Blob, barCount = 72): Promise<ParsedWavMeta> {
  if (blob.size < 44) {
    return {
      valid: false,
      reason: "File is smaller than 44-byte WAV header.",
      sampleRate: 16000,
      channels: 1,
      bitsPerSample: 16,
      dataBytes: 0,
      durationSec: 0,
      verifiedSize: false,
      waveformPeaks: new Array(barCount).fill(0.06),
    };
  }

  const headBuf = await blob.slice(0, Math.min(blob.size, 4096)).arrayBuffer();
  const dv = new DataView(headBuf);
  const tag = (off: number) =>
    String.fromCharCode(dv.getUint8(off), dv.getUint8(off + 1), dv.getUint8(off + 2), dv.getUint8(off + 3));

  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") {
    return {
      valid: false,
      reason: "Not a valid RIFF/WAVE audio file.",
      sampleRate: 16000,
      channels: 1,
      bitsPerSample: 16,
      dataBytes: 0,
      durationSec: 0,
      verifiedSize: false,
      waveformPeaks: new Array(barCount).fill(0.06),
    };
  }

  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let sampleRate = 16000;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataBytes = Math.max(0, blob.size - 44);

  while (offset + 8 <= headBuf.byteLength) {
    const id = tag(offset);
    const size = dv.getUint32(offset + 4, true);
    if (id === "fmt " && offset + 24 <= headBuf.byteLength) {
      audioFormat = dv.getUint16(offset + 8, true);
      channels = dv.getUint16(offset + 10, true);
      sampleRate = dv.getUint32(offset + 12, true);
      bitsPerSample = dv.getUint16(offset + 22, true);
    } else if (id === "data") {
      dataOffset = offset + 8;
      dataBytes = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || channels < 1 || sampleRate <= 0) {
    return {
      valid: false,
      reason: `Unsupported WAV encoding (fmt=${audioFormat}, ${bitsPerSample}-bit, ${channels}ch). Expected 16-bit PCM WAV.`,
      sampleRate,
      channels,
      bitsPerSample,
      dataBytes,
      durationSec: 0,
      verifiedSize: false,
      waveformPeaks: new Array(barCount).fill(0.08),
    };
  }

  const bytesPerSec = sampleRate * channels * (bitsPerSample / 8);
  const actualDataBytes = Math.max(0, Math.min(dataBytes, blob.size - dataOffset));
  const durationSec = bytesPerSec > 0 ? actualDataBytes / bytesPerSec : 0;
  const verifiedSize = blob.size === dataOffset + dataBytes && dataBytes > 0;

  // Compute waveform peaks with minimal async IPC overhead (single read for <= 4 MB WAVs,
  // capped slices for large 19.2 MB files so phone CPU and RAM stay cool).
  const peaks: number[] = [];
  const totalSamples = Math.floor(actualDataBytes / 2);
  const stepSamples = Math.max(1, Math.floor(totalSamples / barCount));

  if (actualDataBytes > 0 && actualDataBytes <= 4_000_000) {
    const pcmBuf = await blob.slice(dataOffset, dataOffset + actualDataBytes).arrayBuffer();
    const evenBytes = pcmBuf.byteLength & ~1;
    const samples = new Int16Array(pcmBuf, 0, evenBytes >> 1);
    const stride = totalSamples > 500_000 ? 4 : 2;
    for (let b = 0; b < barCount; b++) {
      const start = b * stepSamples;
      const end = Math.min(samples.length, b === barCount - 1 ? samples.length : start + stepSamples);
      let maxAmp = 0;
      for (let i = start; i < end; i += stride) {
        const v = samples[i];
        const abs = v < 0 ? -v : v;
        if (abs > maxAmp) maxAmp = abs;
      }
      peaks.push(Math.max(0.04, Math.min(1, maxAmp / 22000)));
    }
  } else {
    for (let b = 0; b < barCount; b++) {
      const sampleStart = b * stepSamples;
      const byteStart = dataOffset + sampleStart * 2;
      if (byteStart >= blob.size) {
        peaks.push(0.04);
        continue;
      }
      const readBytes = Math.min(Math.max(2, Math.min(stepSamples * 2, 1024)), blob.size - byteStart);
      const evenLen = readBytes & ~1;
      if (evenLen <= 0) {
        peaks.push(0.04);
        continue;
      }
      const sliceBuf = await blob.slice(byteStart, byteStart + evenLen).arrayBuffer();
      const sdv = new DataView(sliceBuf);
      let maxAmp = 0;
      for (let i = 0; i + 1 < sliceBuf.byteLength; i += 2) {
        const val = Math.abs(sdv.getInt16(i, true));
        if (val > maxAmp) maxAmp = val;
      }
      peaks.push(Math.max(0.04, Math.min(1, maxAmp / 22000)));
    }
  }

  return {
    valid: true,
    sampleRate,
    channels,
    bitsPerSample,
    dataBytes: actualDataBytes,
    durationSec,
    verifiedSize,
    waveformPeaks: peaks,
  };
}

/**
 * Computes normalized waveform peaks directly from already-received PCM chunks
 * in memory (zero Blob.slice IPC calls, minimal allocations).
 */
export function computeWaveformPeaksFromChunks(
  chunks: ArrayBuffer[],
  totalPcmBytes: number,
  barCount = 72
): number[] {
  const peaks = new Array<number>(barCount).fill(0.04);
  const totalSamples = Math.floor(totalPcmBytes / 2);
  if (totalSamples <= 0 || chunks.length === 0) return peaks;

  const samplesPerBar = totalSamples / barCount;
  let globalSample = 0;

  for (let c = 0; c < chunks.length; c++) {
    const ab = chunks[c];
    const evenBytes = ab.byteLength & ~1;
    if (evenBytes === 0) continue;
    const samples = new Int16Array(ab, 0, evenBytes >> 1);
    // Stride samples on very long recordings (> ~2 min) to keep peak scan sub-millisecond
    const stride = totalSamples > 2_000_000 ? 8 : totalSamples > 600_000 ? 4 : 2;
    for (let i = 0; i < samples.length; i += stride) {
      const bar = Math.min(barCount - 1, Math.floor((globalSample + i) / samplesPerBar));
      const v = samples[i];
      const abs = v < 0 ? -v : v;
      const norm = abs / 22000;
      if (norm > peaks[bar]) peaks[bar] = norm > 1 ? 1 : norm;
    }
    globalSample += samples.length;
  }

  return peaks;
}

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}
