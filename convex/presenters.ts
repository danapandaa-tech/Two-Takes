import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { actor, requireActor } from "./lib/identity";
import { clipService, isLive } from "./lib/providers";
import { reserve } from "./render";
import { CLIP_SERVICES, HEDRA_IMAGE_CENTS } from "../shared/formats";
import { PRESETS, VOICES } from "../shared/presenters";
import { checkPresenterDescription } from "../shared/safety";

const guest = { guestKey: v.optional(v.string()) };
const checkVoice = (id: string) => {
  if (!VOICES.some((x) => x.id === id)) throw new ConvexError("Pick a voice from the list.");
};

export const list = query({
  args: guest,
  handler: async (ctx, args) => {
    const owner = await actor(ctx, args.guestKey);
    const presets = await ctx.db.query("presenters").withIndex("by_preset", (q) => q.gt("presetId", "")).take(10);
    const own = owner
      ? await ctx.db.query("presenters").withIndex("by_owner", (q) => q.eq("ownerId", owner)).order("desc").take(20)
      : [];
    return await Promise.all(
      [...presets, ...own].map(async (p) => ({
        _id: p._id,
        kind: p.kind,
        name: p.name,
        presetId: p.presetId ?? p.standInPreset ?? null,
        standIn: p.standInPreset !== undefined,
        imageUrl: p.imageId ? await ctx.storage.getUrl(p.imageId) : null,
        voiceId: p.voiceId,
        status: p.status,
        error: p.error ?? null,
      })),
    );
  },
});

/** Create the shared presets once. */
export async function ensurePresets(ctx: MutationCtx) {
  for (const { id, name, voiceId } of PRESETS) {
    const existing = await ctx.db.query("presenters").withIndex("by_preset", (q) => q.eq("presetId", id)).first();
    if (!existing) await ctx.db.insert("presenters", { kind: "preset", presetId: id, name, voiceId, status: "ready" });
  }
}

export const addPhoto = mutation({
  args: { imageId: v.id("_storage"), name: v.string(), voiceId: v.string(), consent: v.boolean(), ...guest },
  handler: async (ctx, args) => {
    const ownerId = await requireActor(ctx, args.guestKey);
    checkVoice(args.voiceId);
    const file = await ctx.db.system.get("_storage", args.imageId);
    const ok = file && file.size <= 5 * 1024 * 1024 && ["image/jpeg", "image/png", "image/webp"].includes(file.contentType ?? "");
    if (!args.consent) throw new ConvexError("Please confirm this is you, or that you have this person's permission.");
    if (!ok) throw new ConvexError("Use a JPG, PNG or WebP photo under 5 MB.");
    return await ctx.db.insert("presenters", {
      ownerId,
      kind: "upload",
      name: args.name.trim().slice(0, 40) || "You",
      imageId: args.imageId,
      voiceId: args.voiceId,
      consentAt: Date.now(),
      status: "ready",
    });
  },
});

export const describe = mutation({
  args: { description: v.string(), name: v.string(), voiceId: v.string(), ...guest },
  handler: async (ctx, args) => {
    const ownerId = await requireActor(ctx, args.guestKey);
    checkVoice(args.voiceId);
    const check = checkPresenterDescription(args.description);
    if (!check.ok) throw new ConvexError(check.reason);
    const named = args.name.trim() ? checkPresenterDescription(`${args.name} presenter`) : check;
    if (!named.ok) throw new ConvexError(named.reason);
    const live = isLive("clips");
    const service = CLIP_SERVICES[clipService()];
    if (live && !service.drawsPresenters) throw new ConvexError(`${service.name} can't draw new presenters. Pick one of ours or use a photo.`);
    if (live) await reserve(ctx, ownerId, HEDRA_IMAGE_CENTS);
    const description = args.description.trim();
    const presenterId = await ctx.db.insert("presenters", {
      ownerId,
      kind: "generated",
      name: args.name.trim().slice(0, 40) || "The Contrarian",
      description,
      voiceId: args.voiceId,
      status: "creating",
    });
    if (live) await ctx.scheduler.runAfter(0, internal.clips.draw, { presenterId, description });
    else await ctx.scheduler.runAfter(1500, internal.presenters.standIn, { presenterId });
    return presenterId;
  },
});

/** Demo mode has no image model, so one of our own illustrations fills the seat. */
export const standIn = internalMutation({
  args: { presenterId: v.id("presenters") },
  handler: async (ctx, { presenterId }) => {
    const p = await ctx.db.get("presenters", presenterId);
    if (!p) return;
    const pick = [...(p.description ?? "")].reduce((n, c) => n + c.charCodeAt(0), 0) % PRESETS.length;
    await ctx.db.patch("presenters", presenterId, { status: "ready", standInPreset: PRESETS[pick].id });
  },
});

export const failed = internalMutation({
  args: { presenterId: v.id("presenters"), error: v.string() },
  handler: async (ctx, args) => {
    if (await ctx.db.get("presenters", args.presenterId))
      await ctx.db.patch("presenters", args.presenterId, { status: "failed", error: args.error });
  },
});

/** Removing a presenter deletes the photo itself, not just the entry. */
export const remove = mutation({
  args: { id: v.id("presenters"), ...guest },
  handler: async (ctx, args) => {
    const owner = await requireActor(ctx, args.guestKey);
    const p = await ctx.db.get("presenters", args.id);
    if (!p || p.ownerId !== owner) throw new ConvexError("We couldn't find that presenter.");
    if (p.imageId) await ctx.storage.delete(p.imageId);
    await ctx.db.delete("presenters", p._id);
  },
});
