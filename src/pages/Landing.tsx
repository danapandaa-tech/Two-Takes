import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { EXAMPLE_SHARE_ID } from "../../shared/example";
import { Player } from "../components/Player";
import { SourceCard } from "../components/SourceCard";
import { Vote } from "../components/Vote";
import { EXAMPLE_SHOW } from "../lib/show";

/** The seeded example. A brand new deployment creates it on the first visit. */
export function useExample() {
  const live = useQuery(api.debates.shared, { shareId: EXAMPLE_SHARE_ID });
  const ensure = useMutation(api.example.ensure);
  useEffect(() => { if (live === null) void ensure(); }, [live, ensure]);
  return live ?? EXAMPLE_SHOW;
}

export function Landing() {
  const example = useExample();
  const go = useNavigate();
  const [url, setUrl] = useState("");
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <h1 className="display"><span>Paste a link.</span> <span>Say your take.</span> <span>Watch it get challenged.</span></h1>
          <p>You bring the opinion. An AI sparring partner reads the same page and argues the other side, on camera.</p>
          <form className="link-form" onSubmit={(e) => { e.preventDefault(); go(`/studio?url=${encodeURIComponent(url)}`); }}>
            <label htmlFor="hero-url" className="sr-only">Link to argue about</label>
            <input id="hero-url" inputMode="url" autoComplete="off" required placeholder="https://an-article-you-have-opinions-on.com" value={url} onChange={(e) => setUrl(e.target.value)} />
            <button className="btn btn-sun">Start the debate</button>
          </form>
        </div>
        <div className="hero-stage"><Player show={example} /></div>
      </section>

      <section className="under-hero page">
        <div>
          <Vote show={example} />
          <p><Link to={`/d/${EXAMPLE_SHARE_ID}`}>See this debate's share page</Link></p>
        </div>
        <div>
          <h2 className="title">{example.title}</h2>
          <SourceCard source={example.source!} open example />
          <p className="hint">This example was made in demo mode: our own drawn characters with open-source voices. Your own debates are filmed by an AI video service once its key is connected.</p>
        </div>
      </section>

      <section className="rules">
        <div className="page">
          <h2 className="display">Fight fair</h2>
          <dl>
            <div><dt>Both sides read the page</dt><dd>Claims come from your link, or they're said as opinion. No made-up numbers.</dd></div>
            <div><dt>Ideas, never people</dt><dd>The contrarian goes after the argument as hard as you like. It doesn't go after anyone's character.</dd></div>
            <div><dt>No borrowed faces</dt><dd>Use your own photo, one you have permission for, or an original character. Public figures are turned away.</dd></div>
            <div><dt>Always labelled</dt><dd>Every video and share page says it's AI-generated and links back to the source.</dd></div>
          </dl>
        </div>
      </section>
    </>
  );
}
