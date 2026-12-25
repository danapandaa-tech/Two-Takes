import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import type { Side } from "../../shared/formats";
import { EXAMPLE, EXAMPLE_SHARE_ID, exampleClip } from "../../shared/example";
import { estimateTurnSeconds } from "../../shared/formats";
import { presetById } from "../../shared/presenters";

export type Show = Omit<NonNullable<FunctionReturnType<typeof api.debates.shared>>, "_id" | "turns" | "you" | "contrarian"> & {
  _id: string | null;
  turns: Omit<NonNullable<FunctionReturnType<typeof api.debates.shared>>["turns"][number], "_id">[];
  you: Face | null;
  contrarian: Face | null;
};
export interface Face {
  name: string;
  presetId: string | null;
  imageUrl: string | null;
}
export type Turn = Show["turns"][number];

export const SIDES: Side[] = ["you", "contrarian"];
export const portrait = (f: Face | null) => f?.imageUrl ?? (f?.presetId ? `/presenters/${f.presetId}.jpg` : "/presenters/juno.jpg");
/** Our own drawn characters have a gentle idle loop and a talking loop. Photos don't. */
export const loop = (f: Face | null, kind: "idle" | "talk") =>
  f?.presetId && !f.imageUrl ? `/presenters/${f.presetId}-${kind}.mp4` : null;
export const turnMs = (t: Turn) => t.durationMs ?? estimateTurnSeconds(t.text) * 1000;
export const labelFor = (s: Show, side: Side) => (side === "you" ? s.youLabel : s.contrarianLabel);

/** The clip a side has loaded: its current line, or the next one it will say. */
export function clipFor(show: Show, side: Side, index: number): string | null {
  const own = show.turns.filter((t) => t.speaker === side);
  return (own.find((t) => t.index >= index) ?? own.at(-1))?.clipUrl ?? null;
}

/** The example, playable before the server answers. */
export const EXAMPLE_SHOW: Show = {
  _id: null,
  shareId: EXAMPLE_SHARE_ID,
  title: EXAMPLE.title,
  status: "ready",
  error: null,
  failedAt: null,
  format: EXAMPLE.format,
  heat: EXAMPLE.heat,
  hook: EXAMPLE.hook,
  youLabel: EXAMPLE.youLabel,
  contrarianLabel: EXAMPLE.contrarianLabel,
  agree: EXAMPLE.agree,
  question: EXAMPLE.question,
  mocked: ["firecrawl", "llm", "clips"],
  votes: { you: 0, contrarian: 0 },
  example: true,
  source: { ...EXAMPLE.source, sensitive: false, mocked: true },
  you: { name: presetById(EXAMPLE.you)!.name, presetId: EXAMPLE.you, imageUrl: null },
  contrarian: { name: presetById(EXAMPLE.contrarian)!.name, presetId: EXAMPLE.contrarian, imageUrl: null },
  turns: EXAMPLE.turns.map((t) => ({
    index: t.index, speaker: t.speaker, kind: t.kind, text: t.text, basis: t.basis, status: "ready" as const,
    error: null, clipUrl: exampleClip(t.index), durationMs: t.durationMs, cues: t.cues, captionsFrom: "estimate" as const,
  })),
};
