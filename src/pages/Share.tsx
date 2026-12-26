import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { EXAMPLE_SHARE_ID } from "../../shared/example";
import { Downloads } from "../components/Downloads";
import { Player } from "../components/Player";
import { SourceCard } from "../components/SourceCard";
import { Vote } from "../components/Vote";
import type { Show } from "../lib/show";
import { useExample } from "./Landing";

export function Share() {
  const { shareId = "" } = useParams();
  return shareId === EXAMPLE_SHARE_ID ? <Example /> : <Guest shareId={shareId} />;
}
const Example = () => <Page show={useExample()} />;

function Guest({ shareId }: { shareId: string }) {
  const show = useQuery(api.debates.shared, { shareId });
  if (show === undefined) return <p className="page narrow" role="status">Raising the curtain…</p>;
  if (show === null) {
    return (
      <div className="page narrow">
        <h1 className="display">No debate here</h1>
        <p>It may still be rendering, or its owner took it down.</p>
        <Link className="btn" to="/">Start your own</Link>
      </div>
    );
  }
  return <Page show={show} />;
}

function Page({ show }: { show: Show }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    document.title = `${show.title} | Two Takes`;
    return () => { document.title = "Two Takes: paste a link, get a debate"; };
  }, [show.title]);
  const share = async () => {
    if (navigator.share) return void navigator.share({ title: show.title, url: location.href }).catch(() => {});
    await navigator.clipboard.writeText(location.href);
    setCopied(true);
  };
  return (
    <article className={`page share ${show.format === "short" ? "share-short" : ""}`}>
      <header>
        <p className="ai-line"><b>AI-generated</b> Both presenters, their voices and the script were made with AI.</p>
        <h1 className="title title-big">{show.title}</h1>
      </header>
      <Player show={show} />
      <div className="share-side">
        <Vote show={show} />
        <Downloads show={show} />
        {show.source && <SourceCard source={show.source} open example={show.example} />}
        <p className="row">
          <button className="btn btn-line" onClick={share}>{copied ? "Link copied" : "Share this debate"}</button>
          <Link className="btn" to="/studio">Argue about something else</Link>
        </p>
      </div>
    </article>
  );
}
