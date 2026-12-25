"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Radio, Disc, BrainCircuit, Settings as SettingsIcon } from "lucide-react";
import { LanguagePreference, PendantTelemetry, StoredRecording, TabKey } from "@/types/ambient";
import { clearAllRecordings, deleteRecording, listRecordings, saveRecording } from "@/services/db";
import { inspectWavBlob } from "@/services/wav";
import { analyzeRecordingWithGemini, DEFAULT_GEMINI_MODEL, validateGeminiKey } from "@/services/gemini";
import { connectDirectPendant, DirectSessionHandle } from "@/services/pendantClient";
import { PendantScreen } from "@/components/PendantScreen";
import { RecordingsScreen } from "@/components/RecordingsScreen";
import { IntelligenceScreen } from "@/components/IntelligenceScreen";
import { SettingsScreen } from "@/components/SettingsScreen";

export default function HomePage() {
  const [tab, setTab] = useState<TabKey>("pendant");
  const [recordings, setRecordings] = useState<StoredRecording[]>([]);
  const [activeRecId, setActiveRecId] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState("");
  const [rememberKey, setRememberKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState(DEFAULT_GEMINI_MODEL);
  const [languagePref, setLanguagePref] = useState<LanguagePreference>("auto");
  const [includeTranscript, setIncludeTranscript] = useState(false);
  const [durationSec, setDurationSec] = useState(0);

  const [telemetry, setTelemetry] = useState<PendantTelemetry>({ reachable: false, transport: "unavailable" });
  const [directConnected, setDirectConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState("");
  const [lastRecordedId, setLastRecordedId] = useState<string | null>(null);
  const [directAudioStats, setDirectAudioStats] = useState<{ bytes: number; packets: number; missing: number } | null>(null);
  const directHandleRef = useRef<DirectSessionHandle | null>(null);

  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [pendingAnalyzeRec, setPendingAnalyzeRec] = useState<StoredRecording | null>(null);
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);
  const [swStatus, setSwStatus] = useState("Checking...");
  const [online, setOnline] = useState(true);

  const showToast = useCallback((kind: "ok" | "err", msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ kind, msg });
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshLibrary = useCallback(async (selectId?: string) => {
    try {
      const items = await listRecordings();
      setRecordings(items);
      setActiveRecId((cur) => selectId || cur || items[0]?.id || null);
    } catch (e) {
      showToast("err", (e as Error)?.message || "Failed reading IndexedDB.");
    }
  }, [showToast]);

  useEffect(() => {
    refreshLibrary();
    try {
      const remembered = window.localStorage?.getItem("ambient_gemini_key_device");
      if (remembered) {
        setApiKey(remembered);
        setRememberKey(true);
      }
      const savedModel = window.localStorage?.getItem("ambient_gemini_model");
      if (savedModel) setGeminiModel(savedModel);
    } catch {
      // Storage blocked
    }
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => setSwStatus("Offline ready"))
        .catch(() => setSwStatus("SW blocked"));
    } else {
      setSwStatus("Unsupported");
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      analyzeAbortRef.current?.abort();
      directHandleRef.current?.close();
    };
  }, []);

  const handleImportFiles = useCallback(async (files: FileList) => {
    let importedCount = 0;
    let lastId: string | undefined;
    for (const file of Array.from(files)) {
      const meta = await inspectWavBlob(file);
      if (!meta.valid) {
        showToast("err", `${file.name}: ${meta.reason}`);
        continue;
      }
      const id = `wav-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const title = file.name.replace(/\.wav$/i, "") || "Pendant Recording";
      await saveRecording({
        id,
        title,
        createdAt: file.lastModified || Date.now(),
        durationSec: meta.durationSec,
        sizeBytes: file.size,
        sampleRate: meta.sampleRate,
        channels: meta.channels,
        bitsPerSample: meta.bitsPerSample,
        source: "imported",
        verifiedSize: meta.verifiedSize,
        wavBlob: file,
        waveformPeaks: meta.waveformPeaks,
      });
      importedCount++;
      lastId = id;
    }
    if (importedCount > 0) {
      await refreshLibrary(lastId);
      setTab("recordings");
      showToast("ok", `Saved ${importedCount} WAV file(s) locally in IndexedDB.`);
    }
  }, [refreshLibrary, showToast]);

  const handleRenameRecording = useCallback(async (id: string, title: string) => {
    const rec = recordings.find((r) => r.id === id);
    if (!rec) return;
    await saveRecording({ ...rec, title });
    await refreshLibrary(id);
    showToast("ok", "Recording renamed.");
  }, [recordings, refreshLibrary, showToast]);

  const handleDeleteRecording = useCallback(async (id: string) => {
    await deleteRecording(id);
    const items = await listRecordings();
    setRecordings(items);
    setActiveRecId((cur) => (cur === id ? items[0]?.id || null : cur));
    showToast("ok", "Recording removed from IndexedDB.");
  }, [showToast]);

  const cancelAnalysis = useCallback(() => {
    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
      analyzeAbortRef.current = null;
    }
    setAnalyzingId(null);
    showToast("ok", "Analysis cancelled.");
  }, [showToast]);

  const requestAnalysis = useCallback((rec: StoredRecording, forceRetry = false) => {
    if (analyzingId) return;
    if (rec.report && !forceRetry) {
      setActiveRecId(rec.id);
      setTab("intelligence");
      return;
    }
    if (!apiKey.trim()) {
      showToast("err", "Set up the AI Model in Settings first.");
      setTab("settings");
      return;
    }
    setPendingAnalyzeRec(rec);
  }, [analyzingId, apiKey, showToast]);

  const runConfirmedAnalysis = useCallback(async (rec: StoredRecording) => {
    if (analyzeAbortRef.current) return;
    setPendingAnalyzeRec(null);
    setAnalyzingId(rec.id);
    const ctrl = new AbortController();
    analyzeAbortRef.current = ctrl;
    try {
      const report = await analyzeRecordingWithGemini({
        apiKey,
        model: geminiModel,
        wavBlob: rec.wavBlob,
        title: rec.title,
        includeTranscript,
        languagePref,
        signal: ctrl.signal,
      });
      await saveRecording({ ...rec, report });
      await refreshLibrary(rec.id);
      setTab("intelligence");
      showToast("ok", "Analysis saved.");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") {
        showToast("err", (e as Error)?.message || "Analysis failed. Your recording is still saved.");
      }
    } finally {
      if (analyzeAbortRef.current === ctrl) analyzeAbortRef.current = null;
      setAnalyzingId(null);
    }
  }, [apiKey, geminiModel, includeTranscript, languagePref, refreshLibrary, showToast]);

  const handleConnectDirect = useCallback(() => {
    directHandleRef.current?.close();
    setConnectError("");
    setConnecting(true);
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        setConnecting(false);
        setConnectError("Couldn't reach the pendant. Make sure it is switched on and your phone is joined to its Wi-Fi network.");
        directHandleRef.current?.close();
        directHandleRef.current = null;
      }
    }, 8000);
    const handle = connectDirectPendant({
      onStatus: (t) => {
        settled = true;
        clearTimeout(timeout);
        setConnecting(false);
        setConnectError("");
        setDirectConnected(true);
        // Quantize elapsed seconds & RMS steps so idle/recording telemetry avoids redundant renders
        const nextElapsedSec = Math.floor((t.elapsedMs || 0) / 1000) * 1000;
        const nextRmsQ = Math.round((t.rms || 0) / 100) * 100;
        setTelemetry((prev) => {
          const prevElapsedSec = Math.floor((prev.elapsedMs || 0) / 1000) * 1000;
          const prevRmsQ = Math.round((prev.rms || 0) / 100) * 100;
          if (
            prev.state === t.state &&
            prev.micOk === t.micOk &&
            prev.bufferSeconds === t.bufferSeconds &&
            prev.warningNearLimit === t.warningNearLimit &&
            prevElapsedSec === nextElapsedSec &&
            prevRmsQ === nextRmsQ
          ) {
            return prev;
          }
          return t;
        });
      },
      onAudioStats: (bytes, packets, missing) => {
        setDirectAudioStats((prev) =>
          prev && prev.bytes === bytes && prev.packets === packets && prev.missing === missing
            ? prev
            : { bytes, packets, missing }
        );
      },
      onCompleted: async (recId) => {
        setDirectAudioStats(null);
        setLastRecordedId(recId);
        await refreshLibrary(recId);
        showToast("ok", "Recording saved.");
      },
      onError: (msg) => {
        settled = true;
        clearTimeout(timeout);
        setConnecting(false);
        setDirectConnected(false);
        setConnectError(msg);
      },
      onClosed: () => {
        setDirectConnected(false);
        setConnecting(false);
      },
    });
    if (!handle) {
      clearTimeout(timeout);
      setConnecting(false);
    }
    directHandleRef.current = handle;
  }, [refreshLibrary, showToast]);

  const handleApiKeyChange = (val: string) => {
    setApiKey(val);
    try {
      if (rememberKey && val.trim()) {
        window.localStorage?.setItem("ambient_gemini_key_device", val);
      } else {
        window.localStorage?.removeItem("ambient_gemini_key_device");
      }
    } catch {
      // ignore
    }
  };

  const handleToggleRememberKey = (enabled: boolean) => {
    setRememberKey(enabled);
    try {
      if (enabled && apiKey.trim()) {
        window.localStorage?.setItem("ambient_gemini_key_device", apiKey);
      } else {
        window.localStorage?.removeItem("ambient_gemini_key_device");
      }
    } catch {
      // ignore
    }
  };

  const handleModelChange = (val: string) => {
    setGeminiModel(val);
    try {
      window.localStorage?.setItem("ambient_gemini_model", val);
    } catch {
      // ignore
    }
  };

  const handleVerifyKey = useCallback(
    () => validateGeminiKey(apiKey, geminiModel),
    [apiKey, geminiModel]
  );

  const handleClearAllData = useCallback(async () => {
    await clearAllRecordings();
    setRecordings([]);
    setActiveRecId(null);
    showToast("ok", "Local IndexedDB vault cleared.");
  }, [showToast]);

  const handleDisconnectDirect = useCallback(() => {
    directHandleRef.current?.close();
    directHandleRef.current = null;
    setDirectConnected(false);
    setDirectAudioStats(null);
  }, []);

  const handleStartDirect = useCallback((sec: number) => {
    directHandleRef.current?.start(sec);
  }, []);

  const handleStopDirect = useCallback(() => {
    directHandleRef.current?.stop();
  }, []);

  const handleOpenIntelligence = useCallback(() => setTab("intelligence"), []);
  const handleSelectRec = useCallback((id: string) => setActiveRecId(id), []);
  const handleAnalyzePendant = useCallback((rec: StoredRecording) => {
    void requestAnalysis(rec, false);
  }, [requestAnalysis]);
  const handleAnalyzeRecordings = useCallback(async (rec: StoredRecording) => {
    requestAnalysis(rec, false);
  }, [requestAnalysis]);
  const handleRetryIntelligence = useCallback(async (rec: StoredRecording) => {
    requestAnalysis(rec, true);
  }, [requestAnalysis]);

  const lastRecording = useMemo(
    () => recordings.find((r) => r.id === lastRecordedId) || recordings[0] || null,
    [recordings, lastRecordedId]
  );

  const totalAudioBytes = useMemo(
    () => recordings.reduce((acc, r) => acc + r.sizeBytes, 0),
    [recordings]
  );

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col pb-24 pt-4 px-4">
      {toast && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 z-50 w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-2xl ${
            toast.kind === "ok"
              ? "border-emeraldAccent/50 bg-[#0c1d14] text-emeraldAccent"
              : "border-recRed/50 bg-[#260c0e] text-red-200"
          }`}
        >
          {toast.msg}
        </div>
      )}

      <main className="flex-1">
        {tab === "pendant" && (
          <PendantScreen
            telemetry={telemetry}
            connected={directConnected}
            connecting={connecting}
            connectError={connectError}
            audioStats={directAudioStats}
            lastRecording={lastRecording}
            analyzing={analyzingId !== null}
            durationSec={durationSec}
            onDurationChange={setDurationSec}
            onConnect={handleConnectDirect}
            onDisconnect={handleDisconnectDirect}
            onStart={handleStartDirect}
            onStop={handleStopDirect}
            onAnalyze={handleAnalyzePendant}
            onCancelAnalysis={cancelAnalysis}
            onImportFiles={handleImportFiles}
            onOpenIntelligence={handleOpenIntelligence}
          />
        )}

        {tab === "recordings" && (
          <RecordingsScreen
            recordings={recordings}
            activeRecordingId={activeRecId}
            analyzingId={analyzingId}
            includeTranscript={includeTranscript}
            onToggleTranscript={setIncludeTranscript}
            onSelectRecording={handleSelectRec}
            onImportFiles={handleImportFiles}
            onRenameRecording={handleRenameRecording}
            onDeleteRecording={handleDeleteRecording}
            onAnalyzeRecording={handleAnalyzeRecordings}
            onCancelAnalysis={cancelAnalysis}
          />
        )}

        {tab === "intelligence" && (
          <IntelligenceScreen
            recordings={recordings}
            activeRecordingId={activeRecId}
            analyzingId={analyzingId}
            onSelectRecording={handleSelectRec}
            onRetryAnalysis={handleRetryIntelligence}
          />
        )}

        {tab === "settings" && (
          <SettingsScreen
            apiKey={apiKey}
            rememberKey={rememberKey}
            onToggleRememberKey={handleToggleRememberKey}
            onApiKeyChange={handleApiKeyChange}
            onVerifyKey={handleVerifyKey}
            languagePref={languagePref}
            onLanguageChange={setLanguagePref}
            includeTranscript={includeTranscript}
            onToggleTranscript={setIncludeTranscript}
            recordingCount={recordings.length}
            totalAudioBytes={totalAudioBytes}
            swStatus={swStatus}
            online={online}
            onClearAllData={handleClearAllData}
          />
        )}
      </main>

      {/* Explicit Consent Modal Before Sending Audio for Analysis */}
      {pendingAnalyzeRec && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-emeraldAccent/35 bg-surface p-5 shadow-2xl">
            <h2 className="text-base font-bold text-ice">Analyze this recording?</h2>
            <p className="mt-2 text-xs leading-relaxed text-titanium">
              You are about to upload <b className="text-ice">{pendingAnalyzeRec.title}</b> ({(pendingAnalyzeRec.sizeBytes / 1024).toFixed(1)} KB WAV) to the AI Model you set up in Settings. Full transcript: <b className="text-ice">{includeTranscript ? "ON" : "OFF"}</b>.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setPendingAnalyzeRec(null)}
                className="flex-1 rounded-xl border border-titanium/25 py-2.5 text-xs font-semibold text-titanium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => runConfirmedAnalysis(pendingAnalyzeRec)}
                className="flex-1 rounded-xl bg-emeraldAccent py-2.5 text-xs font-bold text-obsidian"
              >
                Confirm &amp; Analyze
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Four-Item Bottom Navigation Bar (solid surface avoids continuous GPU backdrop blur) */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-3 left-1/2 z-40 flex w-[94%] max-w-md -translate-x-1/2 items-center justify-around rounded-2xl border border-emeraldAccent/20 bg-[#0b120e] px-2 py-2 shadow-2xl"
      >
        {(
          [
            { key: "pendant", label: "Pendant", Icon: Radio },
            { key: "recordings", label: "Recordings", Icon: Disc },
            { key: "intelligence", label: "Intelligence", Icon: BrainCircuit },
            { key: "settings", label: "Settings", Icon: SettingsIcon },
          ] as const
        ).map(({ key, label, Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`flex min-w-[68px] flex-col items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold transition ${
                active ? "bg-emeraldDark/80 text-emeraldAccent" : "text-titanium hover:text-ice"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
