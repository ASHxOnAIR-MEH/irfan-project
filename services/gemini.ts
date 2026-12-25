import { IntelligenceReport, LanguagePreference } from "@/types/ambient";

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash-lite";
export const AVAILABLE_GEMINI_MODELS = [
  { id: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite (Low-cost GA default)" },
  { id: "gemini-3.1-flash-lite-preview", label: "Gemini 3.1 Flash-Lite Preview" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
];

export interface GeminiKeyCheckResult {
  ok: boolean;
  message: string;
  modelVerified?: boolean;
  modelsCount?: number;
}

export async function validateGeminiKey(apiKey: string, model: string): Promise<GeminiKeyCheckResult> {
  const key = apiKey.trim();
  if (!key) {
    return { ok: false, message: "Paste your API key first." };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, message: "Phone is offline. Reconnect to normal Wi-Fi or mobile data to verify your key." };
  }
  const cleanModel = (model || DEFAULT_GEMINI_MODEL).trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(cleanModel)) {
    return { ok: false, message: "Model ID contains invalid characters." };
  }

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}`, {
      method: "GET",
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      return {
        ok: true,
        modelVerified: true,
        message: "API key verified and ready.",
      };
    }

    const msgMap: Record<number, string> = {
      400: `Model "${cleanModel}" was rejected by the AI service. Try ${DEFAULT_GEMINI_MODEL}.`,
      401: "API key rejected (401). Check for missing or extra characters.",
      403: "API key permission denied (403). Enable Generative Language API or check key restrictions.",
      404: `Model "${cleanModel}" not found for your key. Choose ${DEFAULT_GEMINI_MODEL}.`,
      429: "Key recognized, but AI service rate limit or quota (429) was reached.",
    };
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      message: msgMap[res.status] || `AI service returned HTTP ${res.status}: ${errText.slice(0, 140)}`,
    };
  } catch (e) {
    return {
      ok: false,
      message:
        e instanceof Error && e.name === "TimeoutError"
          ? "Request timed out. Verify your internet connection (not the pendant Wi-Fi)."
          : "Network error reaching the AI service. Connect to internet first.",
    };
  }
}

// Prefer binary resumable upload above ~1.5 MB (~47 s of 16 kHz mono WAV) so phones avoid
// base64 encoding spikes, giant UTF-16 JSON strings, and extra cellular upload overhead.
// Falls back to zero-copy Blob inline upload up to 13.5 MB if the upload header is blocked.
const PREFERRED_INLINE_AUDIO_BYTES = 1_500_000;
const MAX_INLINE_AUDIO_BYTES = 13_500_000;
const MAX_FILE_UPLOAD_BYTES = 100_000_000;

function combineAbortSignals(userSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!userSignal) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([userSignal, timeoutSignal]);
  }
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort(userSignal.reason ?? timeoutSignal.reason);
  if (userSignal.aborted) {
    ctrl.abort(userSignal.reason);
  } else {
    userSignal.addEventListener("abort", onAbort, { once: true });
    timeoutSignal.addEventListener("abort", onAbort, { once: true });
  }
  return ctrl.signal;
}

class NonFatalUploadError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "NonFatalUploadError";
  }
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Analysis cancelled.", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Analysis cancelled.", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Failed reading WAV data."));
    reader.readAsDataURL(blob);
  });
}

function languageInstruction(pref: LanguagePreference): string {
  if (pref === "ml") return "Audio may be in Malayalam. Provide clear structured output in Malayalam (keeping technical terms clear) and faithful transcript if enabled.";
  if (pref === "en") return "Provide concise structured output in English.";
  if (pref === "mixed") return "Speakers may mix Malayalam and English (Manglish / code-switching). Accurately understand both languages, preserve key Malayalam/English names/facts, and summarize cleanly.";
  return "Detect spoken language automatically (English, Malayalam, or mixed Malayalam-English conversations). Preserve exact meaning across both languages.";
}

function buildPrompt(includeTranscript: boolean, languagePref: LanguagePreference): string {
  return [
    "You are analyzing an audio recording captured by an Ambient Memory Pendant.",
    languageInstruction(languagePref),
    "Return ONLY valid JSON matching this exact structure (no markdown code fences):",
    "{",
    '  "languageDetected": "string (e.g. English, Malayalam, Mixed Malayalam-English)",',
    '  "executiveSummary": "concise 2-4 sentence summary",',
    '  "importantPoints": ["key facts or takeaways"],',
    '  "studyNotes": ["structured learning or reference notes"],',
    '  "actionItems": ["concrete tasks or follow-ups mentioned"],',
    '  "decisions": ["explicit decisions reached"],',
    '  "questions": ["open questions or clarifications needed"]' + (includeTranscript ? "," : ""),
    ...(includeTranscript ? ['  "transcript": "faithful transcription preserving English and Malayalam phrases"'] : []),
    "}",
    "If a list has no items from the audio, return an empty array []. Do not invent spoken content.",
  ].join("\n");
}

async function uploadToGeminiFilesApi(
  apiKey: string,
  wavBlob: Blob,
  displayName: string,
  userSignal?: AbortSignal
): Promise<{ uri: string; name: string }> {
  const mimeType = wavBlob.type || "audio/wav";
  let startRes: Response;
  try {
    startRes = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(wavBlob.size),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "Content-Type": "application/json",
      },
      signal: combineAbortSignals(userSignal, 30_000),
      body: JSON.stringify({ file: { display_name: displayName } }),
    });
  } catch (e) {
    if (userSignal?.aborted) throw new DOMException("Analysis cancelled.", "AbortError");
    throw new NonFatalUploadError((e as Error)?.message || "Upload session blocked.");
  }

  if (!startRes.ok) {
    const errTxt = await startRes.text().catch(() => "");
    if (startRes.status === 401 || startRes.status === 403 || startRes.status === 429) {
      throw new Error(`AI service Files API rejected (${startRes.status}): ${errTxt.slice(0, 180)}`);
    }
    throw new NonFatalUploadError(`AI service Files API start failed (${startRes.status}): ${errTxt.slice(0, 220)}`);
  }

  const uploadUrl = startRes.headers.get("X-Goog-Upload-URL") || startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new NonFatalUploadError("AI service Files API did not return X-Goog-Upload-URL.");
  }

  const putRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Command": "upload, finalize",
      "X-Goog-Upload-Offset": "0",
      "Content-Type": mimeType,
    },
    signal: combineAbortSignals(userSignal, 120_000),
    body: wavBlob,
  });

  if (!putRes.ok) {
    const errTxt = await putRes.text().catch(() => "");
    throw new Error(`AI service Files API upload failed (${putRes.status}): ${errTxt.slice(0, 220)}`);
  }

  const info = await putRes.json();
  const fileObj = info.file || info;
  if (!fileObj?.uri || !fileObj?.name) {
    throw new Error("AI service Files API response missing file URI/name.");
  }

  // Poll with gentle backoff so the cellular radio stays cool while processing
  let state = fileObj.state;
  let attempts = 0;
  const pollDelays = [1500, 2500, 3000];
  while (state === "PROCESSING" && attempts < 18) {
    await sleepAbortable(pollDelays[Math.min(attempts, pollDelays.length - 1)], userSignal);
    const stRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileObj.name}`, {
      headers: { "x-goog-api-key": apiKey },
      signal: combineAbortSignals(userSignal, 15_000),
    });
    if (stRes.ok) {
      const stData = await stRes.json();
      state = stData.state;
      if (state === "FAILED") throw new Error("AI service audio processing failed.");
    }
    attempts++;
  }

  return { uri: fileObj.uri, name: fileObj.name };
}

export async function analyzeRecordingWithGemini(params: {
  apiKey: string;
  model: string;
  wavBlob: Blob;
  title: string;
  includeTranscript: boolean;
  languagePref: LanguagePreference;
  signal?: AbortSignal;
}): Promise<IntelligenceReport> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error("Enter your API key in Settings first.");
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("Reconnect to the internet (leave the pendant Wi-Fi) before analyzing.");
  }
  if (params.wavBlob.size < 44) {
    throw new Error("Recording file is empty or corrupted.");
  }
  if (params.wavBlob.size > MAX_FILE_UPLOAD_BYTES) {
    throw new Error(`WAV size (${(params.wavBlob.size / 1e6).toFixed(1)} MB) exceeds maximum supported upload limit.`);
  }

  const model = (params.model || DEFAULT_GEMINI_MODEL).trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) {
    throw new Error("AI model unavailable.");
  }
  const prompt = buildPrompt(params.includeTranscript, params.languagePref);
  const mimeType = params.wavBlob.type || "audio/wav";

  const responseSchema = {
    type: "object",
    required: [
      "languageDetected",
      "executiveSummary",
      "importantPoints",
      "studyNotes",
      "actionItems",
      "decisions",
      "questions",
    ],
    properties: {
      languageDetected: { type: "string" },
      executiveSummary: { type: "string" },
      importantPoints: { type: "array", items: { type: "string" } },
      studyNotes: { type: "array", items: { type: "string" } },
      actionItems: { type: "array", items: { type: "string" } },
      decisions: { type: "array", items: { type: "string" } },
      questions: { type: "array", items: { type: "string" } },
      ...(params.includeTranscript ? { transcript: { type: "string" } } : {}),
    },
  };

  const generationConfig: Record<string, unknown> = {
    responseMimeType: "application/json",
    responseSchema,
    temperature: 0.2,
    maxOutputTokens: params.includeTranscript ? 8192 : 2048,
    ...(model === "gemini-2.5-flash-lite" ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
  };

  let requestBody: BodyInit;
  let uploadedFileName: string | null = null;

  const canTryFilesApi = params.wavBlob.size > PREFERRED_INLINE_AUDIO_BYTES;
  const estimatedInlineEnvelopeBytes = Math.ceil((params.wavBlob.size * 4) / 3) + prompt.length + 1024;
  const canUseInline = params.wavBlob.size <= MAX_INLINE_AUDIO_BYTES && estimatedInlineEnvelopeBytes < 19_000_000;

  let usedFilesApi = false;
  if (canTryFilesApi) {
    try {
      const uploaded = await uploadToGeminiFilesApi(apiKey, params.wavBlob, params.title, params.signal);
      uploadedFileName = uploaded.name;
      requestBody = JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { fileData: { mimeType, fileUri: uploaded.uri } }] }],
        generationConfig,
      });
      usedFilesApi = true;
    } catch (err) {
      if (!(err instanceof NonFatalUploadError) || !canUseInline) {
        throw err;
      }
      // Header blocked by CORS or transient start error: fall back cleanly to zero-copy Blob inline body
    }
  }

  if (!usedFilesApi) {
    if (!canUseInline) {
      throw new Error("This recording is too large for inline upload. Retry on a stable internet connection.");
    }
    const b64 = await blobToBase64(params.wavBlob);
    // Assemble JSON as a Blob so V8 never scans/copies the multi-megabyte base64 string via JSON.stringify
    requestBody = new Blob(
      [
        '{"contents":[{"parts":[{"text":',
        JSON.stringify(prompt),
        '},{"inlineData":{"mimeType":',
        JSON.stringify(mimeType),
        ',"data":"',
        b64,
        '"}}]}],"generationConfig":',
        JSON.stringify(generationConfig),
        "}",
      ],
      { type: "application/json" }
    );
  }

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
      },
      signal: combineAbortSignals(params.signal, 120_000),
      body: requestBody!,
    });

    if (!res.ok) {
      const msgMap: Record<number, string> = {
        400: "AI service rejected the request or audio format. Check your model ID.",
        401: "Invalid API key (401). Open Settings and verify your key.",
        403: "API key lacks Generative Language permissions (403).",
        404: `Model "${model}" unavailable (404). Try ${DEFAULT_GEMINI_MODEL}.`,
        429: "AI service quota or rate limit exceeded (429). Retry shortly.",
      };
      const txt = await res.text().catch(() => "");
      throw new Error(msgMap[res.status] || `AI service request failed (${res.status}): ${txt.slice(0, 220)}`);
    }

    const json = await res.json();
    if (json?.candidates?.[0]?.finishReason === "MAX_TOKENS") {
      throw new Error("AI service output reached token limit. Disable full transcript or test a shorter recording.");
    }
    const parts = json?.candidates?.[0]?.content?.parts as { thought?: boolean; text?: string }[] | undefined;
    const rawText = (parts || [])
      .filter((p) => !p?.thought)
      .map((p) => p?.text || "")
      .join("");
    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(cleaned || "{}");

    const strArr = (v: unknown): string[] =>
      Array.isArray(v) ? v.map((x) => String(x)).filter(Boolean) : [];

    return {
      model,
      generatedAt: Date.now(),
      languageDetected: String(parsed.languageDetected || "Auto"),
      executiveSummary: String(parsed.executiveSummary || "No summary returned."),
      importantPoints: strArr(parsed.importantPoints),
      studyNotes: strArr(parsed.studyNotes),
      actionItems: strArr(parsed.actionItems),
      decisions: strArr(parsed.decisions),
      questions: strArr(parsed.questions),
      transcript: params.includeTranscript && parsed.transcript ? String(parsed.transcript) : undefined,
    };
  } finally {
    if (uploadedFileName) {
      // Best-effort cleanup of uploaded temporary Gemini file
      fetch(`https://generativelanguage.googleapis.com/v1beta/${uploadedFileName}`, {
        method: "DELETE",
        headers: { "x-goog-api-key": apiKey },
      }).catch(() => {});
    }
  }
}
