"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Upload,
  Play,
  Pause,
  Download,
  Trash2,
  Sparkles,
  Pencil,
  Check,
  X,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { StoredRecording } from "@/types/ambient";
import { formatDuration } from "@/services/wav";

interface RecordingsScreenProps {
  recordings: StoredRecording[];
  activeRecordingId: string | null;
  analyzingId: string | null;
  includeTranscript: boolean;
  onToggleTranscript: (val: boolean) => void;
  onSelectRecording: (id: string) => void;
  onImportFiles: (files: FileList) => Promise<void>;
  onRenameRecording: (id: string, title: string) => Promise<void>;
  onDeleteRecording: (id: string) => Promise<void>;
  onAnalyzeRecording: (rec: StoredRecording) => Promise<void>;
  onCancelAnalysis: () => void;
}

export const RecordingsScreen = React.memo(function RecordingsScreen({
  recordings,
  activeRecordingId,
  analyzingId,
  includeTranscript,
  onToggleTranscript,
  onSelectRecording,
  onImportFiles,
  onRenameRecording,
  onDeleteRecording,
  onAnalyzeRecording,
  onCancelAnalysis,
}: RecordingsScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastTimeUpdateRef = useRef(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<StoredRecording | null>(null);

  const selected = recordings.find((r) => r.id === activeRecordingId) || recordings[0] || null;

  useEffect(() => {
    if (!selected) {
      setAudioUrl(null);
      setPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }
    const url = URL.createObjectURL(selected.wavBlob);
    setAudioUrl(url);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(selected.durationSec);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [selected?.id, selected?.wavBlob]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      await el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const seekTo = (ratio: number) => {
    const el = audioRef.current;
    if (!el) return;
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : selected?.durationSec || 0;
    const target = Math.max(0, Math.min(dur, ratio * dur));
    el.currentTime = target;
    setCurrentTime(target);
  };

  const downloadWav = (rec: StoredRecording) => {
    const url = URL.createObjectURL(rec.wavBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${rec.title.replace(/[^a-zA-Z0-9_-]+/g, "_")}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const effectiveDur = duration > 0 ? duration : selected?.durationSec || 0;
  const progress = effectiveDur > 0 ? Math.min(1, currentTime / effectiveDur) : 0;
  const peaks = selected?.waveformPeaks || [];
  const passedIdx = Math.floor(progress * Math.max(0, peaks.length - 1));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between px-1">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.22em] text-emeraldAccent uppercase">Offline IndexedDB Vault</p>
          <h1 className="text-xl font-bold text-ice">Recordings</h1>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-2xl bg-emeraldAccent px-4 py-2.5 text-xs font-bold text-obsidian shadow-glow active:scale-[0.98]"
        >
          <Upload className="h-4 w-4" />
          Import WAV
        </button>
        <input
          ref={fileInputRef}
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

      {/* Active Player & Interactive Waveform Visualizer */}
      {selected ? (
        <div className="rounded-3xl border border-emeraldAccent/25 bg-gradient-to-b from-[#132018] to-surface p-4">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-base font-bold text-ice">{selected.title}</span>
                {selected.verifiedSize ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emeraldAccent" aria-label="Verified WAV size" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-label="Header size warning" />
                )}
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-titanium">
                {new Date(selected.createdAt).toLocaleString()} · {selected.sizeBytes.toLocaleString()} B · {selected.sampleRate} Hz
              </p>
            </div>
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emeraldAccent text-obsidian shadow-glow"
              aria-label={playing ? "Pause audio" : "Play audio"}
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
            </button>
          </div>

          {/* Interactive Seekable Waveform Bars */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Audio waveform seek bar"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDur)}
            aria-valuenow={Math.round(currentTime)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              seekTo((e.clientX - rect.left) / rect.width);
            }}
            className="waveform flex h-16 cursor-pointer items-center gap-[3px] rounded-2xl border border-titanium/15 bg-obsidian/80 px-3 py-2"
          >
            {(peaks).map((peak, idx) => {
              const passed = progress > 0 && idx <= passedIdx;
              return (
                <div
                  key={idx}
                  style={{ height: `${Math.max(14, Math.round(peak * 100))}%` }}
                  className={`flex-1 rounded-full ${
                    passed ? "bg-emeraldAccent" : "bg-titanium/30"
                  }`}
                />
              );
            })}
          </div>

          <input
            type="range"
            min={0}
            max={effectiveDur || 1}
            step={0.1}
            value={currentTime}
            onChange={(e) => seekTo(Number(e.target.value) / Math.max(0.01, effectiveDur))}
            aria-label="Seek audio position"
            className="mt-2.5 w-full accent-[#00E58A]"
          />

          <div className="mt-1 flex justify-between font-mono text-[11px] text-titanium">
            <span>{formatDuration(currentTime)}</span>
            <span>{formatDuration(effectiveDur)}</span>
          </div>

          {audioUrl && (
            <audio
              ref={audioRef}
              preload="metadata"
              src={audioUrl}
              onTimeUpdate={() => {
                const now = performance.now();
                const t = audioRef.current?.currentTime || 0;
                if (now - lastTimeUpdateRef.current >= 220 || t === 0) {
                  lastTimeUpdateRef.current = now;
                  setCurrentTime(t);
                }
              }}
              onLoadedMetadata={() => {
                if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
                  setDuration(audioRef.current.duration);
                }
              }}
              onEnded={() => setPlaying(false)}
              className="hidden"
            />
          )}

          <label className="mt-3 flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-titanium/15 bg-obsidian/65 px-3 py-2 text-[11px] text-titanium">
            <span>Include full transcript in analysis (uses more credits)</span>
            <input
              type="checkbox"
              checked={includeTranscript}
              onChange={(e) => onToggleTranscript(e.target.checked)}
              className="h-4 w-4 accent-[#00E58A]"
            />
          </label>

          <div className="mt-3 flex flex-wrap gap-2">
            {analyzingId === selected.id ? (
              <>
                <button
                  type="button"
                  disabled
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emeraldAccent/70 px-3.5 py-2.5 text-xs font-bold text-obsidian"
                >
                  <Sparkles className="h-4 w-4" />
                  Analyzing...
                </button>
                <button
                  type="button"
                  onClick={onCancelAnalysis}
                  className="inline-flex items-center justify-center gap-1 rounded-xl border border-titanium/30 bg-obsidian px-3 py-2.5 text-xs font-semibold text-ice"
                >
                  <X className="h-3.5 w-3.5" /> Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onAnalyzeRecording(selected)}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emeraldAccent px-3.5 py-2.5 text-xs font-bold text-obsidian"
              >
                <Sparkles className="h-4 w-4" />
                {selected.report ? "View / Refresh AI" : "Analyze recording"}
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadWav(selected)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-titanium/25 bg-obsidian/70 px-3 py-2.5 text-xs font-semibold text-ice"
            >
              <Download className="h-4 w-4" /> Download
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-titanium/25 bg-surface p-8 text-center">
          <p className="text-sm font-semibold text-ice">No recordings saved offline yet</p>
          <p className="mt-1.5 text-xs leading-relaxed text-titanium">
            Record with your pendant on the first tab, or tap <b>Import WAV</b> above.
          </p>
        </div>
      )}

      {/* Saved List */}
      <div className="space-y-2.5">
        {recordings.map((rec) => {
          const isSelected = selected?.id === rec.id;
          const isEditing = editingId === rec.id;
          return (
            <div
              key={rec.id}
              className={`rounded-2xl border p-3.5 transition ${
                isSelected ? "border-emeraldAccent/55 bg-[#121e17]" : "border-titanium/15 bg-surface"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                {isEditing ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      className="w-full rounded-lg border border-emeraldAccent/40 bg-obsidian px-2.5 py-1.5 text-sm text-ice outline-none"
                      aria-label="Rename recording"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (draftTitle.trim()) await onRenameRecording(rec.id, draftTitle.trim());
                        setEditingId(null);
                      }}
                      className="rounded-lg bg-emeraldAccent p-1.5 text-obsidian"
                      aria-label="Save name"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg border border-titanium/25 p-1.5 text-titanium"
                      aria-label="Cancel rename"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelectRecording(rec.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-semibold text-ice">{rec.title}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-titanium">
                      {new Date(rec.createdAt).toLocaleDateString()} · {formatDuration(rec.durationSec)} ·{" "}
                      {(rec.sizeBytes / 1024).toFixed(1)} KB
                      {rec.report ? " · AI Ready" : ""}
                    </p>
                  </button>
                )}

                {!isEditing && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(rec.id);
                        setDraftTitle(rec.title);
                      }}
                      className="rounded-lg p-2 text-titanium hover:text-ice"
                      aria-label="Rename"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadWav(rec)}
                      className="rounded-lg p-2 text-titanium hover:text-ice"
                      aria-label="Download WAV"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(rec)}
                      className="rounded-lg p-2 text-titanium hover:text-recRed"
                      aria-label="Delete recording"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Explicit Delete Confirmation Modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-recRed/40 bg-surface p-5 shadow-2xl">
            <h2 className="text-base font-bold text-ice">Delete Recording?</h2>
            <p className="mt-2 text-xs leading-relaxed text-titanium">
              This will permanently remove <b className="text-ice">{confirmDelete.title}</b> ({confirmDelete.sizeBytes.toLocaleString()} bytes) and its AI notes from IndexedDB.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="flex-1 rounded-xl border border-titanium/25 px-4 py-2.5 text-xs font-semibold text-titanium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDelete.id;
                  setConfirmDelete(null);
                  await onDeleteRecording(id);
                }}
                className="flex-1 rounded-xl bg-recRed px-4 py-2.5 text-xs font-bold text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
