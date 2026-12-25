import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery } from "./_generated/server";
import { basis, debateStatus, side, turnKind } from "./schema";
import { debateTurns, dropTurnFiles, moveDebate } from "./lib/flow";
import { defaultCast } from "./debates";

export const load = internalQuery({
  args: { debateId: v.id("debates") },
  handler: async (ctx, args) => {
    const debate = await ctx.db.get("debates", args.debateId);
    if (!debate) return null;
    return { debate, source: debate.sourceId ? await ctx.db.get("sources", debate.sourceId) : null };
  },
});

const withMock = (list: Doc<"debates">["mocked"], p: (typeof list)[number], mocked: boolean) =>
  mocked ? [...new Set([...list, p])] : list.filter((x) => x !== p);

export const sourceReady = internalMutation({
  args: {
    debateId: v.id("debates"),
    url: v.string(),
    title: v.string(),
    siteName: v.string(),
    markdown: v.string(),
    bullets: v.array(v.string()),
    sensitive: v.boolean(),
    mocked: v.boolean(),
  },
  handler: async (ctx, { debateId, ...source }) => {
    const d = await ctx.db.get("debates", debateId);
    if (!d || d.status !== "scraping") return;
    const sourceId = await ctx.db.insert("sources", { ownerId: d.ownerId, requestedUrl: d.requestedUrl, ...source });
    await moveDebate(ctx, d, "take", {
      sourceId,
      title: source.title.slice(0, 120),
      mocked: withMock(d.mocked, "firecrawl", source.mocked),
    });
  },
});

export const takeReady = internalMutation({
  args: { debateId: v.id("debates"), take: v.string(), mocked: v.boolean() },
  handler: async (ctx, args) => {
    const d = await ctx.db.get("debates", args.debateId);
    if (!d || d.status !== "transcribing") return;
    await moveDebate(ctx, d, "take", { take: args.take, positions: undefined, mocked: withMock(d.mocked, "assemblyai", args.mocked) });
  },
});

export const sidesReady = internalMutation({
  args: { debateId: v.id("debates"), you: v.string(), contrarian: v.string(), mocked: v.boolean() },
  handler: async (ctx, args) => {
    const d = await ctx.db.get("debates", args.debateId);
    if (!d || (d.status !== "take" && d.status !== "setup")) return;
    await ctx.db.patch("debates", d._id, {
      take: args.you,
      positions: { you: args.you, contrarian: args.contrarian },
      mocked: withMock(d.mocked, "llm", args.mocked),
      error: undefined,
      updatedAt: Date.now(),
    });
  },
});

/** A problem that leaves the person where they are, with a message. */
export const note = internalMutation({
  args: { debateId: v.id("debates"), error: v.string() },
  handler: async (ctx, args) => {
    if (await ctx.db.get("debates", args.debateId)) await ctx.db.patch("debates", args.debateId, { error: args.error });
  },
});

export const scriptReady = internalMutation({
  args: {
    debateId: v.id("debates"),
    mocked: v.boolean(),
    script: v.object({
      title: v.string(),
      hook: v.string(),
      youLabel: v.string(),
      contrarianLabel: v.string(),
      agree: v.string(),
      question: v.string(),
      turns: v.array(v.object({ speaker: side, kind: turnKind, text: v.string(), basis })),
    }),
  },
  handler: async (ctx, { debateId, mocked, script }) => {
    const d = await ctx.db.get("debates", debateId);
    if (!d || d.status !== "writing") return;
    for (const old of await debateTurns(ctx, debateId)) {
      await dropTurnFiles(ctx, old);
      await ctx.db.delete("turns", old._id);
    }
    const { turns, ...rest } = script;
    for (const [index, turn] of turns.entries()) {
      await ctx.db.insert("turns", { debateId, index, status: "draft", ...turn });
    }
    await moveDebate(ctx, d, "script", { ...rest, ...(await defaultCast(ctx, d)), mocked: withMock(d.mocked, "llm", mocked) });
  },
});

export const fail = internalMutation({
  args: { debateId: v.id("debates"), at: debateStatus, error: v.string() },
  handler: async (ctx, args) => {
    const d = await ctx.db.get("debates", args.debateId);
    if (!d || d.status !== args.at) return;
    await moveDebate(ctx, d, "failed", { failedAt: args.at, error: args.error });
  },
});

/** If an action dies without reporting back, don't leave the person watching a spinner. */
export const rescueStuck = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const limits = { scraping: 5, transcribing: 8, writing: 8, rendering: 40 } as const;
    for (const status of Object.keys(limits) as (keyof typeof limits)[]) {
      const stuck = await ctx.db
        .query("debates")
        .withIndex("by_status", (q) => q.eq("status", status).lt("updatedAt", now - limits[status] * 60_000))
        .take(25);
      for (const d of stuck) {
        if (status === "rendering") {
          for (const t of await debateTurns(ctx, d._id)) {
            if (t.status !== "ready") await ctx.db.patch("turns", t._id, { status: "failed", error: "This clip took too long." });
          }
        }
        await moveDebate(ctx, d, "failed", { failedAt: status, error: "This step took too long. Retry picks up where it stopped." });
      }
    }
  },
});
