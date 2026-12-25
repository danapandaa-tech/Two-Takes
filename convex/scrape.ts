"use node";
import Firecrawl from "@mendable/firecrawl-js";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { isLive } from "./lib/providers";
import { UserFacingError, friendly, step } from "./lib/sentry";
import { summarise } from "./lib/writer";
import { DEMO_SOURCE } from "../shared/demo";
import { looksSensitive } from "../shared/safety";

const MAX_MARKDOWN = 60_000;

export const run = internalAction({
  args: { debateId: v.id("debates") },
  handler: async (ctx, { debateId }) => {
    const data = await ctx.runQuery(internal.pipeline.load, { debateId });
    if (!data) return;
    const { requestedUrl } = data.debate;
    try {
      const page = await step("scrape", { live: isLive("firecrawl"), host: new URL(requestedUrl).hostname }, async () => {
        if (!isLive("firecrawl")) {
          await new Promise((r) => setTimeout(r, 1200));
          return { ...DEMO_SOURCE, sensitive: false, mocked: true };
        }
        const firecrawl = new Firecrawl({ apiKey: process.env.FIRECRAWL_API_KEY! });
        const doc = await firecrawl.scrape(requestedUrl, {
          formats: ["markdown"],
          onlyMainContent: true,
          timeout: 45_000,
        });
        const markdown = (doc.markdown ?? "").trim();
        if (markdown.length < 300) {
          throw new UserFacingError("There wasn't enough readable text on that page. Try another link, or a version without a paywall.");
        }
        const url = doc.metadata?.sourceURL ?? requestedUrl;
        const title = (doc.metadata?.title ?? new URL(url).hostname).trim().slice(0, 200);
        const notes = await summarise(title, markdown.slice(0, MAX_MARKDOWN));
        return {
          url,
          title,
          siteName: String(doc.metadata?.ogSiteName ?? new URL(url).hostname.replace(/^www\./, "")).slice(0, 80),
          markdown: markdown.slice(0, MAX_MARKDOWN),
          bullets: notes.bullets,
          sensitive: notes.sensitive || looksSensitive(title, markdown),
          mocked: false,
        };
      });
      await ctx.runMutation(internal.pipeline.sourceReady, { debateId, ...page });
    } catch (error) {
      console.error("scrape failed", error);
      await ctx.runMutation(internal.pipeline.fail, {
        debateId,
        at: "scraping",
        error: friendly(error, "We couldn't read that page. Some sites block readers. Retry, or try another link."),
      });
    }
  },
});
