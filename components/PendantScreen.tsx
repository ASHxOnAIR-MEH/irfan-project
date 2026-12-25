"use client";

import React, { useEffect, useRef, useState } from "react";
import { Radio, FileAudio, Play, Square, Sparkles, Upload, Loader2, Unplug, AlertTriangle, Wifi, Copy, Check, X } from "lucide-react";
import { PendantTelemetry, StoredRecording } from "@/types/ambient";
import { formatDuration } from "@/services/wav";

const DURATION_PRESETS = [
  { label: "Manual", sec: 0 },
  { label: "10s", sec: 10 },
  { label: "2m", sec: 120 },
  { label: "4m", sec: 240 },
  { label: "10m", sec: 600 },
];

interface PendantScreenProps {
  telemetry: PendantTelemetry;
  connected: boolean;
  connecting: boolean;
  connectError: string;
  audioStats: { bytes: number; packets: number; missing: number } | null;
  lastRecording: StoredRecording | null;
  analyzing: boolean;
  durationSec: number;
  onDurationChange: (sec: number) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onStart: (durationSec: number) => void;
  onStop: () => void;
  onAnalyze: (rec: StoredRecording) => void;
  onCancelAnalysis: () => void;
  onImportFiles: (files: FileList) => Promise<void>;
  onOpenIntelligence: () => void;
}

export const PendantScreen = React.memo(function PendantScreen({
  telemetry,
  connected,
  connecting,
  connectError,
  audioStats,
  lastRecording,
  analyzing,
  durationSec,
  onDurationChange,
  onConnect,
  onDisconnect,
  onStart,
  onStop,
  onAnalyze,
  onCancelAnalysis,
  onImportFiles,
  onOpenIntelligence,
}: PendantScreenProps) {
  const importRef = useRef<HTMLInputElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [copiedPw, setCopiedPw] = useState(false);
  const isRecording = telemetry.state === "RECORDING" || telemetry.state === "RECONNECTING";
  const isSaving = telemetry.state === "FINALIZING";
  const rmsScale = Math.min(1, Math.max(0.04, (telemetry.rms || 0) / 5000));

  const copyWifiPassword = async () => {
    try {
      await navigator.clipboard.writeText("pendant123");
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 1600);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  useEffect(() => {
    if (!lastRecording) {
      setAudioUrl(null);
      return;
    }
    const url = URL.createObjectURL(lastRecording.wavBlob);
    setAudioUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [lastRecording?.id, lastRecording?.wavBlob]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-emeraldAccent">Neural Field Recorder</p>
          <h1 className="text-xl font-bold tracking-[0.14em] text-ice">AMBIENT</h1>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${
            isRecording
              ? "border-recRed/60 bg-recRed/15 text-recRed"
              : connected
              ? "border-emeraldAccent/50 bg-emeraldAccent/15 text-emeraldAccent"
              : "border-titanium/25 bg-surface text-titanium"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isRecording ? "bg-recRed" : connected ? "bg-emeraldAccent" : "bg-titanium/50"
            }`}
          />
          {isRecording ? "Recording" : isSaving ? "Saving" : connected ? "Connected" : connecting ? "Connecting" : "Not connected"}
        </span>
      </div>

      <div className="relative overflow-hidden rounded-3xl border border-emeraldAccent/20 bg-gradient-to-b from-[#132018] to-surface p-6">
        <div className="flex flex-col items-center text-center">
          <div className="relative mb-4 flex h-40 w-40 items-center justify-center">
            <div
              className={`ambient-halo pointer-events-none absolute inset-0 rounded-full ${
                isRecording ? "ambient-halo-recording" : "opacity-55"
              }`}
              style={{
                background: isRecording
                  ? "radial-gradient(circle, rgba(255,69,69,0.42) 0%, rgba(255,69,69,0.12) 45%, transparent 70%)"
                  : "radial-gradient(circle, rgba(0,229,138,0.28) 0%, rgba(0,229,138,0.08) 45%, transparent 70%)",
              }}
            />
            <svg viewBox="0 0 180 180" className="relative h-36 w-36" aria-label="Ambient Pendant">
              <defs>
                <linearGradient id="chassisGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#1f2c25" />
                  <stop offset="100%" stopColor="#080d0a" />
                </linearGradient>
                <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={isRecording ? "#FF4545" : "#00E58A"} />
                  <stop offset="100%" stopColor={isRecording ? "#6e1010" : "#073B28"} />
                </linearGradient>
              </defs>
              <rect x="74" y="6" width="32" height="16" rx="5" fill="#18221c" stroke="#A7B1AD" strokeOpacity="0.35" strokeWidth="1.5" />
              <circle cx="90" cy="94" r="68" fill="url(#chassisGrad)" stroke="#A7B1AD" strokeOpacity="0.3" strokeWidth="2" />
              <circle cx="90" cy="94" r="54" fill="none" stroke="url(#ringGrad)" strokeWidth="3.5" strokeDasharray="16 6 44 6" />
              <circle cx="90" cy="94" r="42" fill="#050807" stroke={isRecording ? "#FF4545" : "#00E58A"} strokeOpacity="0.45" strokeWidth="1.5" />
              {[0, 60, 120, 180, 240, 300].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                return <circle key={deg} cx={90 + Math.cos(rad) * 24} cy={94 + Math.sin(rad) * 24} r="2.2" fill="#A7B1AD" fillOpacity="0.55" />;
              })}
              <circle cx="90" cy="94" r="10" fill={isRecording ? "#FF4545" : connected ? "#00E58A" : "#073B28"} />
              <circle cx="90" cy="94" r="4" fill="#F3F7F5" fillOpacity={connected ? "0.9" : "0.35"} />
            </svg>
          </div>

          {!connected && (
            <>
              <h2 className="text-base font-semibold text-ice">Connect your pendant</h2>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-titanium">
                Switch the pendant on, join its Wi-Fi network, then tap connect.
              </p>
              <button
                type="button"
                onClick={onConnect}
                disabled={connecting}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emeraldAccent px-4 py-3.5 text-sm font-bold text-obsidian shadow-glow transition active:scale-[0.99] disabled:opacity-60"
              >
                {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4" />}
                {connecting ? "Connecting..." : "Connect pendant"}
              </button>
              {connectError && (
                <div className="mt-3 flex w-full items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-950/25 p-3 text-left text-xs leading-relaxed text-amber-100">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <span>{connectError}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-titanium/25 bg-obsidian/70 px-3.5 py-2 text-xs font-semibold text-titanium"
              >
                <Upload className="h-3.5 w-3.5" /> Import a recording instead
              </button>
            </>
          )}

          {connected && !isRecording && !isSaving && (
            <>
              <h2 className="text-base font-semibold text-ice">Pendant ready</h2>
              <p className="mt-1 text-xs text-titanium">
                Mic: <b className="text-emeraldAccent">{telemetry.micOk ? "OK" : "Check"}</b> · Buffer {Math.round(telemetry.bufferSeconds || 0)}s
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {DURATION_PRESETS.map((p) => (
                  <button
                    key={p.sec}
                    type="button"
                    onClick={() => onDurationChange(p.sec)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      durationSec === p.sec
                        ? "border-emeraldAccent bg-emeraldAccent/15 text-emeraldAccent"
                        : "border-titanium/20 bg-surface text-titanium"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onStart(durationSec)}
                disabled={!telemetry.micOk}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emeraldAccent px-4 py-3.5 text-sm font-bold text-obsidian shadow-glow transition active:scale-[0.99] disabled:opacity-40"
              >
                <Play className="h-4 w-4" /> Start recording
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-titanium"
              >
                <Unplug className="h-3.5 w-3.5" /> Disconnect
              </button>
            </>
          )}

          {connected && (isRecording || isSaving) && (
            <div className="w-full space-y-3">
              <p className="font-mono text-3xl font-bold tracking-wide text-ice">
                {formatDuration((telemetry.elapsedMs || 0) / 1000)}
              </p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className="h-full origin-left bg-emeraldAccent transition-transform duration-150 ease-out"
                  style={{ transform: `scaleX(${rmsScale})` }}
                />
              </div>
              {telemetry.warningNearLimit && (
                <p className="rounded-xl border border-amber-400/40 bg-amber-950/30 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                  30 seconds left before the 10:00 limit.
                </p>
              )}
              {audioStats && (
                <p className="font-mono text-[11px] text-titanium">
                  {(audioStats.bytes / 1024).toFixed(1)} KB · {audioStats.packets} pkts · {audioStats.missing} gaps
                </p>
              )}
              <button
                type="button"
                onClick={onStop}
                disabled={isSaving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-recRed px-4 py-3.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
                {isSaving ? "Saving recording..." : "Stop & save"}
              </button>
            </div>
          )}
        </div>
        <input
          ref={importRef}
          type="file"
          accept=".wav,audio/wav,audio/x-wav"
          multiple
          className="hidden"
          onChange={async (e) => {
            if (e.target.files?.length) {
              await onImportFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />
      </div>

      <div className="rounded-2xl border border-titanium/15 bg-surface p-4">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-titanium">
          <FileAudio className="h-4 w-4 text-emeraldAccent" />
          Latest recording
        </div>
        {lastRecording ? (
          <div className="space-y-3">
            <div>
              <p className="truncate text-sm font-semibold text-ice">{lastRecording.title}</p>
              <p className="font-mono text-[11px] text-titanium">
                {formatDuration(lastRecording.durationSec)} · {(lastRecording.sizeBytes / 1024).toFixed(1)} KB
                {lastRecording.report ? " · Analyzed" : ""}
              </p>
            </div>
            {audioUrl && <audio controls preload="metadata" src={audioUrl} className="w-full" />}
            {lastRecording.report ? (
              <button
                type="button"
                onClick={onOpenIntelligence}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emeraldAccent/40 bg-emeraldDark/50 px-4 py-2.5 text-xs font-bold text-emeraldAccent"
              >
                <Sparkles className="h-4 w-4" /> View analysis
              </button>
            ) : analyzing ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emeraldAccent/70 px-4 py-2.5 text-xs font-bold text-obsidian"
                >
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing...
                </button>
                <button
                  type="button"
                  onClick={onCancelAnalysis}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-titanium/30 bg-obsidian px-3.5 py-2.5 text-xs font-semibold text-ice"
                >
                  <X className="h-3.5 w-3.5" /> Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onAnalyze(lastRecording)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emeraldAccent px-4 py-2.5 text-xs font-bold text-obsidian"
              >
                <Sparkles className="h-4 w-4" />
                Analyze recording
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs text-titanium">Your recording will appear here once you stop and save.</p>
        )}
      </div>

      {/* Hardware Connection Tutorial (in-app, no IP links or external redirects) */}
      <div className="rounded-2xl border border-titanium/15 bg-surface p-4">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emeraldAccent">
            <Wifi className="h-4 w-4" />
            How to connect your pendant
          </span>
          <button
            type="button"
            onClick={copyWifiPassword}
            className="inline-flex items-center gap-1 rounded-lg border border-titanium/25 bg-obsidian/70 px-2 py-1 text-[10px] font-semibold text-ice"
          >
            {copiedPw ? <Check className="h-3 w-3 text-emeraldAccent" /> : <Copy className="h-3 w-3" />}
            {copiedPw ? "Copied" : "Copy password"}
          </button>
        </div>
        <ol className="space-y-1.5 text-xs leading-relaxed text-titanium">
          <li>1. Power on your pendant and keep it close to your phone.</li>
          <li>
            2. Turn <b className="text-ice">Mobile Data off</b> briefly, then join Wi-Fi{" "}
            <b className="text-ice">AmbientPendant-WiFi</b> (password: <code className="text-ice">pendant123</code>).
          </li>
          <li>3. If your phone says <i>No internet</i>, tap <b className="text-ice">Stay connected</b>.</li>
          <li>4. Return here, tap <b className="text-ice">Connect pendant</b>, choose a timer, and press <b className="text-ice">Start recording</b>.</li>
          <li>5. Press <b className="text-ice">Stop &amp; save</b> (or the pendant stop button). Your audio appears above for playback and analysis.</li>
          <li>6. Reconnect to normal internet, add your key in <b className="text-ice">Settings → AI Model</b>, and tap <b className="text-ice">Analyze recording</b>.</li>
        </ol>
      </div>
    </div>
  );
});
