"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, ShieldCheck, HardDrive, Globe, Trash2, Info, Eye, EyeOff, CheckCircle2, AlertTriangle } from "lucide-react";
import { AVAILABLE_GEMINI_MODELS, GeminiKeyCheckResult } from "@/services/gemini";
import { LanguagePreference } from "@/types/ambient";

interface SettingsScreenProps {
  apiKey: string;
  rememberKey: boolean;
  onToggleRememberKey: (val: boolean) => void;
  onApiKeyChange: (val: string) => void;
  onVerifyKey: () => Promise<GeminiKeyCheckResult>;
  model: string;
  onModelChange: (val: string) => void;
  languagePref: LanguagePreference;
  onLanguageChange: (val: LanguagePreference) => void;
  includeTranscript: boolean;
  onToggleTranscript: (val: boolean) => void;
  recordingCount: number;
  totalAudioBytes: number;
  swStatus: string;
  online: boolean;
  onClearAllData: () => Promise<void>;
}

export function SettingsScreen({
  apiKey,
  rememberKey,
  onToggleRememberKey,
  onApiKeyChange,
  onVerifyKey,
  model,
  onModelChange,
  languagePref,
  onLanguageChange,
  includeTranscript,
  onToggleTranscript,
  recordingCount,
  totalAudioBytes,
  swStatus,
  online,
  onClearAllData,
}: SettingsScreenProps) {
  const [quotaText, setQuotaText] = useState("Checking browser quota...");
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyStatus, setKeyStatus] = useState<GeminiKeyCheckResult | null>(null);

  useEffect(() => {
    if (navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          const usedMb = ((est.usage || 0) / (1024 * 1024)).toFixed(2);
          const quotaMb = ((est.quota || 0) / (1024 * 1024)).toFixed(0);
          setQuotaText(`Browser usage ${usedMb} MB of ${quotaMb} MB available`);
        })
        .catch(() => setQuotaText("Browser quota estimate unavailable"));
    } else {
      setQuotaText("StorageManager estimate unsupported");
    }
  }, [recordingCount, totalAudioBytes]);

  return (
    <div className="space-y-4">
      <div className="px-1">
        <p className="text-[11px] font-semibold tracking-[0.22em] text-emeraldAccent uppercase">Prototype Control</p>
        <h1 className="text-xl font-bold text-ice">Settings</h1>
      </div>

      {/* Gemini Session Key */}
      <div className="space-y-3 rounded-2xl border border-emeraldAccent/25 bg-surface p-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emeraldAccent">
          <KeyRound className="h-4 w-4" />
          Gemini API Configuration
        </div>
        <label className="block text-xs text-titanium">
          Gemini API Key (never stored in Git, source code, or build)
          <div className="mt-1.5 flex gap-2">
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => {
                setKeyStatus(null);
                onApiKeyChange(e.target.value);
              }}
              placeholder="AIza..."
              autoComplete="off"
              className="flex-1 rounded-xl border border-titanium/25 bg-obsidian px-3 py-2.5 text-sm text-ice outline-none focus:border-emeraldAccent"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? "Hide API key" : "Show API key"}
              className="rounded-xl border border-titanium/25 bg-obsidian px-3 text-titanium hover:text-ice"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-titanium/15 bg-obsidian/60 p-3">
          <div>
            <p className="text-xs font-semibold text-ice">Remember Key on This Device</p>
            <p className="text-[11px] text-titanium">
              OFF = session RAM only; ON = saves in local phone browser storage between reloads
            </p>
          </div>
          <input
            type="checkbox"
            checked={rememberKey}
            onChange={(e) => onToggleRememberKey(e.target.checked)}
            className="h-4 w-4 accent-[#00E58A]"
          />
        </label>

        <p className="text-[11px] leading-relaxed text-amber-200/85">
          Prototype security note: Direct browser calls expose the key inside your browser session. Use a referrer/API-restricted key in Google AI Studio for demos, or proxy via backend later.
        </p>

        <label className="block text-xs text-titanium">
          Preset Model
          <select
            value={AVAILABLE_GEMINI_MODELS.some((m) => m.id === model) ? model : "__custom"}
            onChange={(e) => {
              if (e.target.value !== "__custom") {
                setKeyStatus(null);
                onModelChange(e.target.value);
              }
            }}
            className="mt-1.5 w-full rounded-xl border border-titanium/25 bg-obsidian px-3 py-2.5 text-sm text-ice outline-none"
          >
            {AVAILABLE_GEMINI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
            <option value="__custom">Custom Model ID</option>
          </select>
        </label>

        <label className="block text-xs text-titanium">
          Active Model ID
          <input
            type="text"
            value={model}
            onChange={(e) => {
              setKeyStatus(null);
              onModelChange(e.target.value);
            }}
            spellCheck={false}
            className="mt-1.5 w-full rounded-xl border border-titanium/25 bg-obsidian px-3 py-2 font-mono text-xs text-ice outline-none focus:border-emeraldAccent"
          />
        </label>

        {keyStatus && (
          <div
            className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs ${
              keyStatus.ok
                ? "border-emeraldAccent/40 bg-emeraldDark/35 text-emeraldAccent"
                : "border-recRed/40 bg-recRed/10 text-red-200"
            }`}
          >
            {keyStatus.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{keyStatus.message}</span>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!apiKey.trim() || testingKey}
            onClick={async () => {
              setTestingKey(true);
              const res = await onVerifyKey();
              setKeyStatus(res);
              setTestingKey(false);
            }}
            className="rounded-xl bg-emeraldAccent px-3.5 py-2 text-xs font-bold text-obsidian disabled:opacity-40"
          >
            {testingKey ? "Verifying..." : "Verify Key with Gemini"}
          </button>
          {apiKey && (
            <button
              type="button"
              onClick={() => {
                setKeyStatus(null);
                onApiKeyChange("");
              }}
              className="rounded-xl border border-titanium/25 px-3 py-2 text-xs font-semibold text-titanium"
            >
              Clear Key
            </button>
          )}
        </div>
      </div>

      {/* Language & Transcription */}
      <div className="space-y-3 rounded-2xl border border-titanium/15 bg-surface p-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emeraldAccent">
          <Globe className="h-4 w-4" />
          Language &amp; Privacy Controls
        </div>
        <label className="block text-xs text-titanium">
          Conversation Language Preference
          <select
            value={languagePref}
            onChange={(e) => onLanguageChange(e.target.value as LanguagePreference)}
            className="mt-1.5 w-full rounded-xl border border-titanium/25 bg-obsidian px-3 py-2.5 text-sm text-ice outline-none"
          >
            <option value="auto">Auto (Malayalam + English)</option>
            <option value="mixed">Mixed Malayalam–English (Manglish)</option>
            <option value="ml">Malayalam Primary</option>
            <option value="en">English Primary</option>
          </select>
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-titanium/15 bg-obsidian/60 p-3">
          <div>
            <p className="text-xs font-semibold text-ice">Include Full Transcription</p>
            <p className="text-[11px] text-titanium">Off by default to keep AI responses compact &amp; low-cost</p>
          </div>
          <input
            type="checkbox"
            checked={includeTranscript}
            onChange={(e) => onToggleTranscript(e.target.checked)}
            className="h-4 w-4 accent-[#00E58A]"
          />
        </label>
      </div>

      {/* Audio Storage & Offline Availability */}
      <div className="space-y-2.5 rounded-2xl border border-titanium/15 bg-surface p-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emeraldAccent">
          <HardDrive className="h-4 w-4" />
          Storage &amp; Offline Readiness
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-obsidian/70 p-2.5">
            <span className="text-[10px] uppercase text-titanium">Saved Audio</span>
            <p className="mt-0.5 font-mono font-semibold text-ice">
              {recordingCount} file(s) · {(totalAudioBytes / (1024 * 1024)).toFixed(2)} MB
            </p>
          </div>
          <div className="rounded-xl bg-obsidian/70 p-2.5">
            <span className="text-[10px] uppercase text-titanium">Network / Cache</span>
            <p className="mt-0.5 font-mono font-semibold text-emeraldAccent">
              {online ? "Online" : "Offline"} · {swStatus}
            </p>
          </div>
        </div>
        <p className="text-[11px] text-titanium">{quotaText}</p>
        <button
          type="button"
          onClick={() => setConfirmWipe(true)}
          disabled={recordingCount === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-recRed/40 bg-recRed/10 px-3 py-2 text-xs font-semibold text-recRed disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" /> Clear Local IndexedDB Vault
        </button>
      </div>

      {/* Pendant Instructions & App Info */}
      <div className="space-y-2 rounded-2xl border border-titanium/15 bg-surface p-4 text-xs text-titanium">
        <div className="flex items-center gap-2 font-bold uppercase tracking-wider text-ice">
          <ShieldCheck className="h-4 w-4 text-emeraldAccent" />
          Pendant Instructions &amp; Version
        </div>
        <p>
          SoftAP: <b className="text-ice">AmbientPendant-WiFi</b> · Password: <code className="text-ice">pendant123</code> (change before client handover) · URL: <code className="text-ice">http://192.168.4.1/</code>
        </p>
        <p className="flex items-center gap-1.5 text-[11px]">
          <Info className="h-3.5 w-3.5 text-emeraldAccent" />
          Ambient Memory Pendant PWA v1.0.0 · 16 kHz Mono PCM · IndexedDB Offline Verified
        </p>
      </div>

      {confirmWipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-recRed/45 bg-surface p-5">
            <h2 className="text-base font-bold text-ice">Erase All Local Audio &amp; Reports?</h2>
            <p className="mt-2 text-xs text-titanium">All WAV recordings and cached Gemini reports in IndexedDB will be deleted permanently.</p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmWipe(false)}
                className="flex-1 rounded-xl border border-titanium/25 py-2.5 text-xs font-semibold text-titanium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmWipe(false);
                  await onClearAllData();
                }}
                className="flex-1 rounded-xl bg-recRed py-2.5 text-xs font-bold text-white"
              >
                Erase All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
