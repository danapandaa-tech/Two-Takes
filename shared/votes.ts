import type { Side } from "./formats";
export interface Tally {
  you: number;
  contrarian: number;
}
/** Move one voter from their previous side (if any) to the next one. */
export function applyVote(tally: Tally, previous: Side | null, next: Side): Tally {
  if (previous === next) return tally;
  const out = { ...tally };
  if (previous) out[previous] = Math.max(0, out[previous] - 1);
  out[next] += 1;
  return out;
}
export function percentages(t: Tally): Tally {
  const total = t.you + t.contrarian;
  if (total === 0) return { you: 50, contrarian: 50 };
  const you = Math.round((t.you / total) * 100);
  return { you, contrarian: 100 - you };
}
export function leader(t: Tally): Side | "tie" {
  return t.you === t.contrarian ? "tie" : t.you > t.contrarian ? "you" : "contrarian";
}
