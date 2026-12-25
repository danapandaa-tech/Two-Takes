import { useEffect, useRef, useState } from "react";
import { joinCues, toSrt, toVtt } from "../../shared/captions";
import { saveFile, slug } from "../lib/browser";
import { turnMs, type Show } from "../lib/show";

export function Downloads({ show }: { show: Show }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  const name = slug(show.title);
  const clips = show.turns.filter((t) => t.clipUrl);
  // The finished film opens with a two-second VS card, so its captions start after that.
  const cues = joinCues([{ cues: [], durationMs: 2000 }, ...show.turns.map((t) => ({ cues: t.cues, durationMs: turnMs(t) }))]);

  const build = async () => {
    setError(""); setDone(false); setProgress(0);
    stop.current = new AbortController();
    try {
      const { stitch } = await import("../lib/stitch");
      saveFile(await stitch(show, setProgress, stop.current.signal), `${name}.mp4`);
      setDone(true);
    } catch (e) {
      if (!stop.current.signal.aborted) {
        console.error(e);
        setError(e instanceof Error ? e.message : "The video couldn't be built.");
      }
    }
    setProgress(null);
  };
  return (
    <section className="downloads" aria-labelledby="dl-title">
      <h2 id="dl-title">Take it with you</h2>
      {progress === null ? (
        <button className="btn" onClick={build}>Download the full video</button>
      ) : (
        <div className="building">
          <progress value={progress} aria-label="Building the video" />
          <span>{Math.round(progress * 100)}% built. Keep this tab open.</span>
          <button className="link" onClick={() => stop.current?.abort()}>Cancel</button>
        </div>
      )}
      {done && <p role="status">Saved. It has the VS card, captions, source credit and AI label built in.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {clips.length === 0 && <p className="hint">Demo clips are silent, so this download is a silent preview.</p>}
      <p className="file-links">
        <button className="link" onClick={() => saveFile(new Blob([toSrt(cues)], { type: "text/plain" }), `${name}.srt`)}>Captions (.srt)</button>
        <button className="link" onClick={() => saveFile(new Blob([toVtt(cues)], { type: "text/vtt" }), `${name}.vtt`)}>Captions (.vtt)</button>
        {clips.map((t) => <a key={t.index} href={t.clipUrl!} download={`${name}-turn-${t.index + 1}.mp4`} target="_blank" rel="noreferrer">Clip {t.index + 1}</a>)}
      </p>
    </section>
  );
}
