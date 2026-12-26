import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const side = v.union(v.literal("you"), v.literal("contrarian"));
export const format = v.union(v.literal("short"), v.literal("debate"), v.literal("lightning"), v.literal("long"));
export const heat = v.union(v.literal("friendly"), v.literal("spirited"), v.literal("fierce"));
export const basis = v.union(v.literal("source"), v.literal("opinion"));
export const turnKind = v.union(v.literal("hook"), v.literal("case"), v.literal("rebuttal"), v.literal("close"));
export const debateStatus = v.union(
  v.literal("scraping"), v.literal("take"), v.literal("transcribing"), v.literal("setup"),
  v.literal("writing"), v.literal("script"), v.literal("rendering"), v.literal("ready"), v.literal("failed"),
);
export const turnStatus = v.union(
  v.literal("draft"), v.literal("queued"), v.literal("voicing"),
  v.literal("filming"), v.literal("ready"), v.literal("failed"),
);
export const cue = v.object({ start: v.number(), end: v.number(), text: v.string() });
export const provider = v.union(
  v.literal("firecrawl"), v.literal("assemblyai"), v.literal("llm"), v.literal("clips"),
  // What "clips" was called when Hedra was the only choice.
  v.literal("hedra"),
);

export const clipServiceName = v.union(v.literal("hedra"), v.literal("veed"));

export default defineSchema({
  sources: defineTable({
    ownerId: v.string(),
    requestedUrl: v.string(),
    url: v.string(),
    title: v.string(),
    siteName: v.string(),
    markdown: v.string(),
    bullets: v.array(v.string()),
    sensitive: v.boolean(),
    mocked: v.boolean(),
  }),

  debates: defineTable({
    ownerId: v.string(),
    shareId: v.string(),
    title: v.string(),
    status: debateStatus,
    failedAt: v.optional(debateStatus),
    error: v.optional(v.string()),
    requestedUrl: v.string(),
    sourceId: v.optional(v.id("sources")),
    take: v.optional(v.string()),
    takeAudioId: v.optional(v.id("_storage")),
    positions: v.optional(v.object({ you: v.string(), contrarian: v.string() })),
    format: v.optional(format),
    heat: v.optional(heat),
    styleNotes: v.optional(v.string()),
    hook: v.optional(v.string()),
    youLabel: v.optional(v.string()),
    contrarianLabel: v.optional(v.string()),
    agree: v.optional(v.string()),
    question: v.optional(v.string()),
    youPresenterId: v.optional(v.id("presenters")),
    contrarianPresenterId: v.optional(v.id("presenters")),
    /** When the person ticked "this is me, or I have permission" for an uploaded face. */
    faceConsentAt: v.optional(v.number()),
    /** Set when the clips are filmed on the visitor's own account. The key itself is in filmKeys. */
    ownKeyService: v.optional(clipServiceName),
    mocked: v.array(provider),
    votes: v.object({ you: v.number(), contrarian: v.number() }),
    rematchOf: v.optional(v.id("debates")),
    example: v.optional(v.boolean()),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_share", ["shareId"])
    .index("by_example", ["example"])
    .index("by_status", ["status", "updatedAt"]),

  turns: defineTable({
    debateId: v.id("debates"),
    index: v.number(),
    speaker: side,
    kind: turnKind,
    text: v.string(),
    basis,
    status: turnStatus,
    error: v.optional(v.string()),
    /** Fingerprint of words + voice + face, so an unchanged clip is never paid for twice. */
    clipKey: v.optional(v.string()),
    audioId: v.optional(v.id("_storage")),
    clipId: v.optional(v.id("_storage")),
    durationMs: v.optional(v.number()),
    cues: v.optional(v.array(cue)),
    captionsFrom: v.optional(v.union(v.literal("assemblyai"), v.literal("estimate"))),
  })
    .index("by_debate", ["debateId", "index"])
    .index("by_clip_key", ["clipKey"])
    .index("by_clip", ["clipId"])
    .index("by_audio", ["audioId"]),

  presenters: defineTable({
    ownerId: v.optional(v.string()),
    kind: v.union(v.literal("preset"), v.literal("upload"), v.literal("generated")),
    presetId: v.optional(v.string()),
    name: v.string(),
    description: v.optional(v.string()),
    imageId: v.optional(v.id("_storage")),
    /** A stand-in illustration when image generation is mocked. */
    standInPreset: v.optional(v.string()),
    voiceId: v.string(),
    consentAt: v.optional(v.number()),
    status: v.union(v.literal("creating"), v.literal("ready"), v.literal("failed")),
    error: v.optional(v.string()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_preset", ["presetId"]),

  jobs: defineTable({
    kind: v.union(v.literal("voice"), v.literal("video"), v.literal("image")),
    debateId: v.optional(v.id("debates")),
    turnId: v.optional(v.id("turns")),
    presenterId: v.optional(v.id("presenters")),
    /** Which render of the turn this belongs to. Late results from an old one are ignored. */
    clipKey: v.optional(v.string()),
    externalId: v.string(),
    service: v.optional(clipServiceName),
    /** Running on the visitor's key, so only that key may ask about it. */
    own: v.optional(v.boolean()),
    status: v.union(v.literal("running"), v.literal("done"), v.literal("failed")),
    progress: v.optional(v.number()),
    attempt: v.number(),
    polls: v.number(),
    error: v.optional(v.string()),
  })
    .index("by_turn", ["turnId"])
    .index("by_presenter", ["presenterId"]),

  /** A visitor's own film key, only while their debate is filming. See lib/filming.ts. */
  filmKeys: defineTable({
    debateId: v.id("debates"),
    service: clipServiceName,
    key: v.string(),
  }).index("by_debate", ["debateId"]),

  votes: defineTable({
    debateId: v.id("debates"),
    voterKey: v.string(),
    side,
  }).index("by_debate_voter", ["debateId", "voterKey"]),

  spend: defineTable({
    day: v.string(),
    /** "all" for the whole app, otherwise one person's running total. "steps" counts paid AI steps, not cents. */
    scope: v.string(),
    cents: v.number(),
  }).index("by_day_scope", ["day", "scope"]),
});
