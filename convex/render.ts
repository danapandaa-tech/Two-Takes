import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, type MutationCtx } from "./_generated/server";
import { clipServiceName, cue } from "./schema";
import { checkOwnKey, dropFilmKeys, filmingOf, ownKeyFor, type OwnKey } from "./lib/filming";
import { ownDebate } from "./lib/identity";
import { debateTurns, moveDebate, settle } from "./lib/flow";
import { dailyCapCents, dailyStepCap, isLive, personCapCents, videoModel } from "./lib/providers";
import { buildCues, estimateWords } from "../shared/captions";
import { FORMATS, estimateRenderCents, estimateTurnSeconds } from "../shared/formats";
import { BUSY_WAIT_MS, MAX_ATTEMPTS, MAX_BUSY_WAITS, MAX_POLLS, pollDelayMs } from "../shared/pipeline";
import { distinctVoice } from "../shared/presenters";

/** A visitor's own key, to film on their account instead of the app's. */
export const ownKey = v.object({ service: clipServiceName, key: v.string() });

export const start = mutation({
  args: { id: v.id("debates"), ownKey: v.optional(ownKey), guestKey: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const d = await ownDebate(ctx, args.id, args.guestKey);
    // A finished demo can still be filmed for real.
    const redo = d.status === "ready" && args.ownKey !== undefined && d.mocked.includes("clips");
    if (d.status !== "script" && !redo) throw new ConvexError("The script isn't ready to render yet.");
    await beginRender(ctx, d, args.ownKey);
  },
});

/** Reserve estimated spend up front, so ten people pressing Render at once can't overshoot. */
export async function reserve(ctx: MutationCtx, ownerId: string, cents: number) {
  if (cents <= 0) return;
  const day = new Date().toISOString().slice(0, 10);
  for (const [scope, cap, message] of [
    ["all", dailyCapCents(), "Two Takes has hit its rendering budget for today. Your script is saved, so come back tomorrow."],
    [ownerId, personCapCents(), "You've used today's rendering budget. Your script is saved, so come back tomorrow or try a Lightning round."],
  ] as const) {
    const row = await ctx.db.query("spend").withIndex("by_day_scope", (q) => q.eq("day", day).eq("scope", scope)).unique();
    const total = (row?.cents ?? 0) + cents;
    if (total > cap) throw new ConvexError(message);
    if (row) await ctx.db.patch("spend", row._id, { cents: total });
    else await ctx.db.insert("spend", { day, scope, cents: total });
  }
}

/** Reading, transcribing and writing cost a little each, so the whole app shares a daily allowance. */
export async function countPaidStep(ctx: MutationCtx, steps = 1) {
  const day = new Date().toISOString().slice(0, 10);
  const row = await ctx.db.query("spend").withIndex("by_day_scope", (q) => q.eq("day", day).eq("scope", "steps")).unique();
  const count = (row?.cents ?? 0) + steps;
  const left = dailyStepCap() - (count - steps);
  if (steps > 1 && left > 0 && left < steps) {
    throw new ConvexError(`Filming this takes ${steps} steps of a daily allowance everyone shares, and ${left} are left today. Your script is saved, so come back tomorrow or trim it.`);
  }
  if (count > dailyStepCap()) throw new ConvexError("Two Takes has used up today's AI allowance. You can still watch and vote, or come back tomorrow.");
  if (row) await ctx.db.patch("spend", row._id, { cents: count });
  else await ctx.db.insert("spend", { day, scope: "steps", cents: count });
}

export async function beginRender(ctx: MutationCtx, d: Doc<"debates">, given?: OwnKey) {
  const own = given && checkOwnKey(given);
  const live = own !== undefined || isLive("clips");
  if (live && !own && d.format && FORMATS[d.format].ownKeyOnly) {
    throw new ConvexError(`A ${FORMATS[d.format].label} films on your own VEED or Hedra key. Add your key to film it.`);
  }
  const model = videoModel(own?.service);
  const you = d.youPresenterId && (await ctx.db.get("presenters", d.youPresenterId));
  const other = d.contrarianPresenterId && (await ctx.db.get("presenters", d.contrarianPresenterId));
  if (!you || !other) throw new ConvexError("Pick both presenters first.");
  for (const p of [you, other]) {
    if (p.status !== "ready") throw new ConvexError(`${p.name} isn't ready yet. Give it a moment.`);
    if (p.kind === "upload" && !p.consentAt) throw new ConvexError("Uploaded photos need your permission tick first.");
  }
  const voices = { you: you.voiceId, contrarian: distinctVoice(other.voiceId, you.voiceId) };

  const todo: { turn: Doc<"turns">; clipKey: string }[] = [];
  for (const turn of await debateTurns(ctx, d._id)) {
    const p = turn.speaker === "you" ? you : other;
    const clipKey = [live ? model : "demo", p._id, p.imageId ?? "", voices[turn.speaker], turn.text].join("|");
    if (turn.status === "ready" && turn.clipKey === clipKey) continue;
    // A rematch or an identical line elsewhere may already have this exact clip.
    const same = live
      ? (await ctx.db.query("turns").withIndex("by_clip_key", (q) => q.eq("clipKey", clipKey)).take(5)).find(
          (t) => t.status === "ready" && t.clipId,
        )
      : undefined;
    if (same) {
      const { audioId, clipId, durationMs, cues, captionsFrom } = same;
      await ctx.db.patch("turns", turn._id, { clipKey, audioId, clipId, durationMs, cues, captionsFrom, status: "ready", error: undefined });
      continue;
    }
    const keepVoice = turn.clipKey === clipKey && turn.audioId !== undefined;
    await ctx.db.patch("turns", turn._id, {
      clipKey,
      status: "queued",
      error: undefined,
      clipId: undefined,
      ...(keepVoice ? {} : { audioId: undefined, cues: undefined, durationMs: undefined, captionsFrom: undefined }),
    });
    todo.push({ turn, clipKey });
  }

  await dropFilmKeys(ctx, d._id);
  if (own) {
    // Their account pays for the film, so our budget doesn't apply. The voices and caption
    // timings still run on our AssemblyAI key, so those count towards the day's allowance.
    if (todo.length > 0) {
      await countPaidStep(ctx, todo.length);
      await ctx.db.insert("filmKeys", { debateId: d._id, ...own });
    }
  } else if (live) await reserve(ctx, d.ownerId, estimateRenderCents(todo.map((t) => t.turn.text), model));
  await moveDebate(ctx, d, "rendering", {
    mocked: [...d.mocked.filter((p) => p !== "clips" && p !== "hedra"), ...(live ? [] : ["clips" as const])],
    ownKeyService: own?.service,
    faceConsentAt: you.consentAt ?? other.consentAt,
  });
  for (const [i, { turn, clipKey }] of todo.entries()) {
    if (live) {
      await ctx.scheduler.runAfter(i * 400, internal.clips.speak, { turnId: turn._id, clipKey, attempt: 1 });
    } else {
      const failOnce = process.env.DEMO_FAIL_TURN === String(turn.index + 1) && !turn.error;
      await ctx.scheduler.runAfter(500 + i * 900, internal.render.pretend, { turnId: turn._id, clipKey, stage: "voicing", failOnce });
    }
  }
  if (todo.length === 0) await settle(ctx, d._id);
}

/** Fetch a turn only if it still wants this exact render. */
async function current(ctx: MutationCtx, turnId: Id<"turns">, clipKey: string) {
  const turn = await ctx.db.get("turns", turnId);
  return turn && turn.clipKey === clipKey && turn.status !== "ready" && turn.status !== "failed" ? turn : null;
}

/** Demo mode: walk a turn through the same stages a real service would. */
export const pretend = internalMutation({
  args: {
    turnId: v.id("turns"),
    clipKey: v.string(),
    stage: v.union(v.literal("voicing"), v.literal("filming"), v.literal("ready")),
    failOnce: v.boolean(),
  },
  handler: async (ctx, args) => {
    const turn = await current(ctx, args.turnId, args.clipKey);
    if (!turn) return;
    if (args.stage === "filming" && args.failOnce) {
      await ctx.db.patch("turns", turn._id, { status: "failed", error: "Demo mode: pretending this clip failed." });
      return await settle(ctx, turn.debateId);
    }
    const durationMs = Math.round(estimateTurnSeconds(turn.text) * 1000);
    await ctx.db.patch("turns", turn._id, {
      status: args.stage,
      ...(args.stage === "filming"
        ? { durationMs, cues: buildCues(estimateWords(turn.text, durationMs)), captionsFrom: "estimate" as const }
        : {}),
    });
    if (args.stage !== "ready") {
      await ctx.scheduler.runAfter(args.stage === "voicing" ? 1100 : 1900, internal.render.pretend, {
        ...args,
        stage: args.stage === "voicing" ? "filming" : "ready",
      });
    }
    await settle(ctx, turn.debateId);
  },
});

export const turnContext = internalQuery({
  args: { turnId: v.id("turns"), clipKey: v.string() },
  handler: async (ctx, args) => {
    const turn = await ctx.db.get("turns", args.turnId);
    if (!turn || turn.clipKey !== args.clipKey || turn.status === "ready" || turn.status === "failed") return null;
    const d = await ctx.db.get("debates", turn.debateId);
    const you = d?.youPresenterId && (await ctx.db.get("presenters", d.youPresenterId));
    const other = d?.contrarianPresenterId && (await ctx.db.get("presenters", d.contrarianPresenterId));
    if (!d || !you || !other) return null;
    const p = turn.speaker === "you" ? you : other;
    return {
      turn,
      presenter: { imageId: p.imageId ?? null, presetId: p.presetId ?? p.standInPreset ?? null },
      voiceId: turn.speaker === "you" ? you.voiceId : distinctVoice(other.voiceId, you.voiceId),
      heat: d.heat ?? "spirited",
      filming: await filmingOf(ctx, d),
    };
  },
});

export const jobStarted = internalMutation({
  args: {
    kind: v.union(v.literal("voice"), v.literal("video"), v.literal("image")),
    turnId: v.optional(v.id("turns")),
    presenterId: v.optional(v.id("presenters")),
    clipKey: v.optional(v.string()),
    externalId: v.string(),
    service: clipServiceName,
    own: v.optional(v.boolean()),
    attempt: v.number(),
    /** The answer came straight back, so there is nothing to poll. */
    instant: v.optional(v.boolean()),
  },
  handler: async (ctx, { instant, ...args }) => {
    const turn = args.turnId && args.clipKey ? await current(ctx, args.turnId, args.clipKey) : null;
    const jobId = await ctx.db.insert("jobs", { ...args, debateId: turn?.debateId, status: "running", polls: 0 });
    if (turn) await ctx.db.patch("turns", turn._id, { status: args.kind === "voice" ? "voicing" : "filming" });
    if (!instant) await ctx.scheduler.runAfter(pollDelayMs(0), internal.clips.poll, { jobId });
    return jobId;
  },
});

export const jobContext = internalQuery({
  args: { jobId: v.id("jobs") },
  handler: async (ctx, args) => {
    const job = await ctx.db.get("jobs", args.jobId);
    if (!job) return null;
    const key = job.own && job.debateId && job.service ? await ownKeyFor(ctx, job.debateId, job.service) : null;
    return { job, key };
  },
});

export const jobWaiting = internalMutation({
  args: { jobId: v.id("jobs"), progress: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const job = await ctx.db.get("jobs", args.jobId);
    if (!job || job.status !== "running") return;
    if (job.polls >= MAX_POLLS) {
      return await failJob(ctx, job, "This clip took too long. Retry to try again.", false);
    }
    await ctx.db.patch("jobs", job._id, { polls: job.polls + 1, progress: args.progress ?? job.progress });
    await ctx.scheduler.runAfter(pollDelayMs(job.polls + 1), internal.clips.poll, { jobId: job._id });
  },
});

async function failJob(ctx: MutationCtx, job: Doc<"jobs">, error: string, retryable: boolean) {
  await ctx.db.patch("jobs", job._id, { status: "failed", error });
  if (job.presenterId) {
    await ctx.db.patch("presenters", job.presenterId, { status: "failed", error });
  } else if (job.turnId && job.clipKey) {
    await retryOrFail(ctx, job.turnId, job.clipKey, job.kind === "voice" ? "voice" : "video", job.attempt, error, retryable);
  }
}

async function retryOrFail(
  ctx: MutationCtx, turnId: Id<"turns">, clipKey: string, kind: "voice" | "video", attempt: number, error: string, retryable: boolean,
) {
  const turn = await current(ctx, turnId, clipKey);
  if (!turn) return;
  if (retryable && attempt < MAX_ATTEMPTS) {
    await ctx.scheduler.runAfter(attempt * 5000, kind === "voice" ? internal.clips.speak : internal.clips.film, {
      turnId, clipKey, attempt: attempt + 1,
    });
    return;
  }
  await ctx.db.patch("turns", turn._id, { status: "failed", error });
  await settle(ctx, turn.debateId);
}

export const jobFailed = internalMutation({
  args: { jobId: v.id("jobs"), error: v.string(), retryable: v.boolean() },
  handler: async (ctx, args) => {
    const job = await ctx.db.get("jobs", args.jobId);
    if (job && job.status === "running") await failJob(ctx, job, args.error, args.retryable);
  },
});

/** The submit itself was refused, so there is no job to follow. */
export const submitFailed = internalMutation({
  args: {
    turnId: v.id("turns"), clipKey: v.string(), kind: v.union(v.literal("voice"), v.literal("video")),
    attempt: v.number(), error: v.string(), retryable: v.boolean(),
    /** Turned away because too much is running at once. Nothing started, so waiting is free. */
    busy: v.optional(v.boolean()), waits: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    const waits = a.waits ?? 0;
    if (a.busy && waits < MAX_BUSY_WAITS) {
      if (!(await current(ctx, a.turnId, a.clipKey))) return;
      await ctx.scheduler.runAfter(BUSY_WAIT_MS, a.kind === "voice" ? internal.clips.speak : internal.clips.film, {
        turnId: a.turnId, clipKey: a.clipKey, attempt: a.attempt, waits: waits + 1,
      });
      return;
    }
    await retryOrFail(ctx, a.turnId, a.clipKey, a.kind, a.attempt, a.error, a.retryable);
  },
});

export const voiceReady = internalMutation({
  args: { jobId: v.id("jobs"), audioId: v.id("_storage"), durationMs: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const job = await ctx.db.get("jobs", args.jobId);
    const turn = job?.turnId && job.clipKey ? await current(ctx, job.turnId, job.clipKey) : null;
    if (!job || job.status !== "running" || !turn) return await ctx.storage.delete(args.audioId);
    const durationMs = args.durationMs ?? Math.round(estimateTurnSeconds(turn.text) * 1000);
    await ctx.db.patch("jobs", job._id, { status: "done", progress: 1 });
    await ctx.db.patch("turns", turn._id, {
      audioId: args.audioId,
      durationMs,
      cues: buildCues(estimateWords(turn.text, durationMs)),
      captionsFrom: "estimate",
    });
    await ctx.scheduler.runAfter(0, internal.clips.film, { turnId: turn._id, clipKey: job.clipKey!, attempt: 1 });
    await ctx.scheduler.runAfter(0, internal.transcribe.captions, {
      turnId: turn._id, clipKey: job.clipKey!, fileId: args.audioId, text: turn.text, durationMs,
    });
  },
});

export const captionsReady = internalMutation({
  args: {
    turnId: v.id("turns"), clipKey: v.string(), cues: v.array(cue),
    from: v.union(v.literal("assemblyai"), v.literal("estimate")),
  },
  handler: async (ctx, args) => {
    const turn = await ctx.db.get("turns", args.turnId);
    if (turn?.clipKey === args.clipKey) await ctx.db.patch("turns", turn._id, { cues: args.cues, captionsFrom: args.from });
  },
});

export const clipReady = internalMutation({
  args: { jobId: v.id("jobs"), clipId: v.id("_storage"), durationMs: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const job = await ctx.db.get("jobs", args.jobId);
    const turn = job?.turnId && job.clipKey ? await current(ctx, job.turnId, job.clipKey) : null;
    if (!job || job.status !== "running" || !turn) return await ctx.storage.delete(args.clipId);
    await ctx.db.patch("jobs", job._id, { status: "done", progress: 1 });
    await ctx.db.patch("turns", turn._id, { clipId: args.clipId, durationMs: args.durationMs ?? turn.durationMs, status: "ready" });
    await settle(ctx, turn.debateId);
  },
});

export const imageReady = internalMutation({
  args: { jobId: v.id("jobs"), imageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const job = await ctx.db.get("jobs", args.jobId);
    const p = job?.presenterId && (await ctx.db.get("presenters", job.presenterId));
    if (!job || job.status !== "running" || !p) return await ctx.storage.delete(args.imageId);
    await ctx.db.patch("jobs", job._id, { status: "done", progress: 1 });
    await ctx.db.patch("presenters", p._id, { imageId: args.imageId, status: "ready", error: undefined });
  },
});


export const discard = internalMutation({
  args: { fileId: v.id("_storage") },
  handler: async (ctx, { fileId }) => {
    if (await ctx.db.system.get("_storage", fileId)) await ctx.storage.delete(fileId);
  },
});
