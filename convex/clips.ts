"use node";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import { clipMaker } from "./lib/clips";
import type { Filming } from "./lib/filming";
import { clipService } from "./lib/providers";
import { ClipError, download, type Media } from "./lib/clips/types";
import { report, step } from "./lib/sentry";
import { describesRealPerson } from "./lib/writer";
import { PRESET_IMAGES } from "./presetImages";
import { CLIP_SERVICES, type ClipService } from "../shared/formats";
import { PRESENTER_RULE } from "../shared/safety";

const turnArgs = { turnId: v.id("turns"), clipKey: v.string(), attempt: v.number(), waits: v.optional(v.number()) };
const unpack = (e: unknown) =>
  e instanceof ClipError ? { code: e.code, retryable: e.retryable } : { code: "UNAVAILABLE", retryable: true };

/** Error codes, in words a person can act on. */
function explain(code: string, service: ClipService, own = false): string {
  const { name, keys } = CLIP_SERVICES[service];
  switch (code) {
    case "KEY_GONE": return `Your ${name} key had already been cleared. Paste it again to carry on.`;
    case "INSUFFICIENT_BALANCE": return `${own ? "Your" : "The"} ${name} API account is out of credit. Top it up, then retry.`;
    case "MODERATION_FAILED": return `${name}'s safety check turned this one down. Try different words or another presenter.`;
    case "UNAUTHORIZED":
    case "PERMISSION_DENIED": return own ? `${name} didn't accept your API key. Check it, then paste it again.` : `${name} refused the API key. Check ${keys[0]}.`;
    case "RESOURCE_EXHAUSTED": return `${name} is busy right now. Give it a minute, then retry.`;
    case "LOCAL_BACKEND": return `${name} can't reach files on this computer. Use a Convex cloud deployment to film real clips.`;
    case "MEDIA_UNREACHABLE": return `${name} couldn't fetch the picture or the voice. Retry usually fixes it.`;
    case "VOICE_UNAUTHORIZED": return "AssemblyAI refused the API key for this voice. Check ASSEMBLYAI_API_KEY.";
    case "VOICE_BALANCE": return "The AssemblyAI account is out of credit. Top it up, then retry.";
    case "VOICE_BUSY": return "AssemblyAI is busy right now. Give it a minute, then retry.";
    case "VOICE_FAILED": return "AssemblyAI couldn't speak this line. Retry usually fixes it.";
    case "NOTHING_TO_SAY": return "There are no words to say in this line. Rewrite it, then try again.";
    default: return `${name} couldn't finish this clip. Retry usually fixes it.`;
  }
}

/** The film service for one clip, on whichever key is paying for it. */
function makerFor({ service, own, key }: Filming) {
  if (own && !key) throw new ClipError("The visitor's key is no longer here", "KEY_GONE", false);
  return clipMaker(service, own ? key! : undefined);
}

/** Step 1 of a clip: the line, spoken in this presenter's voice. */
export const speak = internalAction({
  args: turnArgs,
  handler: async (ctx, { waits, ...args }) => {
    const data = await ctx.runQuery(internal.render.turnContext, { turnId: args.turnId, clipKey: args.clipKey });
    if (!data) return;
    if (data.turn.audioId) {
      // The voice survived an earlier attempt, so go straight to camera.
      await ctx.scheduler.runAfter(0, internal.clips.film, { ...args, attempt: 1 });
      return;
    }
    const { service, own } = data.filming;
    try {
      const maker = makerFor(data.filming);
      const voice = await step(`${service}_generation`, { stage: "voice", model: maker.models().voice, own_key: own, attempt: args.attempt }, () =>
        maker.startVoice({ text: data.turn.text, voiceId: data.voiceId, heat: data.heat }),
      );
      const job = { kind: "voice" as const, service, own, ...args };
      if ("jobId" in voice) {
        await ctx.runMutation(internal.render.jobStarted, { ...job, externalId: voice.jobId });
        return;
      }
      const audioId = await ctx.storage.store(voice.audio);
      const jobId = await ctx.runMutation(internal.render.jobStarted, { ...job, externalId: "instant", instant: true });
      await ctx.runMutation(internal.render.voiceReady, { jobId, audioId, durationMs: voice.durationMs });
    } catch (error) {
      await refused(ctx, "voice", args, error, data.filming, waits);
    }
  },
});

/** Step 2: the presenter's portrait, performing that audio. */
export const film = internalAction({
  args: turnArgs,
  handler: async (ctx, { waits, ...args }) => {
    const data = await ctx.runQuery(internal.render.turnContext, { turnId: args.turnId, clipKey: args.clipKey });
    if (!data?.turn.audioId) return;
    const { service, own } = data.filming;
    try {
      const maker = makerFor(data.filming);
      const externalId = await step(`${service}_generation`, { stage: "video", model: maker.models().video, own_key: own, attempt: args.attempt }, () =>
        maker.startVideo({ portrait: portraitOf(ctx, data.presenter), audio: stored(ctx, data.turn.audioId!), heat: data.heat }),
      );
      await ctx.runMutation(internal.render.jobStarted, { kind: "video", externalId, service, own, ...args });
    } catch (error) {
      await refused(ctx, "video", args, error, data.filming, waits);
    }
  },
});

/** Follow a job until it ends, then bring its file into Convex storage. */
export const poll = internalAction({
  args: { jobId: v.id("jobs") },
  handler: async (ctx, { jobId }) => {
    const found = await ctx.runQuery(internal.render.jobContext, { jobId });
    if (!found || found.job.status !== "running") return;
    const { job, key } = found;
    // Ask whoever took the job, even if the app has since switched service.
    const service = job.service ?? "hedra", own = job.own ?? false;
    try {
      const now = await makerFor({ service, own, key }).check(job.externalId);
      if (now.state === "running") {
        await ctx.runMutation(internal.render.jobWaiting, { jobId, progress: now.progress });
        return;
      }
      if (now.state === "failed") {
        await report(`${service}_generation`, `${job.kind} job failed: ${now.code}`, { code: now.code, kind: job.kind, attempt: job.attempt });
        await ctx.runMutation(internal.render.jobFailed, { jobId, error: explain(now.code, service, own), retryable: now.retryable });
        return;
      }
      const storageId = await step(
        `${service}_generation`,
        { stage: `${job.kind}_ready`, waited_seconds: Math.round((Date.now() - job._creationTime) / 1000), polls: job.polls },
        async () => await ctx.storage.store(await download(now.url)),
      );
      const { durationMs } = now;
      if (job.kind === "voice") await ctx.runMutation(internal.render.voiceReady, { jobId, audioId: storageId, durationMs });
      else if (job.kind === "video") await ctx.runMutation(internal.render.clipReady, { jobId, clipId: storageId, durationMs });
      else await ctx.runMutation(internal.render.imageReady, { jobId, imageId: storageId });
    } catch (error) {
      const { code, retryable } = unpack(error);
      console.error("clip poll failed", code, error);
      // A dropped connection says nothing about the job itself: keep following it.
      if (retryable) await ctx.runMutation(internal.render.jobWaiting, { jobId });
      else await ctx.runMutation(internal.render.jobFailed, { jobId, error: explain(code, service, own), retryable: false });
    }
  },
});

/** Invent an original presenter from a written description. */
export const draw = internalAction({
  args: { presenterId: v.id("presenters"), description: v.string() },
  handler: async (ctx, { presenterId, description }) => {
    const service = clipService(), maker = clipMaker(service);
    try {
      if (!maker.startImage) throw new ClipError("This service can't draw presenters", "UNSUPPORTED", false);
      if (await describesRealPerson(description)) {
        await ctx.runMutation(internal.presenters.failed, { presenterId, error: PRESENTER_RULE });
        return;
      }
      const externalId = await step(`${service}_generation`, { stage: "image", model: maker.models().image ?? "" }, () =>
        maker.startImage!({ description, key: `${presenterId}-image` }),
      );
      await ctx.runMutation(internal.render.jobStarted, { kind: "image", externalId, service, presenterId, attempt: 1 });
    } catch (error) {
      console.error("presenter image failed", error);
      await ctx.runMutation(internal.presenters.failed, { presenterId, error: explain(unpack(error).code, service) });
    }
  },
});

async function refused(
  ctx: ActionCtx, kind: "voice" | "video", args: { turnId: Id<"turns">; clipKey: string; attempt: number }, error: unknown,
  { service, own }: Filming, waits = 0,
) {
  const { code, retryable } = unpack(error);
  console.error(`${kind} submit failed`, code, error);
  await ctx.runMutation(internal.render.submitFailed, { ...args, kind, error: explain(code, service, own), retryable, busy: BUSY.has(code), waits });
}

/** The service refused because of how much is running, so no job started. */
const BUSY = new Set(["RESOURCE_EXHAUSTED", "VOICE_BUSY"]);

const missing = () => new ClipError("Missing audio or portrait", "NOT_FOUND", false);
function stored(ctx: ActionCtx, id: Id<"_storage">): Media {
  return {
    async blob() { return (await ctx.storage.get(id)) ?? raise(missing()); },
    async url() { return (await ctx.storage.getUrl(id)) ?? raise(missing()); },
  };
}
function raise(error: Error): never { throw error; }

function portraitOf(ctx: ActionCtx, p: { imageId: Id<"_storage"> | null; presetId: string | null }): Media {
  if (p.imageId) return stored(ctx, p.imageId);
  const blob = async () => {
    const data = p.presetId ? PRESET_IMAGES[p.presetId] : undefined;
    return data ? new Blob([Buffer.from(data, "base64")], { type: "image/jpeg" }) : raise(missing());
  };
  return {
    blob,
    /** Presets live in the code, so lend the service a copy for an hour. */
    async url() {
      const id = await ctx.storage.store(await blob());
      await ctx.scheduler.runAfter(3_600_000, internal.render.discard, { fileId: id });
      return (await ctx.storage.getUrl(id)) ?? raise(missing());
    },
  };
}
