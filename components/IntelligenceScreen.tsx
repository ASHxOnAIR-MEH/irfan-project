"use client";

import React, { useState } from "react";
import { Sparkles, Copy, Download, RotateCw, Check } from "lucide-react";
import { StoredRecording } from "@/types/ambient";

interface IntelligenceScreenProps {
  recordings: StoredRecording[];
  activeRecordingId: string | null;
  analyzingId: string | null;
  onSelectRecording: (id: string) => void;
  onRetryAnalysis: (rec: StoredRecording) => Promise<void>;
}

function toMarkdown(rec: StoredRecording): string {
  const r = rec.report;
  if (!r) return "";
  const section = (title: string, items: string[]) =>
    `## ${title}\n${items.length ? items.map((x) => `- ${x}`).join("\n") : "- None"}\n`;

  return [
    `# ${rec.title}`,
    `Model: ${r.model} | Language: ${r.languageDetected} | Generated: ${new Date(r.generatedAt).toLocaleString()}`,
    "",
    `## Executive Summary\n${r.executiveSummary}\n`,
    section("Important Points", r.importantPoints),
    section("Study Notes", r.studyNotes),
    section("Action Items", r.actionItems),
    section("Decisions", r.decisions),
    section("Questions", r.questions),
    r.transcript ? `## Full Transcription\n${r.transcript}\n` : "",
  ].join("\n");
}

export const IntelligenceScreen = React.memo(function IntelligenceScreen({
  recordings,
  activeRecordingId,
  analyzingId,
  onSelectRecording,
  onRetryAnalysis,
}: IntelligenceScreenProps) {
  const [copied, setCopied] = useState(false);
  const selected = recordings.find((r) => r.id === activeRecordingId) || recordings[0] || null;
  const report = selected?.report;

  const copyReport = async () => {
    if (!selected || !report) return;
    await navigator.clipboard.writeText(toMarkdown(selected));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const exportMarkdown = () => {
    if (!selected || !report) return;
    const blob = new Blob([toMarkdown(selected)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selected.title.replace(/[^a-zA-Z0-9_-]+/g, "_")}-report.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-4">
      <div className="px-1">
        <p className="text-[11px] font-semibold tracking-[0.22em] text-emeraldAccent uppercase">AI Audio Synthesis</p>
        <h1 className="text-xl font-bold text-ice">Intelligence</h1>
      </div>

      {/* Recording Switcher */}
      {recordings.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {recordings.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelectRecording(r.id)}
              className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                selected?.id === r.id
                  ? "border-emeraldAccent bg-emeraldAccent/15 text-emeraldAccent"
                  : "border-titanium/20 bg-surface text-titanium"
              }`}
            >
              {r.title}
            </button>
          ))}
        </div>
      )}

      {!selected ? (
        <div className="rounded-3xl border border-dashed border-titanium/25 bg-surface p-8 text-center text-xs text-titanium">
          Import a pendant WAV recording first under <b>Recordings</b>.
        </div>
      ) : !report ? (
        <div className="rounded-3xl border border-emeraldAccent/20 bg-surface p-6 text-center">
          <Sparkles className="mx-auto mb-3 h-8 w-8 text-emeraldAccent" />
          <h2 className="text-sm font-bold text-ice">No AI Report Cached for {selected.title}</h2>
          <p className="mt-1.5 text-xs leading-relaxed text-titanium">
            Audio remains offline and playable without AI. Add your API key under Settings, then AI Model, reconnect to the internet, and confirm analysis when ready.
          </p>
          <button
            type="button"
            disabled={analyzingId === selected.id}
            onClick={() => onRetryAnalysis(selected)}
            className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-emeraldAccent px-5 py-2.5 text-xs font-bold text-obsidian shadow-glow disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {analyzingId === selected.id ? "Analyzing Audio..." : "Analyze Selected WAV"}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emeraldAccent/25 bg-[#111d16] p-3">
            <div className="text-[11px] font-mono text-titanium">
              <span className="text-emeraldAccent">{report.languageDetected}</span> · {report.model}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={copyReport}
                className="inline-flex items-center gap-1 rounded-xl border border-titanium/25 bg-obsidian/70 px-2.5 py-1.5 text-[11px] font-semibold text-ice"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emeraldAccent" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={exportMarkdown}
                className="inline-flex items-center gap-1 rounded-xl border border-titanium/25 bg-obsidian/70 px-2.5 py-1.5 text-[11px] font-semibold text-ice"
              >
                <Download className="h-3.5 w-3.5" /> Export .md
              </button>
              <button
                type="button"
                disabled={analyzingId === selected.id}
                onClick={() => onRetryAnalysis(selected)}
                className="inline-flex items-center gap-1 rounded-xl border border-emeraldAccent/35 bg-emeraldDark/60 px-2.5 py-1.5 text-[11px] font-semibold text-emeraldAccent disabled:opacity-50"
              >
                <RotateCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          </div>

          <ReportBlock title="Executive Summary" body={report.executiveSummary} />
          <ReportList title="Important Points" items={report.importantPoints} />
          <ReportList title="Study Notes" items={report.studyNotes} />
          <ReportList title="Action Items" items={report.actionItems} accent />
          <ReportList title="Decisions" items={report.decisions} />
          <ReportList title="Questions" items={report.questions} />
          {report.transcript && <ReportBlock title="Full Transcription" body={report.transcript} mono />}
        </div>
      )}
    </div>
  );
});

function ReportBlock({ title, body, mono }: { title: string; body: string; mono?: boolean }) {
  return (
    <div className="rounded-2xl border border-titanium/15 bg-surface p-4">
      <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-emeraldAccent">{title}</h3>
      <p className={`whitespace-pre-wrap text-sm leading-relaxed text-ice ${mono ? "font-mono text-xs" : ""}`}>
        {body}
      </p>
    </div>
  );
}

function ReportList({ title, items, accent }: { title: string; items: string[]; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${accent ? "border-emeraldAccent/30 bg-[#111e17]" : "border-titanium/15 bg-surface"}`}>
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-emeraldAccent">{title}</h3>
      {items.length ? (
        <ul className="space-y-1.5 text-sm text-ice">
          {items.map((item, i) => (
            <li key={i} className="flex gap-2">
              <span className="text-emeraldAccent">•</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-titanium">None noted.</p>
      )}
    </div>
  );
}
