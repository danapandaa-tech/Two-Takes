"use node";
import { AssemblyAI } from "assemblyai";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { isLive } from "./lib/providers";
import { UserFacingError, friendly, step } from "./lib/sentry";
import { DEMO_TAKE } from "../shared/demo";
import { buildCues, estimateWords, type Cue } from "../shared/captions";

async function transcribe(audio: Blob) {
  const client = new AssemblyAI({ apiKey: process.env.ASSEMBLYAI_API_KEY! });
  const result = await client.transcripts.transcribe({
    audio: Buffer.from(await audio.arrayBuffer()),
    speech_models: ["assemblyai-stt-3-7"],
    language_detection: true,
    disfluencies: false,
  });
  if (result.status === "error") throw new Error(result.error ?? "AssemblyAI could not transcribe this audio");
  return result;
}

/** The person's spoken take, turned into text they can edit. */
export const take = internalAction({
  args: { debateId: v.id("debates") },
  handler: async (ctx, { debateId }) => {
    const data = await ctx.runQuery(internal.pipeline.load, { debateId });
    if (!data?.debate.takeAudioId) return;
    const live = isLive("assemblyai");
    try {
      const text = await step("transcribe", { live, purpose: "take" }, async () => {
        if (!live) {
          await new Promise((r) => setTimeout(r, 1200));
          return DEMO_TAKE;
        }
        const audio = await ctx.storage.get(data.debate.takeAudioId!);
        if (!audio) throw new UserFacingError("The recording is missing. Please record it again.");
        const words = (await transcribe(audio)).text?.trim() ?? "";
        if (words.length < 10) throw new UserFacingError("We couldn't hear any words. Check your microphone, or type your take.");
        return words;
      });
      await ctx.runMutation(internal.pipeline.takeReady, { debateId, take: text.slice(0, 2000), mocked: !live });
    } catch (error) {
      console.error("transcribe failed", error);
      await ctx.runMutation(internal.pipeline.fail, {
        debateId,
        at: "transcribing",
        error: friendly(error, "We couldn't transcribe that. Retry, or type your take instead."),
      });
    }
  },
});

/** Word timings for a presenter's line, so captions land with the voice. */
export const captions = internalAction({
  args: { turnId: v.id("turns"), clipKey: v.string(), fileId: v.id("_storage"), text: v.string(), durationMs: v.number() },
  handler: async (ctx, args) => {
    let cues: Cue[] = buildCues(estimateWords(args.text, args.durationMs));
    let from: "assemblyai" | "estimate" = "estimate";
    if (isLive("assemblyai")) {
      try {
        const words = await step("transcribe", { live: true, purpose: "captions" }, async () => {
          const audio = await ctx.storage.get(args.fileId);
          return audio ? ((await transcribe(audio)).words ?? []) : [];
        });
        if (words.length > 0) {
          cues = buildCues(words.map(({ text, start, end }) => ({ text, start, end })));
          from = "assemblyai";
        }
      } catch (error) {
        // Estimated captions are still captions. Don't sink a paid clip over timing.
        console.error("caption timing failed, using the estimate", error);
      }
    }
    await ctx.runMutation(internal.render.captionsReady, { turnId: args.turnId, clipKey: args.clipKey, cues, from });
  },
});
