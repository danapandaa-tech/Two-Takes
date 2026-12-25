import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { side } from "./schema";
import { applyVote } from "../shared/votes";

const voter = v.string();
const valid = (key: string) => /^[a-z0-9-]{20,64}$/i.test(key);

export const mine = query({
  args: { debateId: v.id("debates"), voterKey: voter },
  handler: async (ctx, args) => {
    const vote = await ctx.db
      .query("votes")
      .withIndex("by_debate_voter", (q) => q.eq("debateId", args.debateId).eq("voterKey", args.voterKey))
      .unique();
    return vote?.side ?? null;
  },
});

/** One vote per browser. Voting again moves the vote. */
export const cast = mutation({
  args: { debateId: v.id("debates"), voterKey: voter, side },
  handler: async (ctx, args) => {
    if (!valid(args.voterKey)) throw new ConvexError("Refresh the page and try again.");
    const debate = await ctx.db.get("debates", args.debateId);
    if (!debate || debate.status !== "ready") throw new ConvexError("Voting opens when the debate is ready.");
    const existing = await ctx.db
      .query("votes")
      .withIndex("by_debate_voter", (q) => q.eq("debateId", args.debateId).eq("voterKey", args.voterKey))
      .unique();
    if (existing?.side === args.side) return;
    if (existing) await ctx.db.patch("votes", existing._id, { side: args.side });
    else await ctx.db.insert("votes", args);
    await ctx.db.patch("debates", debate._id, { votes: applyVote(debate.votes, existing?.side ?? null, args.side) });
  },
});
