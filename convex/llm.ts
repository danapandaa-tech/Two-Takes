"use node";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { isLive } from "./lib/providers";
import { friendly, step } from "./lib/sentry";
import { proposeSides as propose, writeDebate } from "./lib/writer";
import { DEMO_POSITIONS, DEMO_SOURCE, demoScript, templateScript } from "../shared/demo";

export const proposeSides = internalAction({
  args: { debateId: v.id("debates") },
  handler: async (ctx, { debateId }) => {
    const data = await ctx.runQuery(internal.pipeline.load, { debateId });
    if (!data?.source) return;
    const live = isLive("llm");
    try {
      const sides = await step("script", { live, purpose: "sides" }, async () => {
        if (live) return await propose(data.source!.title, data.source!.markdown);
        await new Promise((r) => setTimeout(r, 900));
        if (data.source!.url === DEMO_SOURCE.url) return DEMO_POSITIONS;
        return {
          you: `I think "${data.source!.title.slice(0, 80)}" gets the big picture right.`,
          contrarian: "I think it leaves out the most important part.",
        };
      });
      await ctx.runMutation(internal.pipeline.sidesReady, { debateId, ...sides, mocked: !live });
    } catch (error) {
      console.error("proposing sides failed", error);
      await ctx.runMutation(internal.pipeline.note, { debateId, error: friendly(error, "We couldn't come up with sides. Try again, or type your own take.") });
    }
  },
});

export const writeScript = internalAction({
  args: { debateId: v.id("debates") },
  handler: async (ctx, { debateId }) => {
    const data = await ctx.runQuery(internal.pipeline.load, { debateId });
    if (!data?.source) return;
    const { debate, source } = data;
    const live = isLive("llm");
    const format = debate.format ?? "short";
    const heat = debate.heat ?? "spirited";
    try {
      const script = await step("script", { live, format, heat }, async () => {
        if (live) {
          return await writeDebate({
            title: source.title,
            markdown: source.markdown,
            take: debate.take!,
            contrarianPosition: debate.positions?.contrarian,
            format,
            heat,
            styleNotes: debate.styleNotes ?? "",
          });
        }
        await new Promise((r) => setTimeout(r, 1500));
        return source.url === DEMO_SOURCE.url
          ? demoScript(format, debate.take!)
          : templateScript({ format, heat, title: source.title, siteName: source.siteName, bullets: source.bullets, take: debate.take! });
      });
      await ctx.runMutation(internal.pipeline.scriptReady, { debateId, script, mocked: !live });
    } catch (error) {
      console.error("script failed", error);
      await ctx.runMutation(internal.pipeline.fail, {
        debateId,
        at: "writing",
        error: friendly(error, "The writer got stuck. Retry usually fixes it."),
      });
    }
  },
});
