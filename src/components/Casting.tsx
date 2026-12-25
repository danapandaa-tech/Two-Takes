import { useMutation, useQuery } from "convex/react";
import { useId, useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { CLIP_SERVICES, type Side } from "../../shared/formats";
import { PRESETS, VOICES } from "../../shared/presenters";
import { message } from "../lib/browser";
import { useSession } from "../lib/session";
import { portrait } from "../lib/show";

type Mode = "pick" | "photo" | "describe";

export function Casting({ debateId, side, current, busy }: { debateId: Id<"debates">; side: Side; current: string | null; busy: boolean }) {
  const { who } = useSession();
  const list = useQuery(api.presenters.list, who);
  const cast = useMutation(api.debates.cast);
  const remove = useMutation(api.presenters.remove);
  const live = useQuery(api.status.providers);
  const canDraw = !live?.clips || CLIP_SERVICES[live.clipService].drawsPresenters;
  const [mode, setMode] = useState<Mode>("pick");
  const [error, setError] = useState("");
  const choose = async (id: Id<"presenters">) => {
    setError("");
    try { await cast({ id: debateId, side, presenterId: id, ...who }); } catch (e) { setError(message(e)); }
  };
  const made = async (id: Id<"presenters">) => { setMode("pick"); await choose(id); };
  return (
    <section className={`casting casting-${side}`} aria-label={side === "you" ? "Who plays you" : "Who argues back"}>
      <h3>{side === "you" ? "Who plays you?" : "Who argues back?"}</h3>
      <div className="cast-grid">
        {list?.map((p) => (
          <div key={p._id} className="cast-cell">
            <button className="cast" aria-pressed={p._id === current} disabled={busy || p.status !== "ready"} onClick={() => choose(p._id)}>
              {p.status === "creating" ? <span className="cast-wait">Drawing…</span> : <img src={portrait(p)} alt="" />}
              <strong>{p.name}</strong>
              <span>{p.status === "failed" ? "Didn't work" : p.standIn ? "Demo stand-in" : p.kind === "preset" ? PRESETS.find((x) => x.id === p.presetId)?.tagline : p.kind === "upload" ? "Your photo" : "Made for you"}</span>
            </button>
            {p.error && <p className="error">{p.error}</p>}
            {p.kind !== "preset" && p._id !== current && (
              <button className="link cast-remove" onClick={() => remove({ id: p._id, ...who }).catch((e) => setError(message(e)))}>Remove {p.name}</button>
            )}
          </div>
        ))}
        {!list && <p role="status">Calling the presenters…</p>}
      </div>
      <div className="row">
        <button className="btn btn-line btn-small" aria-expanded={mode === "photo"} onClick={() => setMode(mode === "photo" ? "pick" : "photo")}>Use a photo</button>
        {canDraw && <button className="btn btn-line btn-small" aria-expanded={mode === "describe"} onClick={() => setMode(mode === "describe" ? "pick" : "describe")}>Describe someone new</button>}
      </div>
      {mode === "photo" && <PhotoForm onMade={made} />}
      {canDraw && mode === "describe" && <DescribeForm onMade={made} side={side} />}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function VoicePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const cast = useQuery(api.status.providers)?.clipService === "veed" ? "assemblyai" : "hedra";
  return (
    <label className="field">Voice
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {VOICES.map((v) => <option key={v.id} value={v.id}>{v[cast].name}: {v[cast].note}</option>)}
      </select>
    </label>
  );
}

/** Centre-crop to the 16:9 frame the presenters use, and strip the photo's location data on the way. */
async function framePhoto(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement("canvas"), { width: 1280, height: 720 });
  const c = canvas.getContext("2d")!;
  const fill = Math.max(1280 / image.width, 720 / image.height), fit = Math.min(1280 / image.width, 720 / image.height);
  const draw = (s: number, focus: number) =>
    c.drawImage(image, (1280 - image.width * s) / 2, (720 - image.height * s) * focus, image.width * s, image.height * s);
  // Tall photos keep the whole person, over a soft enlarged copy of the same picture.
  if (image.width / image.height < 1.3) {
    c.filter = "blur(28px) brightness(.7)"; draw(fill * 1.1, 0.5); c.filter = "none"; draw(fit, 0.5);
  } else draw(fill, 0.3);
  return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/jpeg", 0.92));
}

function PhotoForm({ onMade }: { onMade: (id: Id<"presenters">) => Promise<void> }) {
  const { who } = useSession();
  const uploadUrl = useMutation(api.debates.uploadUrl);
  const addPhoto = useMutation(api.presenters.addPhoto);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [voice, setVoice] = useState(VOICES[1].id);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setError("");
    let photo: Blob;
    try { photo = await framePhoto(file); } catch { setBusy(false); return setError("We couldn't open that picture. Try a JPG or PNG."); }
    try {
      const response = await fetch(await uploadUrl(who), { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: photo });
      if (!response.ok) throw new Error("upload failed");
      const { storageId } = await response.json();
      await onMade(await addPhoto({ imageId: storageId, name, voiceId: voice, consent, ...who }));
    } catch (err) { setError(message(err)); setBusy(false); }
  };
  return (
    <form className="cast-form" onSubmit={submit}>
      <label className="field" htmlFor={`${id}f`}>Photo
        <input id={`${id}f`} type="file" accept="image/jpeg,image/png,image/webp" required onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <p className="hint">One face, looking at the camera, in good light.</p>
      <label className="field">Name on screen<input value={name} maxLength={40} placeholder="You" onChange={(e) => setName(e.target.value)} /></label>
      <VoicePicker value={voice} onChange={setVoice} />
      <label className="check"><input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} /> This is me, or I have this person's permission</label>
      <p className="hint">No celebrities or public figures. We keep your tick with the debate, and removing the presenter deletes the photo.</p>
      <button className="btn btn-small" disabled={busy || !consent || !file}>{busy ? "Uploading…" : "Use this photo"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function DescribeForm({ onMade, side }: { onMade: (id: Id<"presenters">) => Promise<void>; side: Side }) {
  const { who } = useSession();
  const describe = useMutation(api.presenters.describe);
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [voice, setVoice] = useState(VOICES[side === "you" ? 0 : 5].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await onMade(await describe({ description: text, name, voiceId: voice, ...who })); } catch (err) { setError(message(err)); setBusy(false); }
  };
  return (
    <form className="cast-form" onSubmit={submit}>
      <label className="field">What do they look like?
        <textarea rows={3} required maxLength={400} value={text} onChange={(e) => setText(e.target.value)} placeholder="Skeptical professor in tweed, sixties, in front of a chalkboard" />
      </label>
      <p className="hint">Original people only. We turn away celebrities, public figures and lookalikes.</p>
      <label className="field">Name on screen<input value={name} maxLength={40} placeholder="The Contrarian" onChange={(e) => setName(e.target.value)} /></label>
      <VoicePicker value={voice} onChange={setVoice} />
      <button className="btn btn-small" disabled={busy}>{busy ? "Drawing…" : "Create presenter"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
