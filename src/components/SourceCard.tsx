import type { Show } from "../lib/show";

export function SourceCard({ source, open = false, example = false }: { source: NonNullable<Show["source"]>; open?: boolean; example?: boolean }) {
  return (
    <details className="source" open={open}>
      <summary>What the source says</summary>
      <ul>{source.bullets.map((b) => <li key={b}>{b}</li>)}</ul>
      <p className="source-link"><a href={source.url} target="_blank" rel="noreferrer noopener">{source.title}</a><span>{source.siteName}</span></p>
      {source.mocked && !example && <p className="hint">Demo mode: this is our sample source, not a live read of your link.</p>}
      {source.sensitive && <p className="hint">This one is a tender subject, so the debate stays friendly.</p>}
    </details>
  );
}
