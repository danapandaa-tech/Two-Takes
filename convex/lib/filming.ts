import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { CLIP_SERVICES, type ClipService } from "../../shared/formats";
import { clipService, ownKeyModels } from "./providers";

/**
 * Filming on a visitor's own key. The key sits in `filmKeys` while that one debate films, and
 * moveDebate deletes it the moment filming ends. Only the clip actions read it. Never return
 * it from a public function, and never pass it to the scheduler, which keeps its arguments.
 */
export interface OwnKey { service: ClipService; key: string }

/** Tidy a pasted key, and turn away anything that can't be one. */
export function checkOwnKey({ service, key }: OwnKey): OwnKey {
  const { name } = CLIP_SERVICES[service];
  if (!ownKeyModels()[service]) throw new ConvexError(`Filming on your own ${name} key isn't available here.`);
  const clean = key.trim();
  if (!/^[\x21-\x7e]{10,300}$/.test(clean)) throw new ConvexError(`That doesn't look like a ${name} API key. Copy the whole key and paste it again.`);
  const veedKey = clean.startsWith("vp_");
  if (service === "veed" && !veedKey) throw new ConvexError("VEED API keys start with vp_. Copy the whole key and paste it again.");
  if (service === "hedra" && veedKey) throw new ConvexError("That looks like a VEED key. Pick VEED, or paste a Hedra key.");
  if (service === "hedra" && !clean.includes(":")) throw new ConvexError("Hedra API keys have two parts with a colon between them. Copy the whole key and paste it again.");
  return { service, key: clean };
}

export async function dropFilmKeys(ctx: MutationCtx, debateId: Id<"debates">): Promise<void> {
  for (const row of await ctx.db.query("filmKeys").withIndex("by_debate", (q) => q.eq("debateId", debateId)).take(10))
    await ctx.db.delete("filmKeys", row._id);
}

export interface Filming {
  service: ClipService;
  /** On the visitor's key. If that key is gone the clip fails: it never falls back to the app's. */
  own: boolean;
  key: string | null;
}
export async function filmingOf(ctx: QueryCtx, d: Doc<"debates">): Promise<Filming> {
  if (!d.ownKeyService) return { service: clipService(), own: false, key: null };
  return { service: d.ownKeyService, own: true, key: await ownKeyFor(ctx, d._id, d.ownKeyService) };
}
/** Matched on service too, so one company's key is never sent to the other. */
export async function ownKeyFor(ctx: QueryCtx, debateId: Id<"debates">, service: ClipService): Promise<string | null> {
  const row = await ctx.db.query("filmKeys").withIndex("by_debate", (q) => q.eq("debateId", debateId)).first();
  return row?.service === service ? row.key : null;
}
