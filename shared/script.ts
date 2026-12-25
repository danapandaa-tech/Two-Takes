import { FORMATS, countWords, type FormatId, type Side, type TurnKind } from "./formats";

export interface ScriptTurn {
  speaker: Side;
  kind: TurnKind;
  text: string;
  /** "source" when the line leans on a fact from the page, "opinion" when it is a view. */
  basis: "source" | "opinion";
}
export interface DebateScript {
  title: string;
  hook: string;
  youLabel: string;
  contrarianLabel: string;
  turns: ScriptTurn[];
  agree: string;
  question: string;
}

export class ScriptError extends Error {}

const clean = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Pull the first JSON object out of a model reply, tolerating code fences and chatter. */
export function extractJson(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) throw new ScriptError("The writer returned no script.");
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    throw new ScriptError("The writer returned a script that could not be read.");
  }
}

/** Validate a model reply into a script we are willing to render. */
export function parseScript(input: unknown, format: FormatId): DebateScript {
  const data = (typeof input === "string" ? extractJson(input) : input) as Record<string, unknown>;
  if (!data || typeof data !== "object" || !Array.isArray(data.turns)) {
    throw new ScriptError("The script has no turns.");
  }
  const turns: ScriptTurn[] = [];
  for (const item of data.turns as Record<string, unknown>[]) {
    const text = clean(item?.text, 600);
    if (!text) continue;
    const speaker: Side = item.speaker === "contrarian" ? "contrarian" : "you";
    const previous = turns[turns.length - 1];
    if (previous && previous.speaker === speaker) {
      // Two lines in a row from one side is one turn, not two clips to pay for.
      previous.text = `${previous.text} ${text}`;
      continue;
    }
    turns.push({
      speaker,
      kind: "rebuttal",
      text,
      basis: item.basis === "source" ? "source" : "opinion",
    });
  }
  if (turns.length < 4) throw new ScriptError("The script is too short to be a debate.");
  const trimmed = turns.slice(0, FORMATS[format].turns);
  if (trimmed[0].speaker !== "you") throw new ScriptError("Your side has to open the debate.");
  return {
    title: clean(data.title, 90) || "Untitled debate",
    hook: clean(data.hook, 140) || trimmed[0].text.slice(0, 140),
    youLabel: clean(data.youLabel, 48) || "Your take",
    contrarianLabel: clean(data.contrarianLabel, 48) || "The other take",
    turns: assignKinds(trimmed),
    agree: clean(data.agree, 220),
    question: clean(data.question, 180),
  };
}

export function assignKinds(turns: ScriptTurn[]): ScriptTurn[] {
  return turns.map((t, i) => ({
    ...t,
    kind:
      i === 0 ? "hook" : i === turns.length - 1 ? "close" : t.speaker === "you" ? "case" : "rebuttal",
  }));
}

/**
 * Longest run of consecutive words copied from the source. Scripts argue about a page,
 * they never read it out, so anything past the limit gets sent back for a rewrite.
 */
export const MAX_COPIED_WORDS = 14;
export function longestCopiedRun(text: string, source: string): number {
  const norm = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const words = norm(text);
  const hay = ` ${norm(source).join(" ")} `;
  let best = 0;
  for (let i = 0; i < words.length; i++) {
    let n = best + 1;
    while (i + n <= words.length && hay.includes(` ${words.slice(i, i + n).join(" ")} `)) {
      best = n;
      n++;
    }
  }
  return best;
}

/** Figures in the script that the source never mentions. */
export function unsupportedNumbers(text: string, support: string): string[] {
  const nums = (s: string) => s.match(/\d+(?:[.,]\d+)*/g)?.map((n) => n.replace(/,/g, "")) ?? [];
  const known = new Set(nums(support));
  return [...new Set(nums(text).filter((n) => !known.has(n)))];
}

export function scriptWarnings(turns: { text: string }[], format: FormatId): string[] {
  const max = FORMATS[format].maxWordsPerTurn;
  return turns.flatMap((t, i) =>
    countWords(t.text) > max * 1.5 ? [`Turn ${i + 1} runs long for this format.`] : [],
  );
}
