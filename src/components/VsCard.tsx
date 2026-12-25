import { labelFor, portrait, type Show } from "../lib/show";

/** The fight-poster card: two faces, two names, one VS. */
export function VsCard({ show, moving = false }: { show: Show; moving?: boolean }) {
  return (
    <div className={`vs ${moving ? "vs-moving" : ""}`}>
      {(["you", "contrarian"] as const).map((side) => (
        <div key={side} className={`vs-side vs-${side}`}>
          <img src={portrait(show[side])} alt="" />
          <div className="vs-name">
            <strong>{show[side]?.name}</strong>
            <span>{labelFor(show, side)}</span>
          </div>
        </div>
      ))}
      <div className="vs-mark" aria-hidden="true">VS</div>
      <p className="sr-only">{show.you?.name} versus {show.contrarian?.name}: {show.title}</p>
    </div>
  );
}
