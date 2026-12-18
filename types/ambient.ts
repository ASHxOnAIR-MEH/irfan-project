export type TabKey = "pendant" | "recordings" | "intelligence" | "settings";

export type LanguagePreference = "auto" | "en" | "ml" | "mixed";

export interface IntelligenceReport {
  model: string;
  generatedAt: number;
  languageDetected: string;
  executiveSummary: string;
  importantPoints: string[];
  studyNotes: string[];
  actionItems: string[];
  decisions: string[];
  questions: string[];
  transcript?: string;
}

export interface StoredRecording {
  id: string;
  title: string;
  createdAt: number;
  durationSec: number;
  sizeBytes: number;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  source: "imported" | "direct-stream";
  verifiedSize: boolean;
  wavBlob: Blob;
  waveformPeaks: number[];
  report?: IntelligenceReport;
}

export interface PendantTelemetry {
  reachable: boolean;
  transport: "ws-direct" | "http-status" | "unavailable";
  reason?: string;
  state?: string;
  micOk?: boolean;
  micHealth?: string;
  rms?: number;
  peak?: number;
  elapsedMs?: number;
  bufferSeconds?: number;
  wifiClients?: number;
  ledOn?: boolean;
  warningNearLimit?: boolean;
}
