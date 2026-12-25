import {
  ALL_FORMATS, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output,
  QUALITY_HIGH, canEncodeAudio, getFirstEncodableVideoCodec, type InputVideoTrack,
} from "mediabunny";
import { cueAt } from "../../shared/captions";
import type { Side } from "../../shared/formats";
import { drawOutro, drawTurn, drawVs } from "./compose";
import { SIDES, clipFor, loop, portrait, turnMs, type Show } from "./show";

const FPS = 30, RATE = 48_000, INTRO = 2, OUTRO = 3.5;

/** Every file once, however many turns share it. */
function loader(signal: AbortSignal) {
  const seen = new Map<string, Promise<Blob>>();
  return (url: string) => {
    if (!seen.has(url)) {
      seen.set(url, fetch(url, { signal }).then((r) => {
        if (!r.ok) throw new Error(`A clip could not be downloaded (${r.status}).`);
        return r.blob();
      }));
    }
    return seen.get(url)!;
  };
}
async function videoTrack(blob: Blob): Promise<InputVideoTrack | null> {
  return await new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) }).getPrimaryVideoTrack();
}
async function lineAudio(blob: Blob): Promise<AudioBuffer | null> {
  try {
    return await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await blob.arrayBuffer());
  } catch {
    return null; // demo loops are silent
  }
}
/** A block of exactly `seconds`, with the line laid on top of silence. */
function padded(seconds: number, line: AudioBuffer | null): AudioBuffer {
  const out = new AudioBuffer({ length: Math.round(seconds * RATE), numberOfChannels: 2, sampleRate: RATE });
  if (line) for (const ch of [0, 1]) out.copyToChannel(line.getChannelData(Math.min(ch, line.numberOfChannels - 1)).slice(0, out.length), ch);
  return out;
}

/**
 * Build one finished MP4 in the browser: VS card, every turn split-screen with captions,
 * the source credit and the AI label, then the closing card.
 */
export async function stitch(show: Show, onProgress: (share: number) => void, signal: AbortSignal): Promise<Blob> {
  const [w, h] = show.format === "short" ? [720, 1280] : [1280, 720];
  if (!("VideoEncoder" in window)) throw new Error("This browser can't build video files. Try Chrome or Edge, or download the clips one by one.");
  const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: w, height: h, quality: QUALITY_HIGH });
  if (!codec) throw new Error("This browser can't build video files. Try Chrome or Edge, or download the clips one by one.");
  if (!(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: RATE, quality: QUALITY_HIGH }))) {
    (await import("@mediabunny/aac-encoder")).registerAacEncoder();
  }
  await Promise.all([document.fonts.load("400 40px Anton"), document.fonts.load('700 40px "Bricolage Grotesque Variable"')]);

  const load = loader(signal);
  const canvas = new OffscreenCanvas(w, h);
  const c = canvas.getContext("2d", { alpha: false })!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const picture = new CanvasSource(canvas, { codec, quality: QUALITY_HIGH, keyFrameInterval: 2 });
  const sound = new AudioBufferSource({ codec: "aac", quality: QUALITY_HIGH });
  output.addVideoTrack(picture, { frameRate: FPS });
  output.addAudioTrack(sound);
  await output.start();

  const stills = Object.fromEntries(
    await Promise.all(SIDES.map(async (s) => [s, await createImageBitmap(await load(portrait(show[s])))] as const)),
  ) as Record<Side, ImageBitmap>;
  const frameCounts = show.turns.map((t) => Math.max(1, Math.round((turnMs(t) / 1000) * FPS)));
  const totalFrames = (INTRO + OUTRO) * FPS + frameCounts.reduce((a, b) => a + b, 0);
  let frame = 0;
  const push = async () => {
    signal.throwIfAborted();
    await picture.add(frame / FPS, 1 / FPS);
    frame += 1;
    if (frame % 10 === 0) onProgress(frame / totalFrames);
  };

  try {
    await sound.add(padded(INTRO, null));
    for (let i = 0; i < INTRO * FPS; i++) { drawVs(c, w, h, show, stills, i / FPS); await push(); }

    for (const [n, turn] of show.turns.entries()) {
      const count = frameCounts[n];
      const urls = Object.fromEntries(SIDES.map((side) => {
        const active = side === turn.speaker;
        return [side, active ? (turn.clipUrl ?? loop(show[side], "talk")) : (loop(show[side], "idle") ?? clipFor(show, side, n))];
      })) as Record<Side, string | null>;
      const own = urls[turn.speaker];
      await sound.add(padded(count / FPS, turn.clipUrl && own ? await lineAudio(await load(own)) : null));

      const frames = {} as Record<Side, AsyncGenerator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null> | null>;
      for (const side of SIDES) {
        const url = urls[side];
        const track = url ? await videoTrack(await load(url)) : null;
        if (!track) { frames[side] = null; continue; }
        const length = await track.computeDuration();
        // Loops go round, real lines play once, and a waiting speaker holds their first frame.
        const loops = url!.startsWith("/presenters/"), waiting = side !== turn.speaker;
        const at = Array.from({ length: count }, (_, i) =>
          loops ? (i / FPS) % Math.max(0.1, length - 0.001) : waiting ? 0 : Math.min(i / FPS, Math.max(0, length - 0.001)));
        frames[side] = new CanvasSink(track, { poolSize: 3 }).canvasesAtTimestamps(at);
      }
      const last: Record<Side, (CanvasImageSource & { width: number; height: number })> = { ...stills };
      for (let i = 0; i < count; i++) {
        for (const side of SIDES) {
          const next = await frames[side]?.next();
          if (next && !next.done && next.value) last[side] = next.value.canvas;
        }
        const ms = (i / FPS) * 1000;
        drawTurn(c, w, h, show, turn.speaker, last, cueAt(turn.cues, ms)?.text ?? null, n === 0 ? show.hook : null);
        await push();
      }
      for (const side of SIDES) await frames[side]?.return(undefined);
    }

    await sound.add(padded(OUTRO, null));
    drawOutro(c, w, h, show);
    for (let i = 0; i < OUTRO * FPS; i++) await push();
    await output.finalize();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
  onProgress(1);
  return new Blob([output.target.buffer!], { type: "video/mp4" });
}
