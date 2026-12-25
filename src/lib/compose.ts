import type { Side } from "../../shared/formats";
import { labelFor, type Show } from "./show";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Picture = CanvasImageSource & { width: number; height: number };
export const COLOURS = { you: "#2B4BFF", contrarian: "#FF4B2B", ink: "#14110F", paper: "#F7F6F1", sun: "#FFE14A" };
const DISPLAY = "Anton", BODY = '"Bricolage Grotesque Variable"';

const box = (w: number, h: number, side: Side) => {
  const second = side === "contrarian";
  return w > h ? { x: second ? w / 2 : 0, y: 0, w: w / 2, h } : { x: 0, y: second ? h / 2 : 0, w, h: h / 2 };
};
function cover(c: Ctx, img: Picture, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const [sw, sh] = [w / s, h / s];
  c.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}
function lines(c: Ctx, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > max) { out.push(line); line = word; } else line = next;
  }
  return line ? [...out, line] : out;
}
function block(c: Ctx, text: string, x: number, y: number, max: number, size: number, font: string, weight = 400, leading = 1.12) {
  c.font = `${weight} ${size}px ${font}`;
  const rows = lines(c, text, max);
  rows.forEach((r, i) => c.fillText(r, x, y + i * size * leading));
  return y + rows.length * size * leading;
}

function nameTag(c: Ctx, show: Show, side: Side, w: number, h: number) {
  const b = box(w, h, side), landscape = w > h;
  const [x, y] = [b.x + 20, landscape ? 20 : b.y + 20];
  c.textAlign = "left"; c.textBaseline = "middle";
  c.font = `400 24px ${DISPLAY}`;
  const name = (show[side]?.name ?? "").toUpperCase(), n = c.measureText(name).width;
  c.font = `600 18px ${BODY}`;
  const label = labelFor(show, side), l = c.measureText(label).width;
  c.fillStyle = COLOURS[side]; c.fillRect(x, y, n + 24, 38);
  c.fillStyle = COLOURS.ink; c.fillRect(x + n + 24, y, l + 24, 38);
  c.fillStyle = side === "you" ? "#fff" : COLOURS.ink; c.font = `400 24px ${DISPLAY}`; c.fillText(name, x + 12, y + 20);
  c.fillStyle = "#fff"; c.font = `600 18px ${BODY}`; c.fillText(label, x + n + 36, y + 20);
}
function foot(c: Ctx, show: Show, w: number, h: number, onSun = false) {
  c.textBaseline = "middle"; c.font = `600 17px ${BODY}`;
  const tag = "AI-generated", tw = c.measureText(tag).width + 20;
  c.fillStyle = onSun ? COLOURS.ink : COLOURS.sun; c.fillRect(w - tw - 14, h - 42, tw, 28);
  c.fillStyle = onSun ? COLOURS.sun : COLOURS.ink; c.textAlign = "left"; c.fillText(tag, w - tw - 4, h - 27);
  let credit = `Source: ${show.source?.siteName ?? ""}${show.source ? `, ${show.source.title}` : ""}`;
  const room = w - tw - 60;
  if (c.measureText(credit).width > room) {
    while (credit.length > 12 && c.measureText(`${credit}…`).width > room) credit = credit.slice(0, -1);
    credit += "…";
  }
  c.fillStyle = "rgba(20,17,15,.82)"; c.fillRect(14, h - 42, c.measureText(credit).width + 20, 28);
  c.fillStyle = "#fff"; c.fillText(credit, 24, h - 27);
}

export function drawTurn(c: Ctx, w: number, h: number, show: Show, active: Side, faces: Record<Side, Picture>, caption: string | null, hook: string | null) {
  for (const side of ["you", "contrarian"] as const) {
    const b = box(w, h, side);
    cover(c, faces[side], b.x, b.y, b.w, b.h);
    if (side !== active) { c.fillStyle = "rgba(20,17,15,.46)"; c.fillRect(b.x, b.y, b.w, b.h); }
  }
  const b = box(w, h, active);
  c.strokeStyle = COLOURS[active]; c.lineWidth = 10; c.strokeRect(b.x + 5, b.y + 5, b.w - 10, b.h - 10);
  nameTag(c, show, "you", w, h); nameTag(c, show, "contrarian", w, h);
  const size = w > h ? 38 : 40;
  if (hook) {
    c.font = `400 ${size}px ${DISPLAY}`;
    const rows = lines(c, hook, w - 160), top = w > h ? 92 : 84;
    c.textAlign = "center"; c.textBaseline = "middle";
    rows.forEach((r, i) => {
      const tw = c.measureText(r).width;
      c.fillStyle = COLOURS.sun; c.fillRect(w / 2 - tw / 2 - 16, top + i * (size + 16), tw + 32, size + 18);
      c.fillStyle = COLOURS.ink; c.fillText(r, w / 2, top + i * (size + 16) + size / 2 + 10);
    });
  }
  if (caption) {
    c.font = `700 ${size}px ${BODY}`; c.textAlign = "center"; c.textBaseline = "middle";
    const rows = lines(c, caption, w - 140), step = size * 1.35;
    const top = w > h ? h - 66 - rows.length * step : h / 2 - rows.length * step - 18;
    rows.forEach((r, i) => {
      const tw = c.measureText(r).width;
      c.fillStyle = "rgba(20,17,15,.88)"; c.fillRect(w / 2 - tw / 2 - 18, top + i * step, tw + 36, step + 1);
      c.fillStyle = "#fff"; c.fillText(r, w / 2, top + i * step + step / 2);
    });
  }
  foot(c, show, w, h);
}

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
export function drawVs(c: Ctx, w: number, h: number, show: Show, faces: Record<Side, Picture>, t: number) {
  c.fillStyle = COLOURS.ink; c.fillRect(0, 0, w, h);
  const landscape = w > h, slide = 1 - ease(t / 0.45);
  for (const side of ["you", "contrarian"] as const) {
    const b = box(w, h, side), sign = side === "you" ? -1 : 1, lean = landscape ? w * 0.05 : h * 0.03;
    c.save();
    c.translate(landscape ? sign * slide * b.w : 0, landscape ? 0 : sign * slide * b.h);
    c.beginPath();
    if (landscape) {
      const m = w / 2;
      if (side === "you") { c.moveTo(0, 0); c.lineTo(m + lean, 0); c.lineTo(m - lean, h); c.lineTo(0, h); }
      else { c.moveTo(w, 0); c.lineTo(m + lean, 0); c.lineTo(m - lean, h); c.lineTo(w, h); }
    } else {
      const m = h / 2;
      if (side === "you") { c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, m - lean); c.lineTo(0, m + lean); }
      else { c.moveTo(0, h); c.lineTo(w, h); c.lineTo(w, m - lean); c.lineTo(0, m + lean); }
    }
    c.closePath(); c.clip();
    const grow = landscape ? lean : 0, tall = landscape ? 0 : lean;
    cover(c, faces[side], b.x - (side === "you" ? 0 : grow), b.y - (side === "you" ? 0 : tall), b.w + grow, b.h + tall);
    c.fillStyle = COLOURS[side]; c.globalAlpha = 0.9;
    const barY = landscape ? h - 160 : side === "you" ? 70 : h - 200;
    c.fillRect(b.x - grow, barY, b.w + grow * 2, 110); c.globalAlpha = 1;
    c.textAlign = side === "you" ? "left" : "right"; c.textBaseline = "middle"; c.fillStyle = side === "you" ? "#fff" : COLOURS.ink;
    const cx = side === "you" ? 34 : w - 34;
    c.font = `400 54px ${DISPLAY}`; c.fillText((show[side]?.name ?? "").toUpperCase(), cx, barY + 42);
    c.font = `600 22px ${BODY}`; c.fillText(labelFor(show, side), cx, barY + 86);
    c.restore();
  }
  const pop = ease((t - 0.35) / 0.25);
  if (pop > 0) {
    c.save(); c.translate(w / 2, landscape ? h * 0.42 : h / 2); c.rotate(-0.09); c.scale(2 - pop, 2 - pop); c.globalAlpha = pop;
    c.font = `400 170px ${DISPLAY}`; c.textAlign = "center"; c.textBaseline = "middle";
    c.lineJoin = "round"; c.lineWidth = 22; c.strokeStyle = COLOURS.ink; c.strokeText("VS", 0, 0); c.fillStyle = COLOURS.sun; c.fillText("VS", 0, 0);
    c.restore();
  }
  foot(c, show, w, h);
}

export function drawOutro(c: Ctx, w: number, h: number, show: Show) {
  c.fillStyle = COLOURS.sun; c.fillRect(0, 0, w, h);
  c.fillStyle = COLOURS.ink; c.textAlign = "left"; c.textBaseline = "top";
  const x = w * 0.08, max = w * 0.84, big = w > h ? 76 : 70;
  let y = block(c, "Where they agree", x, h * (w > h ? 0.18 : 0.28), max, 28, BODY, 700);
  y = block(c, show.agree, x, y + 14, max, big, DISPLAY, 400, 1.14);
  block(c, show.question, x, y + 34, max, 34, BODY, 600, 1.25);
  foot(c, show, w, h, true);
}
