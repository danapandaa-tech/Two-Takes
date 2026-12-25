import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { FORMATS, HEATS } from "../../shared/formats";
import { badge } from "../../shared/pipeline";
import { Rematch } from "../components/Rematch";
import { message } from "../lib/browser";
import { useSession } from "../lib/session";
import { portrait } from "../lib/show";

const BUSY = ["scraping", "transcribing", "writing", "rendering"];
export function Library() {
  const { who } = useSession();
  const debates = useQuery(api.debates.mine, who);
  const retry = useMutation(api.debates.retry);
  const remove = useMutation(api.debates.remove);
  const go = useNavigate();
  const [asking, setAsking] = useState<Id<"debates"> | null>(null);
  const [rematching, setRematching] = useState<Id<"debates"> | null>(null);
  const [error, setError] = useState("");
  const run = (p: Promise<unknown>) => { setError(""); p.catch((e) => setError(message(e))); };

  return (
    <div className="page">
      <div className="page-head"><h1 className="display">Your library</h1><Link className="btn" to="/studio">New debate</Link></div>
      {error && <p className="error" role="alert">{error}</p>}
      {debates === undefined && <p role="status">Finding your debates…</p>}
      {debates?.length === 0 && (
        <div className="empty">
          <p>Nothing here yet. Got a link you half agree with?</p>
          <Link className="btn btn-sun" to="/studio">Start your first debate</Link>
        </div>
      )}
      <ul className="library">
        {debates?.map((d) => (
          <li key={d._id}>
            <Link to={`/studio/${d._id}`} className="faces" aria-hidden="true" tabIndex={-1}>
              <img src={portrait(d.you)} alt="" /><img src={portrait(d.contrarian ?? { name: "", presetId: "rafferty", imageUrl: null })} alt="" />
            </Link>
            <div className="lib-main">
              <h2><Link to={`/studio/${d._id}`}>{d.title}</Link></h2>
              <p className="meta">
                {[d.siteName, d.format && FORMATS[d.format].label, d.heat && HEATS[d.heat].label,
                  d.status === "ready" && ((n) => `${n} ${n === 1 ? "vote" : "votes"}`)(d.votes.you + d.votes.contrarian),
                  new Date(d.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })].filter(Boolean).join(", ")}
              </p>
              {d.error && <p className="error">{d.error}</p>}
              <div className="row">
                <span className={`badge badge-${d.status} ${BUSY.includes(d.status) ? "badge-busy" : ""}`} role="status">{badge(d.status, d.done, d.total)}</span>
                {d.status === "failed" && <button className="btn btn-small" onClick={() => run(retry({ id: d._id, ...who }))}>Retry</button>}
                {d.status === "ready" && <>
                  <Link className="link" to={`/d/${d.shareId}`}>Share page</Link>
                  <button className="link" aria-expanded={rematching === d._id} onClick={() => setRematching(rematching === d._id ? null : d._id)}>Rematch</button>
                </>}
                {asking === d._id ? (
                  <span className="row" role="group" aria-label="Confirm delete">
                    <button className="btn btn-small btn-danger" onClick={() => { setAsking(null); run(remove({ id: d._id, ...who })); }}>Delete for good</button>
                    <button className="link" onClick={() => setAsking(null)}>Keep it</button>
                  </span>
                ) : <button className="link" onClick={() => setAsking(d._id)}>Delete</button>}
              </div>
              {rematching === d._id && d.heat && <Rematch id={d._id} heat={d.heat} onStart={(id) => go(`/studio/${id}`)} />}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
