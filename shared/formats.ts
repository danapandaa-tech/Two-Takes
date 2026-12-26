export type Side = "you" | "contrarian";
export type FormatId = "short" | "debate" | "lightning" | "long";
export type Heat = "friendly" | "spirited" | "fierce";
export type TurnKind = "hook" | "case" | "rebuttal" | "close";

export interface FormatSpec {
  id: FormatId;
  label: string;
  blurb: string;
  targetSec: number;
  turns: number;
  maxWordsPerTurn: number;
  aspect: "9:16" | "16:9";
  /** Too expensive for the app to pay for: filmed on the visitor's own key, or played as a demo. */
  ownKeyOnly?: boolean;
}

export const FORMATS: Record<FormatId, FormatSpec> = {
  short: {
    id: "short",
    label: "45-second Short",
    blurb: "Vertical, stacked split-screen. Made for Shorts, Reels and TikTok.",
    targetSec: 45,
    turns: 5,
    maxWordsPerTurn: 24,
    aspect: "9:16",
  },
  debate: {
    id: "debate",
    label: "90-second debate",
    blurb: "Landscape, side by side. Room for a real argument.",
    targetSec: 90,
    turns: 6,
    maxWordsPerTurn: 40,
    aspect: "16:9",
  },
  lightning: {
    id: "lightning",
    label: "Lightning round",
    blurb: "Six rapid one-liners. Fastest and cheapest to render.",
    targetSec: 22,
    turns: 6,
    maxWordsPerTurn: 11,
    aspect: "16:9",
  },
  long: {
    id: "long",
    label: "3-minute debate",
    blurb: "Landscape, twelve turns. The full argument, filmed on your own key.",
    targetSec: 180,
    turns: 12,
    maxWordsPerTurn: 40,
    aspect: "16:9",
    ownKeyOnly: true,
  },
};

export const HEATS: Record<Heat, { label: string; blurb: string; prompt: string }> = {
  friendly: {
    label: "Friendly",
    blurb: "Two mates over coffee",
    prompt: "Warm and curious. Concede good points out loud.",
  },
  spirited: {
    label: "Spirited",
    blurb: "A proper back-and-forth",
    prompt: "Confident and quick, with playful jabs at the idea.",
  },
  fierce: {
    label: "Fierce but fair",
    blurb: "Gloves off, manners on",
    prompt:
      "Blunt and high-energy. Attack the argument as hard as the source allows, never the person.",
  },
};

/** Conversational presenter pace. */
export const WORDS_PER_SECOND = 2.6;
/** Breath and cut between speakers. */
export const TURN_GAP_SEC = 0.35;
export const MIN_TURN_SEC = 1.2;

export function countWords(text: string): number {
  return (text.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu) ?? []).length;
}

export function estimateTurnSeconds(text: string): number {
  const words = countWords(text);
  if (words === 0) return 0;
  // Sentence ends and commas cost a little air time on top of the words.
  const stops = (text.match(/[.!?](?=\s|$)/g) ?? []).length;
  const commas = (text.match(/[,;:](?=\s)/g) ?? []).length;
  const sec = words / WORDS_PER_SECOND + Math.max(0, stops - 1) * 0.25 + commas * 0.1;
  return Math.max(MIN_TURN_SEC, Math.round(sec * 10) / 10);
}

export function estimateScriptSeconds(texts: string[]): number {
  const spoken = texts.map(estimateTurnSeconds).filter((s) => s > 0);
  if (spoken.length === 0) return 0;
  const total = spoken.reduce((a, b) => a + b, 0) + (spoken.length - 1) * TURN_GAP_SEC;
  return Math.round(total * 10) / 10;
}

export type DurationFit = "short" | "good" | "long";
export function durationFit(seconds: number, format: FormatId): DurationFit {
  const target = FORMATS[format].targetSec;
  if (seconds > target * 1.2) return "long";
  if (seconds < target * 0.6) return "short";
  return "good";
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The services that can film a debate. See convex/lib/clips. */
export const CLIP_SERVICES = {
  hedra: { name: "Hedra", keys: ["HEDRA_API_KEY"], drawsPresenters: true },
  veed: { name: "VEED", keys: ["VEED_API_KEY", "ASSEMBLYAI_API_KEY"], drawsPresenters: false },
} as const;
export type ClipService = keyof typeof CLIP_SERVICES;

/**
 * Talking-presenter models, with the prices each service listed on 25 Dec 2026. All of them
 * take one portrait and one audio file and perform it exactly.
 */
export const VIDEO_MODELS = {
  "hedra-avatar": { service: "hedra", label: "Hedra Avatar, 720p", model: "hedra-avatar", centsPerSec: 5, resolution: "720p" },
  "hedra-avatar-540p": { service: "hedra", label: "Hedra Avatar, 540p", model: "hedra-avatar", centsPerSec: 2.5, resolution: "540p" },
  "omnihuman-15": { service: "hedra", label: "OmniHuman 1.5", model: "omnihuman-15", centsPerSec: 16, resolution: "720p" },
  "fabric-2.0": { service: "veed", label: "Fabric 2.0, 720p", model: "fabric-2.0", centsPerSec: 10, resolution: "720p" },
  "fabric-2.0-1080p": { service: "veed", label: "Fabric 2.0, 1080p", model: "fabric-2.0", centsPerSec: 15, resolution: "1080p" },
  "fabric-1.0-480p": { service: "veed", label: "Fabric 1.0, 480p", model: "fabric-1.0", centsPerSec: 8, resolution: "480p" },
} as const;
export type VideoModelId = keyof typeof VIDEO_MODELS;
export const DEFAULT_VIDEO_MODEL: Record<ClipService, VideoModelId> = { hedra: "hedra-avatar", veed: "fabric-2.0" };
export const HEDRA_IMAGE_CENTS = 8;

/** Round each clip up to a whole second, so the estimate errs on the expensive side. */
export function estimateRenderCents(texts: string[], model: VideoModelId): number {
  const seconds = texts.reduce((sum, t) => sum + Math.ceil(estimateTurnSeconds(t)), 0);
  return Math.ceil(seconds * VIDEO_MODELS[model].centsPerSec);
}
