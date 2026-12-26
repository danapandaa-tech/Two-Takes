import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { format, heat, side } from "./schema";
import { actor, ownDebate, requireActor } from "./lib/identity";
import { debateTurns, dropTurnFiles, moveDebate } from "./lib/flow";
import { beginRender, countPaidStep, ownKey } from "./render";
import { dropFilmKeys } from "./lib/filming";
import { isLive } from "./lib/providers";
import { ensurePresets } from "./presenters";
import { exampleClip } from "../shared/example";
import { normaliseUrl } from "../shared/safety";
import { assignKinds } from "../shared/script";

const guest = { guestKey: v.optional(v.string()) };
const MAX_TAKE = 2000;

function newShareId(): string {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => chars[b % chars.length]).join("");
}

async function presenterView(ctx: QueryCtx, id: Id<"presenters"> | undefined) {
  const p = id ? await ctx.db.get("presenters", id) : null;
  if (!p) return null;
  return {
    _id: p._id,
    kind: p.kind,
    name: p.name,
    presetId: p.presetId ?? p.standInPreset ?? null,
    imageUrl: p.imageId ? await ctx.storage.getUrl(p.imageId) : null,
    voiceId: p.voiceId,
  };
}

/** Everything the player needs. Contains nothing about who owns the debate. */
async function publicView(ctx: QueryCtx, d: Doc<"debates">) {
  const source = d.sourceId ? await ctx.db.get("sources", d.sourceId) : null;
  const turns = await debateTurns(ctx, d._id);
  return {
    _id: d._id,
    shareId: d.shareId,
    title: d.title,
    status: d.status,
    error: d.error ?? null,
    failedAt: d.failedAt ?? null,
    format: d.format ?? null,
    heat: d.heat ?? null,
    hook: d.hook ?? "",
    youLabel: d.youLabel ?? "Your take",
    contrarianLabel: d.contrarianLabel ?? "The other take",
    agree: d.agree ?? "",
    question: d.question ?? "",
    mocked: d.mocked,
    votes: d.votes,
    example: d.example ?? false,
    source: source && {
      title: source.title,
      siteName: source.siteName,
      url: source.url,
      bullets: source.bullets,
      sensitive: source.sensitive,
      mocked: source.mocked,
    },
    you: await presenterView(ctx, d.youPresenterId),
    contrarian: await presenterView(ctx, d.contrarianPresenterId),
    turns: await Promise.all(
      turns.map(async (t) => ({
        _id: t._id,
        index: t.index,
        speaker: t.speaker,
        kind: t.kind,
        text: t.text,
        basis: t.basis,
        status: t.status,
        error: t.error ?? null,
        clipUrl: d.example ? exampleClip(t.index) : t.clipId ? await ctx.storage.getUrl(t.clipId) : null,
        durationMs: t.durationMs ?? null,
        cues: t.cues ?? [],
        captionsFrom: t.captionsFrom ?? null,
      })),
    ),
  };
}

export const mine = query({
  args: guest,
  handler: async (ctx, args) => {
    const owner = await actor(ctx, args.guestKey);
    if (!owner) return [];
    const debates = await ctx.db
      .query("debates")
      .withIndex("by_owner", (q) => q.eq("ownerId", owner))
      .order("desc")
      .take(50);
    return await Promise.all(
      debates.map(async (d) => {
        const turns = await debateTurns(ctx, d._id);
        const source = d.sourceId ? await ctx.db.get("sources", d.sourceId) : null;
        return {
          _id: d._id,
          shareId: d.shareId,
          title: d.title,
          status: d.status,
          error: d.error ?? null,
          format: d.format ?? null,
          heat: d.heat ?? null,
          votes: d.votes,
          siteName: source?.siteName ?? null,
          createdAt: d._creationTime,
          done: turns.filter((t) => t.status === "ready").length,
          total: turns.length,
          you: await presenterView(ctx, d.youPresenterId),
          contrarian: await presenterView(ctx, d.contrarianPresenterId),
        };
      }),
    );
  },
});

export const get = query({
  args: { id: v.string(), ...guest },
  handler: async (ctx, args) => {
    const owner = await actor(ctx, args.guestKey);
    const id = ctx.db.normalizeId("debates", args.id);
    const d = id && (await ctx.db.get("debates", id));
    if (!d || !owner || d.ownerId !== owner) return null;
    return { ...(await publicView(ctx, d)), take: d.take ?? "", positions: d.positions ?? null, styleNotes: d.styleNotes ?? "", ownKeyService: d.ownKeyService ?? null };
  },
});

/** Anyone holding the unguessable link can watch a finished debate. */
export const shared = query({
  args: { shareId: v.string() },
  handler: async (ctx, args) => {
    const d = await ctx.db.query("debates").withIndex("by_share", (q) => q.eq("shareId", args.shareId)).unique();
    return d && d.status === "ready" ? await publicView(ctx, d) : null;
  },
});

export const create = mutation({
  args: { url: v.string(), ...guest },
  handler: async (ctx, args) => {
    const ownerId = await requireActor(ctx, args.guestKey);
    let url: string;
    try {
      url = normaliseUrl(args.url);
    } catch (e) {
      throw new ConvexError((e as Error).message);
    }
    await limitPace(ctx, ownerId);
    const id = await ctx.db.insert("debates", {
      ownerId,
      shareId: newShareId(),
      title: new URL(url).hostname.replace(/^www\./, ""),
      status: "scraping",
      requestedUrl: url,
      mocked: [],
      votes: { you: 0, contrarian: 0 },
      updatedAt: Date.now(),
    });
    await countPaidStep(ctx);
    await ctx.scheduler.runAfter(0, internal.scrape.run, { debateId: id });
    return id;
  },
});

/** Scraping and writing cost credits too, so new debates are paced per person. */
async function limitPace(ctx: MutationCtx, ownerId: string) {
  const recent = await ctx.db
    .query("debates")
    .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
    .order("desc")
    .take(20);
  if (recent.length === 20 && recent[19]._creationTime > Date.now() - 60 * 60 * 1000) {
    throw new ConvexError("That's 20 debates in an hour. Take a breather and come back soon.");
  }
}

export const uploadUrl = mutation({
  args: guest,
  handler: async (ctx, args) => {
    await requireActor(ctx, args.guestKey);
    return await ctx.storage.generateUploadUrl();
  },
});

export const submitRecording = mutation({
  args: { id: v.id("debates"), audioId: v.id("_storage"), ...guest },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    const file = await ctx.db.system.get("_storage", args.audioId);
    if (!file || file.size > 25 * 1024 * 1024) throw new ConvexError("That recording is too large. Keep it under 90 seconds.");
    await moveDebate(ctx, d, "transcribing", { takeAudioId: args.audioId });
    if (d.takeAudioId) await ctx.storage.delete(d.takeAudioId);
    await countPaidStep(ctx);
    await ctx.scheduler.runAfter(0, internal.transcribe.take, { debateId: d._id });
  },
});

export const saveTake = mutation({
  args: { id: v.id("debates"), take: v.string(), ...guest },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    const take = args.take.trim().slice(0, MAX_TAKE);
    if (take.length < 10) throw new ConvexError("Give us at least one full sentence to argue with.");
    // An edited take no longer matches the pair of positions we proposed.
    const positions = d.positions && d.positions.you === take ? d.positions : undefined;
    await moveDebate(ctx, d, "setup", { take, positions });
  },
});

export const pickMySide = mutation({
  args: { id: v.id("debates"), ...guest },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    if (d.status !== "take" && d.status !== "setup") throw new ConvexError("Wait for the source to load first.");
    await countPaidStep(ctx);
    await ctx.scheduler.runAfter(0, internal.llm.proposeSides, { debateId: d._id });
  },
});

export const backTo = mutation({
  args: { id: v.id("debates"), step: v.union(v.literal("take"), v.literal("setup")), ...guest },
  handler: async (ctx, args) => {
    await moveDebate(ctx, await ownDebate(ctx, args.id, args.guestKey), args.step);
  },
});

export const writeScript = mutation({
  args: { id: v.id("debates"), format, heat, styleNotes: v.string(), ...guest },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    if (!d.take) throw new ConvexError("Add your take first.");
    const source = d.sourceId && (await ctx.db.get("sources", d.sourceId));
    if (!source) throw new ConvexError("The source is missing. Start again with the link.");
    await moveDebate(ctx, d, "writing", {
      format: args.format,
      heat: source.sensitive ? "friendly" : args.heat,
      styleNotes: args.styleNotes.trim().slice(0, 300),
    });
    await countPaidStep(ctx);
    await ctx.scheduler.runAfter(0, internal.llm.writeScript, { debateId: d._id });
  },
});

export const editTurn = mutation({
  args: { turnId: v.id("turns"), text: v.string(), ...guest },
  handler: async (ctx, args) => {
    const turn = await ctx.db.get("turns", args.turnId);
    if (!turn) throw new ConvexError("That line is gone.");
    const d = await ownDebate(ctx, turn.debateId, args.guestKey);
    if (d.status !== "script") throw new ConvexError("The script is locked while clips render.");
    const text = args.text.replace(/\s+/g, " ").trim().slice(0, 600);
    if (!text) throw new ConvexError("A turn can't be empty. Remove it instead.");
    if (text !== turn.text) await ctx.db.patch("turns", turn._id, { text, basis: "opinion", status: "draft", clipKey: undefined });
  },
});

export const removeTurn = mutation({
  args: { turnId: v.id("turns"), ...guest },
  handler: async (ctx, args) => {
    const turn = await ctx.db.get("turns", args.turnId);
    if (!turn) return;
    const d = await ownDebate(ctx, turn.debateId, args.guestKey);
    if (d.status !== "script") throw new ConvexError("The script is locked while clips render.");
    const left = (await debateTurns(ctx, d._id)).filter((t) => t._id !== turn._id);
    if (left.length < 2) throw new ConvexError("A debate needs at least two turns.");
    await dropTurnFiles(ctx, turn);
    await ctx.db.delete("turns", turn._id);
    const kinds = assignKinds(left);
    for (const [i, t] of left.entries()) await ctx.db.patch("turns", t._id, { index: i, kind: kinds[i].kind });
  },
});

export const cast = mutation({
  args: { id: v.id("debates"), side, presenterId: v.id("presenters"), ...guest },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    if (d.status !== "script") throw new ConvexError("Presenters are locked while clips render.");
    const p = await ctx.db.get("presenters", args.presenterId);
    if (!p || (p.ownerId && p.ownerId !== d.ownerId)) throw new ConvexError("We couldn't find that presenter.");
    await ctx.db.patch("debates", d._id, {
      [args.side === "you" ? "youPresenterId" : "contrarianPresenterId"]: p._id,
      updatedAt: Date.now(),
    });
  },
});

/** Same link, new argument: swap the sides or turn up the heat. */
export const rematch = mutation({
  args: { id: v.id("debates"), swap: v.boolean(), heat: v.optional(heat), ...guest },
  handler: async (ctx, args) => {
    const old = await ownDebate(ctx, args.id, args.guestKey);
    if (!old.sourceId || !old.take || !old.format || !old.heat) throw new ConvexError("Finish this debate first.");
    await limitPace(ctx, old.ownerId);
    const source = await ctx.db.get("sources", old.sourceId);
    const turns = await debateTurns(ctx, old._id);
    const other =
      old.positions?.contrarian ?? turns.filter((t) => t.speaker === "contrarian").map((t) => t.text).join(" ");
    const id = await ctx.db.insert("debates", {
      ownerId: old.ownerId,
      shareId: newShareId(),
      title: old.title,
      status: "writing",
      requestedUrl: old.requestedUrl,
      sourceId: old.sourceId,
      take: args.swap ? other.slice(0, MAX_TAKE) : old.take,
      positions: args.swap ? { you: other.slice(0, MAX_TAKE), contrarian: old.take } : old.positions,
      format: old.format,
      heat: source?.sensitive ? "friendly" : (args.heat ?? old.heat),
      styleNotes: old.styleNotes,
      youPresenterId: old.youPresenterId,
      contrarianPresenterId: old.contrarianPresenterId,
      mocked: old.mocked.filter((p) => p === "firecrawl"),
      votes: { you: 0, contrarian: 0 },
      rematchOf: old._id,
      updatedAt: Date.now(),
    });
    await countPaidStep(ctx);
    await ctx.scheduler.runAfter(0, internal.llm.writeScript, { debateId: id });
    return id;
  },
});

export const retry = mutation({
  args: { id: v.id("debates"), ownKey: v.optional(ownKey), ...guest },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    if (d.status !== "failed") return;
    switch (d.failedAt) {
      case "scraping":
        await moveDebate(ctx, d, "scraping");
        await countPaidStep(ctx);
        await ctx.scheduler.runAfter(0, internal.scrape.run, { debateId: d._id });
        return;
      case "transcribing":
        await moveDebate(ctx, d, "transcribing");
        await countPaidStep(ctx);
        await ctx.scheduler.runAfter(0, internal.transcribe.take, { debateId: d._id });
        return;
      case "writing":
        await moveDebate(ctx, d, "writing");
        await countPaidStep(ctx);
        await ctx.scheduler.runAfter(0, internal.llm.writeScript, { debateId: d._id });
        return;
      default:
        // Their key was deleted when filming stopped. Without it, only a debate with nothing
        // filmed yet may switch to the free demo: the app's own credit never takes over.
        if (d.ownKeyService && !args.ownKey) {
          const paid = (await debateTurns(ctx, d._id)).some((t) => t.status === "ready");
          if (paid || isLive("clips")) throw new ConvexError("Paste your key again to film the rest.");
        }
        await beginRender(ctx, d, args.ownKey);
    }
  },
});

export const remove = mutation({
  args: { id: v.id("debates"), ...guest },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    for (const turn of await debateTurns(ctx, d._id)) {
      await dropTurnFiles(ctx, turn);
      for (const job of await ctx.db.query("jobs").withIndex("by_turn", (q) => q.eq("turnId", turn._id)).take(50))
        await ctx.db.delete("jobs", job._id);
      await ctx.db.delete("turns", turn._id);
    }
    if (d.takeAudioId) await ctx.storage.delete(d.takeAudioId);
    await dropFilmKeys(ctx, d._id);
    await ctx.db.delete("debates", d._id);
    await ctx.scheduler.runAfter(0, internal.debates.sweepVotes, { debateId: d._id });
  },
});
export const sweepVotes = internalMutation({
  args: { debateId: v.id("debates") },
  handler: async (ctx, args) => {
    const batch = await ctx.db.query("votes").withIndex("by_debate_voter", (q) => q.eq("debateId", args.debateId)).take(200);
    for (const vote of batch) await ctx.db.delete("votes", vote._id);
    if (batch.length === 200) await ctx.scheduler.runAfter(0, internal.debates.sweepVotes, args);
  },
});

/** Sensible first casting: a preset for you, a different one with a different voice for the other side. */
export async function defaultCast(ctx: MutationCtx, d: Doc<"debates">) {
  await ensurePresets(ctx);
  const presets = await ctx.db.query("presenters").withIndex("by_preset", (q) => q.gt("presetId", "")).take(10);
  const find = (id: string) => presets.find((p) => p.presetId === id)?._id;
  return {
    youPresenterId: d.youPresenterId ?? find("juno"),
    contrarianPresenterId: d.contrarianPresenterId ?? find("rafferty"),
  };
}
