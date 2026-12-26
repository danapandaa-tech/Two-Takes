import { CLIP_SERVICES, DEFAULT_VIDEO_MODEL, VIDEO_MODELS, type ClipService, type VideoModelId } from "../../shared/formats";

export type Provider = "firecrawl" | "assemblyai" | "llm" | "clips";
const has = (name: string) => (process.env[name] ?? "").trim().length > 0;

/** DEMO_MODE=1 forces every provider to its stand-in, even when keys exist. */
export function isLive(p: Provider): boolean {
  if (process.env.DEMO_MODE === "1") return false;
  switch (p) {
    case "firecrawl": return has("FIRECRAWL_API_KEY");
    case "assemblyai": return has("ASSEMBLYAI_API_KEY");
    case "llm": return has("ANTHROPIC_API_KEY") || has("OPENROUTER_API_KEY");
    case "clips": return missingClipKeys().length === 0;
  }
}
export const workosLive = () => has("WORKOS_CLIENT_ID") && process.env.WORKOS_CLIENT_ID !== "demo";
export const sentryLive = () => has("SENTRY_DSN");

/** Who films. CLIP_PROVIDER decides; without it, whoever has a key, and Hedra if both do. */
export function clipService(): ClipService {
  const wanted = process.env.CLIP_PROVIDER ?? "";
  if (Object.hasOwn(CLIP_SERVICES, wanted)) return wanted as ClipService;
  return has("VEED_API_KEY") && !has("HEDRA_API_KEY") ? "veed" : "hedra";
}
export const missingClipKeys = (): string[] => CLIP_SERVICES[clipService()].keys.filter((k) => !has(k));

/** Set VIDEO_MODEL to trade quality for price. A name the service doesn't have means its default. */
export function videoModel(service: ClipService = clipService()): VideoModelId {
  const wanted = process.env.VIDEO_MODEL ?? "";
  const known = Object.hasOwn(VIDEO_MODELS, wanted) && VIDEO_MODELS[wanted as VideoModelId].service === service;
  return known ? (wanted as VideoModelId) : DEFAULT_VIDEO_MODEL[service];
}

/** What a visitor can film with on their own key. VEED needs our AssemblyAI key for the voices. */
export function ownKeyModels(): Record<ClipService, VideoModelId | null> {
  if (process.env.DEMO_MODE === "1") return { hedra: null, veed: null };
  return { hedra: videoModel("hedra"), veed: isLive("assemblyai") ? videoModel("veed") : null };
}

const cents = (name: string, fallbackUsd: number) => {
  const n = Number(process.env[name]);
  return Math.round((has(name) && Number.isFinite(n) && n >= 0 ? n : fallbackUsd) * 100);
};
/** Rendering costs real money, so there is a ceiling per day for the app and per person. */
export const dailyCapCents = () => cents("RENDER_DAILY_CAP_USD", 15);
export const personCapCents = () => cents("RENDER_USER_DAILY_CAP_USD", 10);
/** Page reads, transcripts and scripts per day, across everyone. */
export const dailyStepCap = () => {
  const n = Number(process.env.STEPS_DAILY_CAP);
  return has("STEPS_DAILY_CAP") && Number.isFinite(n) && n >= 0 ? n : 300;
};
