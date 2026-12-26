"use node";
import { AssemblyAI, TextToSpeechError } from "assemblyai";
import { VIDEO_MODELS, type VideoModelId } from "../../../shared/formats";
import { voiceById } from "../../../shared/presenters";
import { ClipError, without, type ClipMaker } from "./types";

/**
 * VEED Fabric films a portrait and a voice recording. It doesn't make voices, so the lines
 * are spoken by AssemblyAI text-to-speech, on the key the app already uses for transcripts,
 * even when the filming is on a visitor's own VEED key.
 * Contract: https://api.veed.io/openapi.json
 */
/** VEED_API_URL and ASSEMBLYAI_TTS_URL are only for running against a stand-in server in tests. */
const api = () => process.env.VEED_API_URL || "https://api.veed.io";
const VOICE_MODEL = "assemblyai-tts-1-1";

interface VeedJob {
  job_id: string;
  status: "PROCESSING" | "COMPLETED" | "FAILED" | "CANCELLED";
  result?: { video: { url: string } };
  error?: { code: string; message: string };
}

/** VEED's error names, in the words the rest of the app uses. */
const CODES: Record<string, { code: string; retryable: boolean }> = {
  insufficient_credits: { code: "INSUFFICIENT_BALANCE", retryable: false },
  insufficient_tokens: { code: "INSUFFICIENT_BALANCE", retryable: false },
  content_moderation: { code: "MODERATION_FAILED", retryable: false },
  unauthenticated: { code: "UNAUTHORIZED", retryable: false },
  permission_denied: { code: "PERMISSION_DENIED", retryable: false },
  rate_limited: { code: "RESOURCE_EXHAUSTED", retryable: true },
  transload_failed: { code: "MEDIA_UNREACHABLE", retryable: true },
  generation_failed: { code: "UNAVAILABLE", retryable: true },
  timeout: { code: "UNAVAILABLE", retryable: true },
};
const translate = (code = "") => CODES[code] ?? { code: code.toUpperCase() || "UNKNOWN", retryable: false };

async function call(key: string, path: string, body?: Record<string, unknown>): Promise<VeedJob> {
  let response: Response;
  try {
    response = await fetch(`${api()}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        // The links we send lead to people's photos, so keep them out of VEED's request log.
        "X-Veed-Store-IO": "0",
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    // VEED has no way to recognise a repeat. If a submit got lost it may still be rendering,
    // so only the person decides to pay for another. Asking about a job again is always safe.
    throw new ClipError(without(key, `VEED didn't answer: ${error}`), "UNAVAILABLE", !body);
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok) {
    const e = answer?.error;
    const known = response.status === 429 ? CODES.rate_limited : translate(e?.code);
    throw new ClipError(without(key, e?.message ?? `VEED answered ${response.status}`), known.code, known.retryable || (!body && response.status >= 500));
  }
  return answer.data;
}

export const veed = (key: string, film: VideoModelId): ClipMaker => ({
  models: () => ({ voice: VOICE_MODEL, video: VIDEO_MODELS[film].model }),

  async startVoice({ text, voiceId }) {
    const client = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY!, ttsBaseUrl: process.env.ASSEMBLYAI_TTS_URL || undefined });
    try {
      const spoken = await client.tts.synthesize({
        text, voice_id: voiceById(voiceId).assemblyai.id, model_id: VOICE_MODEL, language: "english", encoding: "mp3", bit_rate: 128000,
      });
      if (spoken.audio.length === 0) throw new ClipError("There was nothing to say", "NOTHING_TO_SAY", false);
      return { audio: new Blob([new Uint8Array(spoken.audio)], { type: "audio/mpeg" }), durationMs: spoken.audioDurationMs };
    } catch (error) {
      if (!(error instanceof TextToSpeechError)) throw error;
      const code = error.status === 401 || error.status === 403 ? "VOICE_UNAUTHORIZED" : error.status === 402 ? "VOICE_BALANCE" : error.status === 429 ? "VOICE_BUSY" : "VOICE_FAILED";
      throw new ClipError(error.message, code, code === "VOICE_BUSY" || (code === "VOICE_FAILED" && (error.retryable ?? false)));
    }
  },

  async startVideo({ portrait, audio }) {
    const { model, resolution } = VIDEO_MODELS[film];
    const [image_url, audio_url] = await Promise.all([portrait.url(), audio.url()]);
    if (!process.env.VEED_API_URL && /^https?:\/\/(127\.|localhost)/.test(image_url)) {
      throw new ClipError("VEED can't fetch files from a local Convex backend", "LOCAL_BACKEND", false);
    }
    const { job_id } = await call(key, `/v1/${model}`, { image_url, audio_url, resolution });
    return `${model}/${job_id}`;
  },

  async check(id) {
    const job = await call(key, `/v1/${id}`);
    if (job.status === "PROCESSING") return { state: "running" };
    if (job.status === "COMPLETED" && job.result) return { state: "done", url: job.result.video.url };
    return { state: "failed", ...translate(job.error?.code ?? job.status) };
  },
});
