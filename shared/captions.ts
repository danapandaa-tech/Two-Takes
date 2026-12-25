export interface Word {
  text: string;
  start: number; // ms
  end: number; // ms
}
export interface Cue {
  start: number; // ms
  end: number; // ms
  text: string;
}

export const MAX_CUE_CHARS = 42;
export const MAX_CUE_WORDS = 8;
const MAX_CUE_MS = 3500;
const MAX_SILENCE_MS = 700;

/** Group timed words into short, readable caption cues. */
export function buildCues(words: Word[]): Cue[] {
  const cues: Cue[] = [];
  let group: Word[] = [];
  const flush = () => {
    if (group.length === 0) return;
    cues.push({
      start: group[0].start,
      end: Math.max(group[group.length - 1].end, group[0].start + 1),
      text: group.map((w) => w.text).join(" "),
    });
    group = [];
  };
  for (const word of words) {
    if (!word.text.trim()) continue;
    const last = group[group.length - 1];
    if (last) {
      const text = [...group, word].map((w) => w.text).join(" ");
      const breaks =
        text.length > MAX_CUE_CHARS ||
        group.length >= MAX_CUE_WORDS ||
        word.end - group[0].start > MAX_CUE_MS ||
        word.start - last.end > MAX_SILENCE_MS ||
        /[.!?]["'”’)]?$/.test(last.text) ||
        (group.length >= 4 && /[,;:]$/.test(last.text));
      if (breaks) flush();
    }
    group.push(word);
  }
  flush();
  // A lone last word flashing up on its own is hard to read: tuck it into the cue before.
  for (let i = cues.length - 1; i > 0; i--) {
    const [before, here] = [cues[i - 1], cues[i]];
    const lone = !here.text.includes(" ") && !/[.!?]["'”’)]?$/.test(before.text);
    if (lone && here.start - before.end <= MAX_SILENCE_MS && before.text.length + here.text.length < MAX_CUE_CHARS + 14) {
      cues.splice(i - 1, 2, { start: before.start, end: here.end, text: `${before.text} ${here.text}` });
    }
  }
  // Never let one cue sit on top of the next.
  for (let i = 0; i < cues.length - 1; i++) {
    if (cues[i].end > cues[i + 1].start) cues[i].end = cues[i + 1].start;
  }
  return cues;
}

/** Spread a line over a known duration when we have no word timestamps. */
export function estimateWords(text: string, durationMs: number): Word[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || durationMs <= 0) return [];
  const weight = (t: string) => t.length + 2 + (/[.!?]$/.test(t) ? 4 : /[,;:]$/.test(t) ? 2 : 0);
  const total = tokens.reduce((s, t) => s + weight(t), 0);
  let at = 0;
  return tokens.map((t) => {
    const start = at;
    at += (weight(t) / total) * durationMs;
    return { text: t, start: Math.round(start), end: Math.round(at) };
  });
}

/** Shift each turn's cues onto one timeline. */
export function joinCues(turns: { cues: Cue[]; durationMs: number }[], gapMs = 0): Cue[] {
  let offset = 0;
  return turns.flatMap((t) => {
    const shifted = t.cues.map((c) => ({ ...c, start: c.start + offset, end: c.end + offset }));
    offset += t.durationMs + gapMs;
    return shifted;
  });
}

export function cueAt(cues: Cue[], ms: number): Cue | null {
  return cues.find((c) => ms >= c.start && ms < c.end) ?? null;
}

function stamp(ms: number, sep: "," | "."): string {
  const t = Math.max(0, Math.round(ms));
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(t / 3600000))}:${p(Math.floor(t / 60000) % 60)}:${p(Math.floor(t / 1000) % 60)}${sep}${p(t % 1000, 3)}`;
}
export function toSrt(cues: Cue[]): string {
  return cues
    .map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}\n`)
    .join("\n");
}
export function toVtt(cues: Cue[]): string {
  const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `WEBVTT\n\n${cues
    .map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${safe(c.text)}\n`)
    .join("\n")}`;
}
