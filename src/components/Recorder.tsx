import { useEffect, useRef, useState } from "react";
import { formatClock } from "../../shared/formats";

const MIN = 15, MAX = 90;
type State = "idle" | "asking" | "recording" | "sending";

/** 15 to 90 seconds from the microphone, with a level meter so people can see it hears them. */
export function Recorder({ onDone }: { onDone: (audio: Blob) => Promise<void> }) {
  const [state, setState] = useState<State>("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const cleanup = useRef<() => void>(() => {});
  const keep = useRef(true);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; keep.current = false; cleanup.current(); };
  }, []);

  const start = async () => {
    setError("");
    if (!navigator.mediaDevices || !("MediaRecorder" in window)) return setError("This browser can't record. Type your take instead.");
    setState("asking");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState("idle");
      return setError("We can't reach your microphone. Allow it in your browser, or type your take instead.");
    }
    if (!alive.current) return stream.getTracks().forEach((t) => t.stop());
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const parts: Blob[] = [];
    const audio = new AudioContext();
    const meter = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(meter);
    const data = new Uint8Array(meter.fftSize);
    const began = performance.now();
    const timer = setInterval(() => {
      const s = (performance.now() - began) / 1000;
      meter.getByteTimeDomainData(data);
      setLevel(Math.min(1, data.reduce((m, x) => Math.max(m, Math.abs(x - 128)), 0) / 70));
      setSeconds(s);
      if (s >= MAX && rec.state === "recording") rec.stop();
    }, 80);
    cleanup.current = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      if (audio.state !== "closed") void audio.close();
      if (rec.state !== "inactive") rec.stop();
    };
    keep.current = true;
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onstop = async () => {
      cleanup.current();
      if (!alive.current) return;
      if (!keep.current) return setState("idle");
      setState("sending");
      try {
        await onDone(new Blob(parts, { type: rec.mimeType }));
      } catch {
        setError("The recording didn't upload. Check your connection and try again.");
        setState("idle");
      }
    };
    recorder.current = rec;
    rec.start(1000);
    setSeconds(0);
    setState("recording");
  };
  const stop = (use: boolean) => { keep.current = use; recorder.current?.stop(); };

  return (
    <div className="recorder" data-state={state}>
      {state === "recording" ? (
        <>
          <div className="rec-live">
            <span className="rec-dot" aria-hidden="true" />
            <span className="rec-time">{formatClock(seconds)}</span>
            <span className="rec-meter" aria-hidden="true"><i style={{ transform: `scaleX(${level})` }} /></span>
          </div>
          <div className="row">
            <button className="btn" disabled={seconds < MIN} onClick={() => stop(true)}>
              {seconds < MIN ? `Keep going, ${Math.ceil(MIN - seconds)}s more` : "Stop and use this"}
            </button>
            <button className="link" onClick={() => stop(false)}>Scrap it</button>
          </div>
          <p className="sr-only" aria-live="polite">{seconds > MAX - 10 ? "Ten seconds left" : "Recording"}</p>
        </>
      ) : (
        <button className="rec-start" onClick={start} disabled={state !== "idle"}>
          <span className="rec-dot" aria-hidden="true" />
          {state === "idle" ? "Record your take" : state === "asking" ? "Waiting for your microphone…" : "Uploading…"}
        </button>
      )}
      {state === "idle" && <p className="hint">15 to 90 seconds. Say it like you'd say it to a friend.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
