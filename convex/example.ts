import { mutation } from "./_generated/server";
import { ensurePresets } from "./presenters";
import { DEMO_TAKE } from "../shared/demo";
import { EXAMPLE, EXAMPLE_SHARE_ID } from "../shared/example";

/** First visit to a fresh deployment: create the presets and the example debate people vote on. */
export const ensure = mutation({
  args: {},
  handler: async (ctx) => {
    await ensurePresets(ctx);
    const existing = await ctx.db.query("debates").withIndex("by_share", (q) => q.eq("shareId", EXAMPLE_SHARE_ID)).first();
    if (existing) return;
    const preset = async (id: string) =>
      (await ctx.db.query("presenters").withIndex("by_preset", (q) => q.eq("presetId", id)).first())?._id;
    const { source, turns } = EXAMPLE;
    const sourceId = await ctx.db.insert("sources", {
      ownerId: "example", requestedUrl: source.url, url: source.url, title: source.title, siteName: source.siteName,
      markdown: source.markdown, bullets: source.bullets, sensitive: false, mocked: true,
    });
    const debateId = await ctx.db.insert("debates", {
      ownerId: "example", shareId: EXAMPLE_SHARE_ID, example: true, status: "ready", requestedUrl: source.url, sourceId,
      title: EXAMPLE.title, take: DEMO_TAKE, format: EXAMPLE.format, heat: EXAMPLE.heat, hook: EXAMPLE.hook,
      youLabel: EXAMPLE.youLabel, contrarianLabel: EXAMPLE.contrarianLabel, agree: EXAMPLE.agree, question: EXAMPLE.question,
      youPresenterId: await preset(EXAMPLE.you), contrarianPresenterId: await preset(EXAMPLE.contrarian),
      mocked: ["firecrawl", "llm", "clips"], votes: { you: 0, contrarian: 0 }, updatedAt: Date.now(),
    });
    for (const { index, speaker, kind, text, basis, durationMs, cues } of turns) {
      await ctx.db.insert("turns", {
        debateId, index, speaker, kind, text, basis, durationMs, cues, status: "ready", captionsFrom: "estimate",
      });
    }
  },
});
