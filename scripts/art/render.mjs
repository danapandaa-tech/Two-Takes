// Draws the presenter stills, the demo loops and the example debate's clips.
// usage: node render.mjs TIMING_DIR WORK_DIR [sheet | presenter id]   (needs playwright and ffmpeg; see speak.py for TIMING_DIR)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { puppet, IDS } from "./puppets.mjs";
const [timing, out, only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FPS = 30;
const wave = (t, period, phase = 0) => Math.sin(((t / period) * 2 + phase) * Math.PI);
const smooth = (a, k) => { let v = 0; return a.map((x) => (v += (x - v) * (x > v ? 0.75 : k))); };

/** Every channel is periodic over `loop` seconds when given, so loops join cleanly. */
function pose(t, talk, loop) {
  const p = (n) => (loop ? loop / n : 5 / n);
  const blinks = loop ? [1.1, 3.4] : Array.from({ length: 12 }, (_, i) => 1.3 + i * 3.1 + (i % 3) * 0.6);
  const blink = Math.max(0, ...blinks.map((b) => 1 - Math.abs(t - b) / 0.09));
  const k = talk ? 1 : 0.35;
  return {
    blink: Math.min(1, blink), breathe: wave(t, p(1)), smile: talk ? 0.35 : 0.5,
    tilt: k * (2.2 * wave(t, p(1), 0.3) + 1.4 * wave(t, p(3))), dx: k * 7 * wave(t, p(2), 0.6), dy: k * 4 * wave(t, p(3), 0.2),
    look: 0.25 * wave(t, p(1), 0.8), brow: k * (0.25 + 0.4 * wave(t, p(2), 0.1)),
  };
}
const clips = [];
for (const id of IDS) {
  clips.push({ name: `${id}-idle`, id, frames: 150, at: (f) => pose(f / FPS, false, 5) });
  clips.push({ name: `${id}-talk`, id, frames: 150, at: (f) => {
    const t = f / FPS, env = Math.max(0, wave(t, 5 / 16) * 0.55 + wave(t, 5 / 23, 0.4) * 0.45) * (t > 2.2 && t < 2.55 ? 0 : 1);
    return { ...pose(t, true, 5), open: env, wide: 0.6 * wave(t, 5 / 9) };
  } });
}
JSON.parse(readFileSync(`${timing}/timing.json`)).forEach((turn, i) => {
  const open = smooth(turn.open, 0.5), wide = smooth(turn.wide, 0.35), loud = smooth(turn.open, 0.06);
  clips.push({ name: `turn-${i + 1}`, id: i % 2 ? "rafferty" : "juno", frames: open.length, audio: `${timing}/turn-${i + 1}.wav`, at: (f) => {
    const p = pose(f / FPS, true);
    return { ...p, open: open[f] * 0.9, wide: wide[f] * 0.7, brow: p.brow + loud[f] * 0.5, dy: p.dy - loud[f] * 5 };
  } });
});

const browser = await chromium.launch();
async function work(mine) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent("<style>body{margin:0}svg{display:block;width:1280px;height:720px}</style><main></main>");
  const shot = async (svg) => {
    await page.evaluate((s) => { document.querySelector("main").innerHTML = s; }, svg);
    return page.screenshot({ type: "jpeg", quality: 92 });
  };
  for (const c of mine) {
    if (c.still) { writeFileSync(`${out}/${c.id}.jpg`, await shot(puppet(c.id, { smile: 0.5 }))); continue; }
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", `${FPS}`, "-c:v", "mjpeg", "-i", "-",
      ...(c.audio ? ["-i", c.audio, "-c:a", "aac", "-b:a", "128k", "-ar", "48000"] : ["-an"]),
      "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", `${out}/${c.name}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
    for (let f = 0; f < c.frames; f++) if (!ff.stdin.write(await shot(puppet(c.id, c.at(f))))) await once(ff.stdin, "drain");
    ff.stdin.end(); await once(ff, "close"); console.log(c.name);
  }
  await page.close();
}
if (only === "sheet") {
  // One contact sheet to look at before spending minutes on frames.
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const cells = clips.flatMap((c) => [0.2, 0.45, 0.7].map((k) => puppet(c.id, c.at(Math.floor(c.frames * k)))));
  await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(9,1fr);gap:2px}img{width:100%;display:block}</style>${cells.map((s) => `<img src="data:image/svg+xml,${encodeURIComponent(s)}">`).join("")}`);
  await page.waitForTimeout(800); await page.screenshot({ path: `${out}/sheet.png` });
} else {
  const jobs = [...IDS.map((id) => ({ still: true, id })), ...clips].filter((j) => !only || j.id === only);
  const lanes = Array.from({ length: 4 }, () => []);
  jobs.sort((a, b) => (b.frames ?? 1) - (a.frames ?? 1)).forEach((j) => lanes.reduce((a, b) => (a.reduce((s, x) => s + (x.frames ?? 1), 0) <= b.reduce((s, x) => s + (x.frames ?? 1), 0) ? a : b)).push(j));
  await Promise.all(lanes.map(work));
}
await browser.close();
