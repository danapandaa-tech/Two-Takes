import { useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { CLIP_SERVICES, VIDEO_MODELS, estimateRenderCents, type ClipService } from "../../shared/formats";

const GET_KEY: Record<ClipService, string> = { veed: "https://api.veed.io", hedra: "https://www.hedra.com/develop/api-keys" };

/** Film on your own VEED or Hedra account. The key lives in this form until it is sent, and nowhere else in the browser. */
export function OwnKey({ textsFor, start = "veed", busy, onFilm }: {
  /** The lines this service would be paid to film. */
  textsFor: (service: ClipService) => string[];
  start?: ClipService;
  busy: boolean;
  onFilm: (own: { service: ClipService; key: string }) => Promise<unknown>;
}) {
  const models = useQuery(api.status.providers)?.ownKeyModels;
  const [picked, setPicked] = useState<ClipService>(start);
  const [key, setKey] = useState("");
  const open = (["veed", "hedra"] as const).filter((s) => models?.[s]);
  if (!models || open.length === 0) return null;
  const service = models[picked] ? picked : open[0];
  const model = models[service]!;
  const { name } = CLIP_SERVICES[service];
  const cost = (estimateRenderCents(textsFor(service), model) / 100).toFixed(2);
  return (
    <form
      className="cast-form own-key"
      onSubmit={(e) => {
        e.preventDefault();
        const own = { service, key: key.trim() };
        setKey("");
        void onFilm(own);
      }}
    >
      <fieldset className="row">
        <legend>Film on your account with</legend>
        {open.map((s) => (
          <label key={s} className="check">
            <input type="radio" name="own-key-service" checked={service === s} onChange={() => { setPicked(s); setKey(""); }} /> {CLIP_SERVICES[s].name}
          </label>
        ))}
      </fieldset>
      <label className="field">Your {name} API key
        <input type="password" required autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" maxLength={300} value={key} onChange={(e) => setKey(e.target.value)} />
      </label>
      <p className="hint">
        <a href={GET_KEY[service]} target="_blank" rel="noreferrer">Get a key from {name}</a>. We use it for this debate only and delete it as soon as filming stops.
      </p>
      <p><strong>About ${cost}</strong>, charged to your {name} account ({VIDEO_MODELS[model].label}). This is our estimate: {name} sets the final price.</p>
      <button className="btn btn-small" disabled={busy || key.trim().length < 10}>Film it for about ${cost}</button>
    </form>
  );
}
