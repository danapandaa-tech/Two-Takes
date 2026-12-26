import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { dropFilmKeys } from "./filming";
import { canMove, rollUp, type DebateStatus } from "../../shared/pipeline";

export async function moveDebate(
  ctx: MutationCtx,
  debate: Doc<"debates">,
  to: DebateStatus,
  patch: Partial<Doc<"debates">> = {},
): Promise<void> {
  if (!canMove(debate.status, to)) {
    throw new ConvexError("That step isn't available right now. Refresh and try again.");
  }
  // Filming is over, however it ended, so a visitor's key has no reason to stay.
  if (to !== "rendering") await dropFilmKeys(ctx, debate._id);
  await ctx.db.patch("debates", debate._id, {
    ...(to === "failed" ? {} : { error: undefined, failedAt: undefined }),
    ...patch,
    status: to,
    updatedAt: Date.now(),
  });
}

export async function debateTurns(ctx: { db: QueryCtx["db"] }, debateId: Id<"debates">) {
  return await ctx.db
    .query("turns")
    .withIndex("by_debate", (q) => q.eq("debateId", debateId))
    .take(12);
}

/** Re-derive the debate's status from its turns after any clip changes. */
export async function settle(ctx: MutationCtx, debateId: Id<"debates">): Promise<void> {
  const debate = await ctx.db.get("debates", debateId);
  if (!debate || debate.status !== "rendering") return;
  const turns = await debateTurns(ctx, debateId);
  const { status, done } = rollUp(turns.map((t) => t.status));
  if (status === "rendering") {
    await ctx.db.patch("debates", debateId, { updatedAt: Date.now() });
  } else if (status === "ready") {
    await moveDebate(ctx, debate, "ready");
  } else {
    await moveDebate(ctx, debate, "failed", {
      failedAt: "rendering",
      error: `${done} of ${turns.length} clips finished. Retry only re-renders the ones that didn't.`,
    });
  }
}

/** Delete a stored clip unless another turn (a rematch, say) still plays it. */
export async function dropTurnFiles(ctx: MutationCtx, turn: Doc<"turns">): Promise<void> {
  if (turn.clipId) {
    const users = await ctx.db.query("turns").withIndex("by_clip", (q) => q.eq("clipId", turn.clipId)).take(2);
    if (users.length < 2) await ctx.storage.delete(turn.clipId);
  }
  if (turn.audioId) {
    const users = await ctx.db.query("turns").withIndex("by_audio", (q) => q.eq("audioId", turn.audioId)).take(2);
    if (users.length < 2) await ctx.storage.delete(turn.audioId);
  }
}
