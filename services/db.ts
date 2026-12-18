import { StoredRecording } from "@/types/ambient";
import { inspectWavBlob } from "@/services/wav";

const DB_NAME = "ambient-memory-pendant-pwa";
const DB_VERSION = 1;
const STORE_RECORDINGS = "recordings";
const LEGACY_DB_NAME = "ambient-memory";
let migrationAttempted = false;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_RECORDINGS)) {
        const store = db.createObjectStore(STORE_RECORDINGS, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB."));
  });
}

async function migrateLegacyPilotRecordingsIfPresent(): Promise<void> {
  if (migrationAttempted || typeof window === "undefined" || typeof indexedDB === "undefined") return;
  migrationAttempted = true;
  try {
    if (typeof indexedDB.databases !== "function") return;
    const dbs = await indexedDB.databases();
    if (!dbs.some((d) => d.name === LEGACY_DB_NAME)) {
      return;
    }
    const legacyDb = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(LEGACY_DB_NAME, 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!legacyDb.objectStoreNames.contains("recordings")) {
      legacyDb.close();
      return;
    }
    const legacyRows = await new Promise<Array<{
      id: string;
      title?: string;
      added?: number;
      audio?: Blob;
      analysis?: { report?: string; notes?: string[]; tasks?: string[]; transcript?: string };
    }>>((resolve) => {
      const tx = legacyDb.transaction("recordings", "readonly");
      const req = tx.objectStore("recordings").getAll();
      req.onsuccess = () => resolve((req.result as never[]) || []);
      req.onerror = () => resolve([]);
    });
    legacyDb.close();
    if (!legacyRows.length) return;
    const primaryDb = await openDb();
    const existingIds = await new Promise<Set<string>>((resolve) => {
      const tx = primaryDb.transaction(STORE_RECORDINGS, "readonly");
      const req = tx.objectStore(STORE_RECORDINGS).getAllKeys();
      req.onsuccess = () => resolve(new Set((req.result as string[]) || []));
      req.onerror = () => resolve(new Set());
    });
    for (const row of legacyRows) {
      if (!row?.id || existingIds.has(row.id) || !(row.audio instanceof Blob)) continue;
      const meta = await inspectWavBlob(row.audio);
      await saveRecording({
        id: row.id,
        title: (row.title || "Pilot Recording").replace(/\.wav$/i, ""),
        createdAt: row.added || Date.now(),
        durationSec: meta.durationSec,
        sizeBytes: row.audio.size,
        sampleRate: meta.sampleRate,
        channels: meta.channels,
        bitsPerSample: meta.bitsPerSample,
        source: "imported",
        verifiedSize: meta.verifiedSize,
        wavBlob: row.audio,
        waveformPeaks: meta.waveformPeaks,
        report: row.analysis
          ? {
              model: "legacy-pilot",
              generatedAt: row.added || Date.now(),
              languageDetected: "Auto",
              executiveSummary: row.analysis.report || "",
              importantPoints: row.analysis.notes || [],
              studyNotes: [],
              actionItems: row.analysis.tasks || [],
              decisions: [],
              questions: [],
              transcript: row.analysis.transcript || undefined,
            }
          : undefined,
      });
    }
  } catch {
    // Non-fatal: continue opening primary vault
  }
}

export async function listRecordings(): Promise<StoredRecording[]> {
  await migrateLegacyPilotRecordingsIfPresent();
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, "readonly");
    const req = tx.objectStore(STORE_RECORDINGS).getAll();
    req.onsuccess = () => {
      const items = (req.result as StoredRecording[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveRecording(rec: StoredRecording): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, "readwrite");
    tx.objectStore(STORE_RECORDINGS).put(rec);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteRecording(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, "readwrite");
    tx.objectStore(STORE_RECORDINGS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllRecordings(): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDINGS, "readwrite");
    tx.objectStore(STORE_RECORDINGS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
