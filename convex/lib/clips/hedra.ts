"use node";
import { VIDEO_MODELS, type Heat, type VideoModelId } from "../../../shared/formats";
import { ClipError, without, type ClipMaker } from "./types";

/** Small client for Hedra API v3. Contract: https://www.hedra.com/docs/openapi-v3.json */
/** HEDRA_API_URL is only for running against a stand-in server in tests. */
const api = () => process.env.HEDRA_API_URL || "https://api.hedra.com/v3";
const VOICE_MODEL = "elevenlabs-flash-v2";
const IMAGE_MODEL = "nano-banana-2";

type MediaRef = { source: "url"; url: string };
interface ErrorEnvelope {
  code: string;
  message: string;
  retryable?: boolean;
}
interface HedraOutput {
  status: "COMPLETED" | "FAILED" | "EXPIRED";
  asset_id: string | null;
  url: string | null;
  duration_ms: number | null;
  error?: ErrorEnvelope | null;
}
interface HedraJob {
  job_id: string;
  status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED" | "FAILED";
  outputs?: HedraOutput[];
  error?: ErrorEnvelope | null;
}

async function call<T>(key: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${api()}${path}`, {
    ...init,
    headers: { Authorization: `Key ${key}`, ...init.headers },
    signal: AbortSignal.timeout(60_000),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const e: ErrorEnvelope | undefined = body?.error;
    throw new ClipError(
      without(key, e?.message ?? `Hedra answered ${response.status}`),
      response.status === 429 ? "RESOURCE_EXHAUSTED" : (e?.code ?? "UNKNOWN"),
      e?.retryable ?? (response.status === 429 || response.status >= 500),
    );
  }
  return body as T;
}

/**
 * Start a job. If the connection drops we resend with the same idempotency key, so Hedra
 * hands back the first job instead of charging for a second one.
 */
async function submit(key: string, model: string, input: Record<string, unknown>, idempotencyKey: string): Promise<string> {
  const send = () =>
    call<{ job_id: string }>(key, `/models/${model}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input, idempotency_key: idempotencyKey }),
    });
  try {
    return (await send()).job_id;
  } catch (error) {
    if (error instanceof ClipError) throw error;
    return (await send()).job_id;
  }
}
async function uploadFile(key: string, blob: Blob, name: string): Promise<MediaRef> {
  const form = new FormData();
  form.append("file", blob, name);
  const { url } = await call<{ url: string }>(key, "/files", { method: "POST", body: form });
  return { source: "url", url };
}

const MANNER: Record<Heat, string> = {
  friendly: "Warm, relaxed gestures.",
  spirited: "Animated face and quick, confident gestures.",
  fierce: "Intense focus and emphatic gestures, never hostile.",
};

export const hedra = (key: string, film: VideoModelId): ClipMaker => ({
  models: () => ({ voice: VOICE_MODEL, video: VIDEO_MODELS[film].model, image: IMAGE_MODEL }),

  startVoice: async ({ text, voiceId, heat }) => ({
    jobId: await submit(key, VOICE_MODEL, { text, voice_id: voiceId, stability: 0.5, speed: heat === "fierce" ? 1.08 : 1 }, crypto.randomUUID()),
  }),

  async startVideo({ portrait, audio, heat }) {
    const { model, resolution } = VIDEO_MODELS[film];
    const [audioRef, imageRef] = await Promise.all([
      audio.blob().then((b) => uploadFile(key, b, "line.mp3")),
      portrait.blob().then((b) => uploadFile(key, b, "presenter.jpg")),
    ]);
    const input = {
      start_image: imageRef,
      audio: audioRef,
      resolution,
      aspect_ratio: "16:9",
      prompt: `A presenter in a lively, good-natured debate speaks straight to camera. ${MANNER[heat]} Static camera.`,
    };
    return await submit(key, model, input, crypto.randomUUID());
  },

  startImage: ({ description, key: once }) =>
    submit(
      key,
      IMAGE_MODEL,
      {
        prompt: `Photorealistic medium close-up of an original, fictional adult video presenter: ${description}. Facing the camera, head and shoulders centred, mouth closed, hands out of frame, soft studio light, uncluttered background. Must not resemble any real or famous person. No text, logos or watermarks.`,
        aspect_ratio: "16:9",
        resolution: "1K",
      },
      once,
    ),

  async check(id) {
    const now = await call<{ status: HedraJob["status"]; progress?: number | null }>(key, `/jobs/${id}/status`);
    if (now.status === "IN_QUEUE" || now.status === "IN_PROGRESS") return { state: "running", progress: now.progress ?? undefined };
    const job = await call<HedraJob>(key, `/jobs/${id}`);
    const output = job.outputs?.[0];
    if (job.status === "COMPLETED" && output?.status === "COMPLETED" && output.url) {
      return { state: "done", url: output.url, durationMs: output.duration_ms ?? undefined };
    }
    const problem = job.error ?? output?.error;
    return { state: "failed", code: problem?.code ?? "UNKNOWN", retryable: problem?.retryable ?? false };
  },
});
