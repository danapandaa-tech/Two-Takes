export const DEBATE_STATUSES = [
  "scraping",
  "take", // source is in, waiting for the person's view
  "transcribing",
  "setup", // take is in, waiting for format choices
  "writing",
  "script", // script is in, waiting for edits and casting
  "rendering",
  "ready",
  "failed",
] as const;
export type DebateStatus = (typeof DEBATE_STATUSES)[number];

const NEXT: Record<DebateStatus, DebateStatus[]> = {
  scraping: ["take", "failed"],
  take: ["scraping", "transcribing", "setup", "writing", "failed"],
  transcribing: ["setup", "take", "failed"],
  setup: ["take", "transcribing", "writing", "failed"],
  writing: ["script", "failed"],
  script: ["writing", "rendering", "setup", "failed"],
  rendering: ["ready", "failed"],
  ready: ["rendering"],
  failed: ["scraping", "transcribing", "take", "writing", "rendering"],
};
export function canMove(from: DebateStatus, to: DebateStatus): boolean {
  return from === to || NEXT[from].includes(to);
}

export type TurnStatus = "draft" | "queued" | "voicing" | "filming" | "ready" | "failed";

/** What the whole debate should be, given its turns. */
export function rollUp(turns: TurnStatus[]): { status: "rendering" | "ready" | "failed"; done: number } {
  const done = turns.filter((t) => t === "ready").length;
  if (turns.length > 0 && done === turns.length) return { status: "ready", done };
  const busy = turns.some((t) => t !== "ready" && t !== "failed");
  // Let the other clips finish before calling it failed: they are already paid for.
  if (!busy && turns.includes("failed")) return { status: "failed", done };
  return { status: "rendering", done };
}

export const MAX_ATTEMPTS = 3;
/** A long debate can have more clips than a service films at once, so the rest queue: up to 20 minutes. */
export const BUSY_WAIT_MS = 20_000;
export const MAX_BUSY_WAITS = 60;
/** Poll quickly at first, then ease off. */
export function pollDelayMs(polls: number): number {
  return Math.min(4000 + polls * 1000, 15000);
}
export const MAX_POLLS = 120;

export function badge(status: DebateStatus, done = 0, total = 0): string {
  switch (status) {
    case "scraping": return "Reading the link";
    case "take": return "Needs your take";
    case "transcribing": return "Transcribing";
    case "setup": return "Pick a format";
    case "writing": return "Writing";
    case "script": return "Script ready";
    case "rendering": return `Rendering ${done}/${total}`;
    case "ready": return "Ready";
    case "failed": return "Needs a retry";
  }
}
