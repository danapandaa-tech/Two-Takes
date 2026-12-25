// Turns the voice timings from speak.py into shared/example.json.
// usage: npx esbuild scripts/art/example.ts --bundle --platform=node | node - TIMING_DIR
import { readFileSync, writeFileSync } from "node:fs";
import { buildCues, estimateWords } from "../../shared/captions";
const timing: { ms: number; spans: { text: string; start: number; end: number }[] }[] = JSON.parse(
  readFileSync(`${process.argv[2]}/timing.json`, "utf8"),
);
const out = timing.map((t) => ({
  durationMs: t.ms,
  cues: buildCues(
    t.spans.flatMap((s) => estimateWords(s.text, s.end - s.start).map((w) => ({ ...w, start: w.start + s.start, end: w.end + s.start }))),
  ),
}));
writeFileSync("shared/example.json", `${JSON.stringify(out, null, 1)}\n`);
