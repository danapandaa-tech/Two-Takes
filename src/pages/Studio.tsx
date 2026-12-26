import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import {
  FORMATS, HEATS, VIDEO_MODELS, durationFit, estimateRenderCents, estimateScriptSeconds, estimateTurnSeconds, formatClock,
  type FormatId, type Heat,
  CLIP_SERVICES, type ClipService,
} from "../../shared/formats";
import type { DebateStatus } from "../../shared/pipeline";
import { Casting } from "../components/Casting";
import { Downloads } from "../components/Downloads";
import { OwnKey } from "../components/OwnKey";
import { Player } from "../components/Player";
import { Recorder } from "../components/Recorder";
import { Rematch } from "../components/Rematch";
import { SourceCard } from "../components/SourceCard";
import { Vote } from "../components/Vote";
import { message } from "../lib/browser";
import { useSession } from "../lib/session";
import { labelFor, portrait } from "../lib/show";

type Debate = NonNullable<FunctionReturnType<typeof api.debates.get>>;

export function NewDebate() {
  const [params] = useSearchParams();
  const { who } = useSession();
  const create = useMutation(api.debates.create);
  const go = useNavigate();
  const given = params.get("url") ?? "";
  const [url, setUrl] = useState(given);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const start = async (link: string) => {
    setBusy(true); setError("");
    try { go(`/studio/${await create({ url: link, ...who })}`, { replace: true }); } catch (e) { setError(message(e)); setBusy(false); }
  };
  // Arriving from the home page with a link: get straight on with it, once.
  useEffect(() => {
    if (!given || started.current) return;
    started.current = true;
    void start(given);
  });
  return (
    <div className="page narrow">
      <h1 className="display">What are we arguing about?</h1>
      <form className="link-form link-form-plain" onSubmit={(e) => { e.preventDefault(); void start(url); }}>
        <label htmlFor="url">Link to an article, blog post or product page</label>
        <input id="url" inputMode="url" autoComplete="off" autoFocus required placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn" disabled={busy}>{busy ? "Opening…" : "Read it"}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

const STEPS: [string, DebateStatus[]][] = [
  ["Link", ["scraping"]], ["Take", ["take", "transcribing"]], ["Format", ["setup"]],
  ["Script", ["writing", "script"]], ["Render", ["rendering"]], ["Watch", ["ready"]],
];

export function Studio() {
  const { id = "" } = useParams();
  const { who } = useSession();
  const d = useQuery(api.debates.get, { id, ...who });
  if (d === undefined) return <p className="page narrow" role="status">Opening the studio…</p>;
  if (d === null) {
    return (
      <div className="page narrow">
        <h1 className="display">We can't find that debate</h1>
        <p>It may have been deleted, or it belongs to someone else.</p>
        <Link className="btn" to="/library">Go to your library</Link>
      </div>
    );
  }
  const at = STEPS.findIndex(([, s]) => s.includes(d.status === "failed" ? (d.failedAt ?? "scraping") : d.status));
  return (
    <div className="page">
      <ol className="steps" aria-label="Progress">
        {STEPS.map(([name], i) => <li key={name} data-state={i < at ? "done" : i === at ? "now" : "next"} aria-current={i === at ? "step" : undefined}>{name}</li>)}
      </ol>
      <div className={`studio studio-${d.status}`}>
        <div className="studio-main"><Step key={`${d._id}-${d.status}`} d={d} /></div>
        {d.source && <aside><SourceCard source={d.source} open={d.status !== "ready"} /></aside>}
      </div>
    </div>
  );
}

function Step({ d }: { d: Debate }) {
  switch (d.status) {
    case "scraping": return <Working title="Reading your link" text="Pulling out what the page really says." />;
    case "take": return <TakeStep d={d} />;
    case "transcribing": return <Working title="Writing down what you said" text="You can tidy it up in a moment." />;
    case "setup": return <SetupStep d={d} />;
    case "writing": return <Working title="Writing the argument" text="Your side first, then the strongest fair answer to it." />;
    case "script": return <ScriptStep d={d} />;
    case "rendering": return <Board d={d} />;
    case "ready": return <Watch d={d} />;
    case "failed": return d.failedAt === "rendering" ? <Board d={d} /> : <Failed d={d} />;
  }
}

function Working({ title, text }: { title: string; text: string }) {
  return (
    <div className="working" role="status">
      <div className="spar" aria-hidden="true"><i /><i /></div>
      <h1 className="display">{title}</h1>
      <p>{text}</p>
    </div>
  );
}

function Failed({ d }: { d: Debate }) {
  const { who } = useSession();
  const retry = useMutation(api.debates.retry);
  const back = useMutation(api.debates.backTo);
  const [error, setError] = useState("");
  return (
    <div>
      <h1 className="display">That round didn't land</h1>
      <p className="error" role="alert">{d.error}</p>
      <div className="row">
        <button className="btn" onClick={() => retry({ id: d._id, ...who }).catch((e) => setError(message(e)))}>Try again</button>
        {d.failedAt === "transcribing" && <button className="btn btn-line" onClick={() => back({ id: d._id, step: "take", ...who }).catch((e) => setError(message(e)))}>Type it instead</button>}
        {d.failedAt === "scraping" && <Link className="btn btn-line" to="/studio">Use a different link</Link>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function TakeStep({ d }: { d: Debate }) {
  const { who } = useSession();
  const uploadUrl = useMutation(api.debates.uploadUrl);
  const submitRecording = useMutation(api.debates.submitRecording);
  const save = useMutation(api.debates.saveTake);
  const pick = useMutation(api.debates.pickMySide);
  const [text, setText] = useState(d.take);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  // Fill in what the server proposes, without wiping words being typed.
  const proposed = d.positions?.you;
  useEffect(() => { if (proposed) { setText(proposed); setPicking(false); } }, [proposed]);
  useEffect(() => { if (d.error) setPicking(false); }, [d.error]);

  const send = async (audio: Blob) => {
    const response = await fetch(await uploadUrl(who), { method: "POST", headers: { "Content-Type": audio.type || "audio/webm" }, body: audio });
    if (!response.ok) throw new Error("upload failed");
    const { storageId } = await response.json();
    await submitRecording({ id: d._id, audioId: storageId, ...who });
  };
  return (
    <div>
      <h1 className="display">{d.take ? "Got that right?" : "What's your take?"}</h1>
      <p>{d.take ? "Edit anything that came out wrong." : "Say what you really think about it. The contrarian will do the same."}</p>
      <Recorder onDone={send} />
      <label className="field big-field">{d.take ? "Your take" : "Or type it"}
        <textarea rows={5} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="I think this gets it half right, because…" />
      </label>
      {d.positions && (
        <fieldset className="sides">
          <legend>Two ways to see it. Pick yours.</legend>
          {(["you", "contrarian"] as const).map((side) => (
            <button key={side} type="button" className="side-card" aria-pressed={text === d.positions![side]} onClick={() => setText(d.positions![side])}>{d.positions![side]}</button>
          ))}
        </fieldset>
      )}
      <div className="row">
        <button className="btn" disabled={text.trim().length < 10} onClick={() => save({ id: d._id, take: text, ...who }).catch((e) => setError(message(e)))}>That's my take</button>
        {!d.positions && (
          <button className="btn btn-line" disabled={picking} onClick={() => { setPicking(true); setError(""); pick({ id: d._id, ...who }).catch((e) => { setPicking(false); setError(message(e)); }); }}>
            {picking ? "Finding two sides…" : "Pick my side for me"}
          </button>
        )}
      </div>
      {(error || d.error) && <p className="error" role="alert">{error || d.error}</p>}
    </div>
  );
}

function SetupStep({ d }: { d: Debate }) {
  const { who } = useSession();
  const write = useMutation(api.debates.writeScript);
  const back = useMutation(api.debates.backTo);
  const [format, setFormat] = useState<FormatId>(d.format ?? "short");
  const models = useQuery(api.status.providers)?.ownKeyModels;
  /** A rough price for a format, before there is a script to count. */
  const guide = (seconds: number) =>
    (["veed", "hedra"] as const).flatMap((s) => (models?.[s] ? [`$${Math.round((VIDEO_MODELS[models[s]].centsPerSec * seconds) / 100)} on ${CLIP_SERVICES[s].name}`] : [])).join(" or ");
  const [heat, setHeat] = useState<Heat>(d.source?.sensitive ? "friendly" : (d.heat ?? "spirited"));
  const [notes, setNotes] = useState(d.styleNotes);
  const [error, setError] = useState("");
  return (
    <form onSubmit={(e) => { e.preventDefault(); write({ id: d._id, format, heat, styleNotes: notes, ...who }).catch((x) => setError(message(x))); }}>
      <h1 className="display">Set the stage</h1>
      <blockquote className="my-take"><p>{d.take}</p><button type="button" className="link" onClick={() => back({ id: d._id, step: "take", ...who }).catch((x) => setError(message(x)))}>Change my take</button></blockquote>
      <fieldset className="options">
        <legend>Format</legend>
        {Object.values(FORMATS).map((f) => (
          <label key={f.id} className="option">
            <input type="radio" name="format" checked={format === f.id} onChange={() => setFormat(f.id)} />
            <i className={`shape shape-${f.id}`} aria-hidden="true"><b /><b /></i>
            <strong>{f.label}</strong><span>{f.blurb}{f.ownKeyOnly && guide(f.targetSec) && ` About ${guide(f.targetSec)}.`}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="heat">
        <legend>Heat</legend>
        {(Object.keys(HEATS) as Heat[]).map((h) => (
          <label key={h} data-heat={h}>
            <input type="radio" name="heat" checked={heat === h} disabled={d.source?.sensitive && h !== "friendly"} onChange={() => setHeat(h)} />
            <strong>{HEATS[h].label}</strong><span>{HEATS[h].blurb}</span>
          </label>
        ))}
      </fieldset>
      {d.source?.sensitive && <p className="hint">This is a tender subject for some people, so we're keeping it friendly.</p>}
      <label className="field">Style notes, if you have any
        <input value={notes} maxLength={300} placeholder="Dry British humour, plain words" onChange={(e) => setNotes(e.target.value)} />
      </label>
      <button className="btn">Write the script</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function ScriptStep({ d }: { d: Debate }) {
  const { who } = useSession();
  const live = useQuery(api.status.providers);
  const edit = useMutation(api.debates.editTurn);
  const cut = useMutation(api.debates.removeTurn);
  const render = useMutation(api.render.start);
  const back = useMutation(api.debates.backTo);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const words = (t: Debate["turns"][number]) => drafts[t._id] ?? t.text;
  const texts = d.turns.map(words);
  const seconds = estimateScriptSeconds(texts);
  const format = d.format ?? "short";
  const fit = durationFit(seconds, format);
  const ownOnly = Boolean(live?.clips && FORMATS[format].ownKeyOnly);
  const cost = live?.clips ? estimateRenderCents(texts, live.videoModel) / 100 : 0;

  const save = async (t: Debate["turns"][number]) => {
    const text = drafts[t._id];
    if (text === undefined || text === t.text) return;
    await edit({ turnId: t._id, text, ...who });
    setDrafts(({ [t._id]: _, ...rest }) => rest);
  };
  const act = async (work: () => Promise<unknown>) => {
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError(message(e)); }
    setBusy(false);
  };
  return (
    <div>
      <h1 className="title title-big">{d.title}</h1>
      <p className="script-hook">{d.hook}</p>
      <ol className="script">
        {d.turns.map((t) => (
          <li key={t._id} className={`line line-${t.speaker}`}>
            <div className="line-head">
              <img src={portrait(d[t.speaker])} alt="" />
              <strong>{d[t.speaker]?.name}</strong><span>{labelFor(d, t.speaker)}</span>
              <em>{t.basis === "source" ? "From the source" : "Opinion"}</em>
              <span className="line-sec">{Math.round(estimateTurnSeconds(words(t)))}s</span>
            </div>
            <textarea
              aria-label={`Turn ${t.index + 1}, ${d[t.speaker]?.name}`} value={words(t)} maxLength={600} rows={2}
              onChange={(e) => setDrafts({ ...drafts, [t._id]: e.target.value })} onBlur={() => void act(() => save(t))}
            />
            {d.turns.length > 2 && <button className="link line-cut" onClick={() => void act(() => cut({ turnId: t._id, ...who }))}>Cut this turn</button>}
          </li>
        ))}
      </ol>
      <div className="closing-lines">
        <p><b>Where they agree</b> {d.agree}</p>
        <p><b>Question for the audience</b> {d.question}</p>
      </div>

      <h2 className="display cast-title">Cast it</h2>
      <Casting debateId={d._id} side="you" current={d.you?._id ?? null} busy={busy} />
      <Casting debateId={d._id} side="contrarian" current={d.contrarian?._id ?? null} busy={busy} />

      {live && (live.ownKeyModels.veed || live.ownKeyModels.hedra) && (
        <section className="own-key-box">
          <h2 className="display cast-title">Film it with your own key</h2>
          <p>{ownOnly ? `A ${FORMATS[format].label} is too long for our filming budget, so it films on your account.` : live.clips ? "Or film on our credit with the button below." : "Our own filming is switched off for now. The free demo below plays your debate with stand-in presenters."}</p>
          <OwnKey textsFor={() => texts} busy={busy} onFilm={(ownKey) => act(async () => { for (const t of d.turns) await save(t); await render({ id: d._id, ownKey, ...who }); })} />
        </section>
      )}

      <div className="go-bar">
        <p>
          <strong className={`fit fit-${fit}`}>About {formatClock(seconds)}</strong>{" "}
          {fit === "long" ? `Long for a ${FORMATS[format].label}. Trim a line or two.` : fit === "short" ? "On the short side, which is fine." : "Just right for this format."}
          <span>{ownOnly ? "Films on your own key" : live?.clips ? `About $${cost.toFixed(2)} on ${CLIP_SERVICES[live.clipService].name} (${VIDEO_MODELS[live.videoModel].label})` : "Free in demo mode"}</span>
        </p>
        <div className="row">
          {!ownOnly && <button className="btn btn-sun" disabled={busy} onClick={() => void act(async () => { for (const t of d.turns) await save(t); await render({ id: d._id, ...who }); })}>{live && !live.clips ? "Play the free demo" : "Roll cameras"}</button>}
          <button className="link" disabled={busy} onClick={() => void act(() => back({ id: d._id, step: "setup", ...who }))}>Rewrite it</button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

const STAGE = { draft: "Waiting", queued: "In the wings", voicing: "Finding their voice", filming: "On camera", ready: "In the can", failed: "Fluffed it" } as const;
function Board({ d }: { d: Debate }) {
  const { who } = useSession();
  const retry = useMutation(api.debates.retry);
  const [error, setError] = useState("");
  const done = d.turns.filter((t) => t.status === "ready").length;
  const failed = d.status === "failed";
  const live = useQuery(api.status.providers);
  const [busy, setBusy] = useState(false);
  const again = async (ownKey?: { service: ClipService; key: string }) => {
    setBusy(true); setError("");
    try { await retry({ id: d._id, ownKey, ...who }); } catch (e) { setError(message(e)); }
    setBusy(false);
  };
  return (
    <div>
      <h1 className="display" role="status">{failed ? "One more go?" : `${done} of ${d.turns.length} in the can`}</h1>
      <p>{failed ? d.error : "Each turn lights up when its clip is finished. You can leave: we'll keep filming." + (d.turns.length > 8 ? " A long debate can take a while, because clips may have to queue." : "")}</p>
      <ol className="board">
        {d.turns.map((t) => (
          <li key={t._id} className={`tile tile-${t.speaker}`} data-status={t.status}>
            <img src={portrait(d[t.speaker])} alt="" />
            <b>{t.index + 1}</b>
            <div><strong>{STAGE[t.status]}</strong><p>{t.error && t.status === "failed" ? t.error : t.text}</p></div>
          </li>
        ))}
      </ol>
      {failed && d.ownKeyService && (
        <>
          <p>We deleted your key when filming stopped, so paste it again to carry on.{done > 0 && " If you switch service, every line is filmed again."}</p>
          <OwnKey start={d.ownKeyService} busy={busy} onFilm={again} textsFor={(s) => d.turns.filter((t) => s !== d.ownKeyService || t.status !== "ready").map((t) => t.text)} />
          {done === 0 && live && !live.clips && <button className="btn btn-line" disabled={busy} onClick={() => void again()}>Play the free demo instead</button>}
        </>
      )}
      {failed && !d.ownKeyService && <button className="btn" disabled={busy} onClick={() => void again()}>Retry the missing clips</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}

function Watch({ d }: { d: Debate }) {
  const go = useNavigate();
  const link = `${location.origin}/d/${d.shareId}`;
  const [copied, setCopied] = useState(false);
  const { who } = useSession();
  const render = useMutation(api.render.start);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="watch">
      <h1 className="title title-big">{d.title}</h1>
      <Player show={d} />
      <div className="share-box">
        <label className="field">Share link<input readOnly value={link} onFocus={(e) => e.target.select()} /></label>
        <button className="btn btn-sun" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => {})}>{copied ? "Copied" : "Copy link"}</button>
        <Link className="link" to={`/d/${d.shareId}`}>Open the share page</Link>
      </div>
      <div className="watch-more">
        <Vote show={d} />
        <div>
          <Downloads show={d} />
          {d.mocked.includes("clips") && (
            <section>
              <h2>Film it for real</h2>
              <p>This is the free demo. With your own key, the presenters really speak.</p>
              <OwnKey textsFor={() => d.turns.map((t) => t.text)} busy={busy} onFilm={async (ownKey) => {
                setBusy(true); setError("");
                try { await render({ id: d._id, ownKey, ...who }); } catch (e) { setError(message(e)); }
                setBusy(false);
              }} />
              {error && <p className="error" role="alert">{error}</p>}
            </section>
          )}
          <section>
            <h2>Not settled?</h2>
            {d.heat && <Rematch id={d._id} heat={d.heat} locked={d.source?.sensitive} onStart={(id) => go(`/studio/${id}`)} />}
          </section>
        </div>
      </div>
    </div>
  );
}
