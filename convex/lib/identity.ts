import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { workosLive } from "./providers";

/**
 * Who is calling. With WorkOS set up that is the verified AuthKit subject and nothing else.
 * Before that, a random key kept in the browser stands in, so the demo works signed out.
 */
export async function actor(ctx: QueryCtx | MutationCtx, guestKey?: string): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity) return `workos:${identity.subject}`;
  if (!workosLive() && guestKey && /^[a-z0-9-]{20,64}$/i.test(guestKey)) return `guest:${guestKey}`;
  return null;
}
export async function requireActor(ctx: QueryCtx | MutationCtx, guestKey?: string): Promise<string> {
  const id = await actor(ctx, guestKey);
  if (!id) throw new ConvexError("Please sign in first.");
  return id;
}
export async function ownDebate(
  ctx: QueryCtx | MutationCtx,
  id: Id<"debates">,
  guestKey?: string,
): Promise<Doc<"debates">> {
  const owner = await requireActor(ctx, guestKey);
  const debate = await ctx.db.get("debates", id);
  if (!debate || debate.ownerId !== owner) throw new ConvexError("We couldn't find that debate.");
  return debate;
}
