import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { leader, percentages } from "../../shared/votes";
import { message, voterKey } from "../lib/browser";
import { SIDES, labelFor, type Show } from "../lib/show";

/** Live for everyone watching: the tally is a Convex query, so it moves as votes land. */
export function Vote({ show }: { show: Show }) {
  const id = show._id as Id<"debates"> | null;
  const mine = useQuery(api.votes.mine, id ? { debateId: id, voterKey } : "skip");
  const cast = useMutation(api.votes.cast);
  const [error, setError] = useState("");
  const { votes } = show;
  const total = votes.you + votes.contrarian;
  const share = percentages(votes);
  const ahead = leader(votes);
  return (
    <section className="vote" aria-labelledby="vote-title">
      <h2 id="vote-title" className="display">Who won?</h2>
      <div className="vote-buttons">
        {SIDES.map((side) => (
          <button
            key={side} className={`vote-btn vote-${side}`} aria-pressed={mine === side} disabled={!id}
            onClick={() => { setError(""); cast({ debateId: id!, voterKey, side }).catch((e) => setError(message(e))); }}
          >
            <strong>{show[side]?.name}</strong>
            <span>{labelFor(show, side)}</span>
            <b>{votes[side]}</b>
          </button>
        ))}
      </div>
      <div className="vote-bar" aria-hidden="true"><i style={{ width: `${share.you}%` }} /></div>
      <p role="status">
        {total === 0 ? "No votes yet. Yours sets the score."
          : `${ahead === "tie" ? "Dead level" : `${show[ahead]?.name} leads with ${share[ahead]}%`}, ${total} ${total === 1 ? "vote" : "votes"}.`}
        {mine ? " You can switch sides any time." : ""}
      </p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
