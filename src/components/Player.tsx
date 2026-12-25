import { useCallback, useEffect, useRef, useState } from "react";
import { cueAt } from "../../shared/captions";
import { FORMATS, formatClock, type Side } from "../../shared/formats";
import { useReducedMotion } from "../lib/browser";
import { SIDES, clipFor, labelFor, loop, portrait, turnMs, type Show } from "../lib/show";
import { VsCard } from "./VsCard";

type Phase = "poster" | "intro" | "turns" | "outro";
const INTRO_MS = 2400;

/** Demo clips have no sound of their own, so the browser's built-in voices read the lines. */
function speakLine(text: string, side: Side, onWord: (at: number) => void, onEnd: () => void): boolean {
  const synth = window.speechSynthesis;
  const voices = synth?.getVoices().filter((v) => v.lang.startsWith("en")) ?? [];
  if (voices.length === 0) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = side === "you" ? voices[0] : (voices.find((v) => v.name !== voices[0].name && v.lang === "en-GB") ?? voices.at(-1)!);
  u.pitch = side === "you" ? 1.15 : 0.8;
  u.rate = 1.05;
  u.onboundary = (e) => onWord(e.charIndex / Math.max(1, text.length));
  u.onend = onEnd;
  synth.speak(u);
  return true;
}

export function Player({ show, onFinish }: { show: Show; onFinish?: () => void }) {
  const [phase, setPhase] = useState<Phase>("poster");
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ms, setMs] = useState(0);
  const [muted, setMuted] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [broken, setBroken] = useState(false);
  const reduced = useReducedMotion();
  const videos = useRef<Record<Side, HTMLVideoElement | null>>({ you: null, contrarian: null });
  const stage = useRef<HTMLDivElement>(null);

  const turn = show.turns[index];
  const vertical = show.format === "short";
  const spec = FORMATS[show.format ?? "debate"];

  const goTo = useCallback((i: number) => {
    setBroken(false);
    setMs(0);
    if (i >= show.turns.length) {
      setPhase("outro");
      setPlaying(false);
      onFinish?.();
      return;
    }
    setPhase("turns");
    setIndex(Math.max(0, i));
  }, [show.turns.length, onFinish]);

  const toggle = useCallback(() => {
    if (phase === "poster" || phase === "outro") {
      // Safari only lets a video make sound later if it was touched during a tap.
      for (const side of SIDES) videos.current[side]?.load();
      setIndex(0);
      setMs(0);
      setBroken(false);
      setPhase(reduced ? "turns" : "intro");
      setPlaying(true);
    } else setPlaying((p) => !p);
  }, [phase, reduced]);

  useEffect(() => {
    if (phase !== "intro" || !playing) return;
    const t = setTimeout(() => goTo(0), INTRO_MS);
    return () => clearTimeout(t);
  }, [phase, playing, goTo]);

  // Real clips: the video itself is the clock.
  const clip = turn?.clipUrl;
  useEffect(() => {
    const video = turn && videos.current[turn.speaker];
    if (phase !== "turns" || !clip || !video) return;
    video.currentTime = 0;
  }, [phase, index, clip, turn]);
  useEffect(() => {
    const video = turn && videos.current[turn.speaker];
    if (phase !== "turns" || !clip || !video) return;
    if (!playing) return video.pause();
    let live = true;
    video.play().catch((e: unknown) => {
      if (live && (e as Error).name === "NotAllowedError") setPlaying(false);
    });
    let frame = 0;
    const tick = () => {
      setMs(video.currentTime * 1000);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      video.pause();
    };
  }, [phase, index, playing, clip, turn]);

  // Demo clips: a plain clock, nudged along by the browser voice when there is one.
  const from = useRef(0);
  useEffect(() => { from.current = 0; }, [index, phase]);
  useEffect(() => {
    if (phase !== "turns" || !playing || !turn || turn.clipUrl) return;
    const length = turnMs(turn);
    const start = performance.now() - from.current;
    let voiced = false, spoken = false, word = 0;
    if (!muted) {
      voiced = speakLine(turn.text, turn.speaker, (at) => { word = at * length; }, () => { spoken = true; });
    }
    let frame = 0;
    const tick = () => {
      const elapsed = performance.now() - start;
      from.current = elapsed;
      setMs(voiced && word > 0 ? Math.min(word + 60, length - 1) : Math.min(elapsed, length));
      if (voiced ? spoken || elapsed > length * 2 + 4000 : elapsed >= length + 250) return goTo(index + 1);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(frame);
      if (voiced) window.speechSynthesis.cancel();
    };
  }, [phase, index, playing, muted, turn, goTo]);

  const onKey = (e: React.KeyboardEvent) => {
    const act = {
      " ": toggle, k: toggle, ArrowRight: () => goTo(index + 1), ArrowLeft: () => goTo(index - 1),
      m: () => setMuted((x) => !x), c: () => setCaptions((x) => !x),
    }[e.key];
    if (!act || (e.key === " " && e.target !== e.currentTarget)) return;
    e.preventDefault();
    act();
  };

  const total = show.turns.reduce((s, t) => s + turnMs(t), 0);
  const before = show.turns.slice(0, index).reduce((s, t) => s + turnMs(t), 0);
  const now = phase === "outro" ? total : phase === "turns" ? before + ms : 0;
  const cue = phase === "turns" && turn ? cueAt(turn.cues, ms) : null;

  return (
    <section
      ref={stage} className={`player ${vertical ? "player-vertical" : ""}`} aria-label={`Debate player: ${show.title}`}
      tabIndex={0} onKeyDown={onKey}
    >
      <div className={`stage ${vertical ? "stage-vertical" : ""}`} data-phase={phase}>
        {SIDES.map((side) => {
          const active = phase === "turns" && turn?.speaker === side;
          const face = show[side];
          const src = clipFor(show, side, index);
          const calm = loop(face, !src && active && playing ? "talk" : "idle");
          return (
            <div key={side} className={`seat seat-${side}`} data-active={active} data-quiet={phase === "turns" && !active}>
              <img src={portrait(face)} alt="" />
              {src && (
                <video
                  ref={(el) => { videos.current[side] = el; }} src={src} playsInline preload="auto" muted={muted}
                  aria-label={`${face?.name} speaking`}
                  onEnded={() => active && goTo(index + 1)} onError={() => active && setBroken(true)}
                />
              )}
              {calm && !(src && active) && <LoopVideo src={calm} still={reduced} />}
              <div className="seat-name"><strong>{face?.name}</strong><span>{labelFor(show, side)}</span></div>
            </div>
          );
        })}
        {captions && cue && <p className={`caption caption-${turn.speaker}`}><span>{cue.text}</span></p>}
        {phase === "turns" && index === 0 && show.hook && <p className="hook">{show.hook}</p>}
        {(phase === "poster" || phase === "intro") && <VsCard show={show} moving={phase === "intro"} />}
        {phase === "outro" && (
          <div className="outro">
            <p className="outro-tag">Where they agree</p>
            <p className="outro-agree">{show.agree}</p>
            <p className="outro-question">{show.question}</p>
          </div>
        )}
        {broken && (
          <div className="stage-note" role="alert">
            <p>This clip didn't load.</p>
            <button className="btn btn-small" onClick={() => goTo(index + 1)}>Skip to the next turn</button>
          </div>
        )}
        {(phase === "poster" || phase === "outro") && (
          <button className="big-play" onClick={toggle}>
            <PlayIcon />{phase === "poster" ? "Play the debate" : "Watch again"}
          </button>
        )}
        <div className="stage-foot">
          <span>Source: {show.source?.siteName}</span>
          <span className="ai-tag">AI-generated</span>
        </div>
      </div>

      <div className="controls">
        <button className="icon-btn" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>{playing ? <PauseIcon /> : <PlayIcon />}</button>
        <div className="track">
          {show.turns.map((t) => {
            const done = phase === "outro" || t.index < index ? 1 : phase === "turns" && t.index === index ? Math.min(1, ms / turnMs(t)) : 0;
            return (
              <button
                key={t.index} className={`track-turn track-${t.speaker}`} style={{ flexGrow: turnMs(t) }}
                aria-label={`Turn ${t.index + 1}, ${show[t.speaker]?.name}`} aria-current={phase === "turns" && t.index === index}
                onClick={() => { goTo(t.index); setPlaying(true); }}
              ><i style={{ transform: `scaleX(${done})` }} /></button>
            );
          })}
        </div>
        <span className="clock">{formatClock(now / 1000)} / {formatClock(total / 1000)}</span>
        <button className="chip-btn" aria-pressed={captions} onClick={() => setCaptions(!captions)} title="Captions (C)">CC</button>
        <button className="chip-btn" aria-pressed={!muted} onClick={() => setMuted(!muted)} title="Sound (M)">{muted ? "Sound off" : "Sound on"}</button>
      </div>
      <p className="sr-only" aria-live="polite">{phase === "turns" && turn ? `${show[turn.speaker]?.name} is speaking. Turn ${index + 1} of ${show.turns.length}, ${spec.label}.` : ""}</p>
    </section>
  );
}

function LoopVideo({ src, still }: { src: string; still: boolean }) {
  // Reduced motion keeps the portrait underneath instead.
  return still ? null : <video className="loop" key={src} src={src} autoPlay loop muted playsInline aria-hidden="true" />;
}
const PlayIcon = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 3.5v17l15-8.5z" fill="currentColor" /></svg>;
const PauseIcon = () => <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 4h5v16H5zM14 4h5v16h-5z" fill="currentColor" /></svg>;
