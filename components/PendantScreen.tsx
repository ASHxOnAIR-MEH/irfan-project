"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Wifi, ExternalLink, Radio, ShieldAlert, FileAudio, Play, Square, Upload, RefreshCw, Copy, Check, KeyRound } from "lucide-react";
import { PendantTelemetry, StoredRecording } from "@/types/ambient";
import { PENDANT_HTTP_URL, isMixedContentRestricted } from "@/services/pendantClient";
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
  directConnected: boolean;
  directAudioStats: { bytes: number; packets: number; missing: number } | null;
  lastRecording: StoredRecording | null;
  durationSec: number;
  keyReady: boolean;
  onDurationChange: (sec: number) => void;
  onConnectDirect: () => void;
  onDisconnectDirect: () => void;
  onRefreshStatus: () => void;
  onStartDirectRecording: (durationSec: number) => void;
  onStopDirectRecording: () => void;
  onImportFiles: (files: FileList) => Promise<void>;
  onOpenRecordings: () => void;
  onOpenSettings: () => void;
}

export function PendantScreen({
  telemetry,
  directConnected,
  directAudioStats,
  lastRecording,
  durationSec,
  keyReady,
  onDurationChange,
  onConnectDirect,
  onDisconnectDirect,
  onRefreshStatus,
  onStartDirectRecording,
  onStopDirectRecording,
  onImportFiles,
  onOpenRecordings,
  onOpenSettings,
}: PendantScreenProps) {
  const [httpsRestricted, setHttpsRestricted] = useState(false);
  const isRecording = telemetry.state === "RECORDING" || telemetry.state === "RECONNECTING";
  const importRef = useRef<HTMLInputElement | null>(null);
  const [copiedPw, setCopiedPw] = useState(false);

  useEffect(() => {
    setHttpsRestricted(isMixedContentRestricted());
  }, []);

  const rmsPercent = Math.min(100, Math.max(4, Math.round(((telemetry.rms || 0) / 5000) * 100)));

  const copyWifiPassword = async () => {
    try {
      await navigator.clipboard.writeText("pendant123");
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 1600);
    } catch {
      // Clipboard blocked on insecure/restricted contexts
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between px-1">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.26em] text-emeraldAccent uppercase">
            Neural Field Recorder
          </p>
          <h1 className="text-xl font-bold tracking-[0.14em] text-ice">AMBIENT</h1>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold uppercase tracking-wider ${
            isRecording
              ? "border-recRed/60 bg-recRed/15 text-recRed"
              : directConnected
              ? "border-emeraldAccent/50 bg-emeraldAccent/15 text-emeraldAccent"
              : "border-titanium/25 bg-surface text-titanium"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isRecording ? "bg-recRed animate-pulse" : directConnected ? "bg-emeraldAccent" : "bg-titanium/50"
            }`}
          />
          {directConnected ? telemetry.state || "CONNECTED" : httpsRestricted ? "FALLBACK MODE" : "STANDBY"}
        </span>
      </div>

      {/* Pendant Hardware Core Visualization */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl border border-emeraldAccent/20 bg-gradient-to-b from-[#132018] to-surface p-6 shadow-glow"
      >
        <div className="flex flex-col items-center text-center">
          {/* Custom Original Doomsday Pendant Vector Hardware Illustration */}
          <div className="relative mb-4 flex h-40 w-40 items-center justify-center">
            <motion.div
              animate={isRecording ? { scale: [1, 1.08, 1], opacity: [0.35, 0.75, 0.35] } : { opacity: 0.25 }}
              transition={{ repeat: Infinity, duration: 1.8 }}
              className={`absolute inset-2 rounded-full blur-xl ${
                isRecording ? "bg-recRed/40" : "bg-emeraldAccent/30"
              }`}
            />
            <svg viewBox="0 0 180 180" className="relative h-36 w-36 drop-shadow-2xl" aria-label="Ambient Pendant Hardware">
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
              {/* Lanyard collar */}
              <rect x="74" y="6" width="32" height="16" rx="5" fill="#18221c" stroke="#A7B1AD" strokeOpacity="0.35" strokeWidth="1.5" />
              {/* Outer titanium ring */}
              <circle cx="90" cy="94" r="68" fill="url(#chassisGrad)" stroke="#A7B1AD" strokeOpacity="0.3" strokeWidth="2" />
              {/* Reactor energy arc */}
              <circle
                cx="90"
                cy="94"
                r="54"
                fill="none"
                stroke="url(#ringGrad)"
                strokeWidth="3.5"
                strokeDasharray="16 6 44 6"
              />
              {/* Inner recessed obsidian face */}
              <circle cx="90" cy="94" r="42" fill="#050807" stroke={isRecording ? "#FF4545" : "#00E58A"} strokeOpacity="0.45" strokeWidth="1.5" />
              {/* INMP441 acoustic port dots */}
              {[0, 60, 120, 180, 240, 300].map((deg) => {
                const rad = (deg * Math.PI) / 180;
                return (
                  <circle
                    key={deg}
                    cx={90 + Math.cos(rad) * 24}
                    cy={94 + Math.sin(rad) * 24}
                    r="2.2"
                    fill="#A7B1AD"
                    fillOpacity="0.55"
                  />
                );
              })}
              {/* Core mic status LED */}
              <circle cx="90" cy="94" r="10" fill={isRecording ? "#FF4545" : directConnected ? "#00E58A" : "#073B28"} />
              <circle cx="90" cy="94" r="4" fill="#F3F7F5" fillOpacity={directConnected ? "0.9" : "0.35"} />
            </svg>
          </div>

          <h2 className="text-base font-semibold text-ice">XIAO ESP32-S3 + INMP441 Link</h2>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-titanium">
            {directConnected
              ? `Direct WebSocket active · Buffer ${Math.round(telemetry.bufferSeconds || 0)}s PSRAM`
              : "Hotspot: AmbientPendant-WiFi · 16 kHz / 16-bit mono PCM over Wi-Fi"}
          </p>

          {/* Direct recording controls when genuinely connected */}
          {directConnected && (
            <div className="mt-4 w-full space-y-3 rounded-2xl border border-emeraldAccent/20 bg-obsidian/70 p-3.5 text-left">
              <div className="flex items-center justify-between text-xs">
                <span className="text-titanium">
                  Mic: <b className="text-emeraldAccent">{telemetry.micOk ? telemetry.micHealth || "OK" : "ERR"}</b>
                </span>
                <span className="font-mono text-ice">
                  {formatDuration((telemetry.elapsedMs || 0) / 1000)} / 10:00
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                <div
                  className={`h-full transition-all duration-150 ${isRecording ? "bg-emeraldAccent" : "bg-titanium/40"}`}
                  style={{ width: `${rmsPercent}%` }}
                />
              </div>
              {telemetry.warningNearLimit && (
                <p className="rounded-xl border border-amber-400/40 bg-amber-950/30 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                  30 seconds remaining before 10:00 auto-stop.
                </p>
              )}
              {!isRecording && (
                <div className="flex flex-wrap gap-1.5">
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
              )}
              {directAudioStats && (
                <div className="flex items-center justify-between text-[11px] font-mono text-titanium">
                  <span>{(directAudioStats.bytes / 1024).toFixed(1)} KB streamed</span>
                  <span>
                    {directAudioStats.packets} pkts · {directAudioStats.missing} gaps
                  </span>
                </div>
              )}
              <div className="flex gap-2">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={() => onStartDirectRecording(durationSec)}
                    disabled={!telemetry.micOk}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emeraldAccent px-4 py-2.5 text-xs font-bold text-obsidian disabled:opacity-40"
                  >
                    <Play className="h-4 w-4" /> Start Direct Stream
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onStopDirectRecording}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-recRed px-4 py-2.5 text-xs font-bold text-white"
                  >
                    <Square className="h-4 w-4" /> Stop &amp; Save
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-5 flex w-full flex-col gap-2.5">
            {!directConnected ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onConnectDirect}
                  disabled={httpsRestricted}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl border border-emeraldAccent/45 bg-emeraldDark/70 px-4 py-3 text-sm font-semibold text-ice transition hover:bg-emeraldDark disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Radio className="h-4 w-4 text-emeraldAccent" />
                  {httpsRestricted ? "Direct Mode Disabled on HTTPS" : "Connect Direct to Pendant"}
                </button>
                {!httpsRestricted && (
                  <button
                    type="button"
                    onClick={onRefreshStatus}
                    aria-label="Refresh Pendant status"
                    className="rounded-2xl border border-titanium/25 bg-obsidian/70 px-3.5 text-titanium hover:text-emeraldAccent"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onDisconnectDirect}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-titanium/25 bg-obsidian/60 px-4 py-2.5 text-xs font-semibold text-titanium"
              >
                Disconnect Direct Link
              </button>
            )}

            <a
              href={PENDANT_HTTP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emeraldAccent px-4 py-3 text-sm font-bold text-obsidian shadow-glow transition active:scale-[0.99]"
            >
              <ExternalLink className="h-4 w-4" />
              Open Pendant Controls (192.168.4.1)
            </a>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emeraldAccent/35 bg-obsidian/75 px-3 py-2.5 text-xs font-semibold text-ice"
              >
                <Upload className="h-3.5 w-3.5 text-emeraldAccent" />
                Import WAV
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                  keyReady
                    ? "border-emeraldAccent/35 bg-emeraldDark/40 text-emeraldAccent"
                    : "border-amber-400/35 bg-amber-950/20 text-amber-200"
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {keyReady ? "Gemini Ready" : "Set Gemini Key"}
              </button>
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
        </div>
      </motion.div>

      {/* Honest HTTPS vs HTTP Compatibility Explanation */}
      {httpsRestricted && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-950/20 p-3.5 text-xs leading-relaxed text-amber-100/90">
          <div className="mb-1 flex items-center gap-2 font-semibold text-amber-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Universal Fallback Mode Active (HTTPS Origin)
          </div>
          Browsers block HTTPS pages from opening insecure <code className="text-ice">ws://192.168.4.1/ws</code> sockets and separate cross-origin IndexedDB storage. Record on <code className="text-ice">http://192.168.4.1/</code>, download the WAV, then tap <b>Import WAV</b> above.
        </div>
      )}

      {telemetry.reason && !httpsRestricted && !directConnected && (
        <div className="rounded-2xl border border-titanium/20 bg-surface p-3.5 text-xs text-titanium">
          {telemetry.reason}
        </div>
      )}

      {/* Wi-Fi Connection Instructions */}
      <div className="rounded-2xl border border-titanium/15 bg-surface p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emeraldAccent">
            <Wifi className="h-4 w-4" />
            Pendant Wi-Fi Field Workflow
          </span>
          <button
            type="button"
            onClick={copyWifiPassword}
            className="inline-flex items-center gap-1 rounded-lg border border-titanium/25 bg-obsidian/70 px-2 py-1 text-[10px] font-semibold text-ice"
          >
            {copiedPw ? <Check className="h-3 w-3 text-emeraldAccent" /> : <Copy className="h-3 w-3" />}
            {copiedPw ? "Copied" : "Copy Pass"}
          </button>
        </div>
        <ol className="space-y-1.5 text-xs leading-relaxed text-titanium">
          <li>1. Turn <b className="text-ice">Mobile Data OFF</b> briefly &amp; join Wi-Fi <b className="text-ice">AmbientPendant-WiFi</b> (<code className="text-ice">pendant123</code>).</li>
          <li>2. Confirm <b className="text-ice">Stay connected</b> if your phone reports <i>No internet</i>.</li>
          <li>3. Tap <b className="text-ice">Open Pendant Controls</b> (<code className="text-ice">http://192.168.4.1/</code>), record audio, and download the <code className="text-ice">.wav</code>.</li>
          <li>4. Tap <b className="text-ice">Import WAV</b>, then turn internet back ON for <b className="text-ice">Gemini Intelligence</b>.</li>
        </ol>
      </div>

      {/* Last Imported Recording */}
      <div className="rounded-2xl border border-titanium/15 bg-surface p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-titanium">
            <FileAudio className="h-4 w-4 text-emeraldAccent" />
            Last Local Recording
          </span>
          {lastRecording && (
            <button type="button" onClick={onOpenRecordings} className="text-xs font-semibold text-emeraldAccent">
              Open Library →
            </button>
          )}
        </div>
        {lastRecording ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ice">{lastRecording.title}</p>
              <p className="text-[11px] font-mono text-titanium">
                {formatDuration(lastRecording.durationSec)} · {lastRecording.sizeBytes.toLocaleString()} B ·{" "}
                {lastRecording.report ? "Analyzed" : "Audio ready"}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenRecordings}
              className="shrink-0 rounded-xl border border-emeraldAccent/35 bg-emeraldDark/60 px-3 py-1.5 text-xs font-semibold text-emeraldAccent"
            >
              Play
            </button>
          </div>
        ) : (
          <p className="text-xs text-titanium">No WAV recordings imported yet.</p>
        )}
      </div>
    </div>
  );
}
