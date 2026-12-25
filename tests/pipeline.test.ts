import { VOICES } from "../shared/presenters";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { DEMO_SOURCE } from "../shared/demo";

// The provider actions run in Node on Convex. Here we drive the mutations around them.
const modules = import.meta.glob(["../convex/**/*.ts", "!../convex/{clips,scrape,transcribe,llm}.ts", "!../convex/lib/{sentry,writer}.ts"]);
const me = { guestKey: "11111111-1111-4111-8111-111111111111" };
const other = { guestKey: "22222222-2222-4222-8222-222222222222" };
const line = (speaker: "you" | "contrarian", text: string) => ({ speaker, text, kind: "case" as const, basis: "opinion" as const });

beforeEach(() => { vi.useFakeTimers(); vi.stubEnv("WORKOS_CLIENT_ID", "demo"); vi.stubEnv("DEMO_FAIL_TURN", ""); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

async function scripted() {
  const t = convexTest({ schema, modules });
  // The scheduled scrape is skipped: insert its result by hand.
  const id = await t.run(async (ctx) => {
    const sourceId = await ctx.db.insert("sources", {
      ownerId: `guest:${me.guestKey}`, requestedUrl: DEMO_SOURCE.url, url: DEMO_SOURCE.url, title: "T", siteName: "S", markdown: "m", bullets: ["b"], sensitive: false, mocked: true,
    });
    return await ctx.db.insert("debates", {
      ownerId: `guest:${me.guestKey}`, shareId: "abc", title: "T", status: "writing", requestedUrl: DEMO_SOURCE.url, sourceId,
      take: "I like it", format: "lightning", heat: "spirited", mocked: [], votes: { you: 0, contrarian: 0 }, updatedAt: 0,
    });
  });
  await t.mutation(internal.pipeline.scriptReady, {
    debateId: id, mocked: true,
    script: { title: "T", hook: "H", youLabel: "A", contrarianLabel: "B", agree: "Y", question: "Q", turns: [line("you", "One two three."), line("contrarian", "Four five six."), line("you", "Seven eight nine.")] },
  });
  return { t, id };
}
const finish = (t: Awaited<ReturnType<typeof scripted>>["t"]) => t.finishAllScheduledFunctions(vi.runAllTimers);

describe("a debate from script to screen", () => {
  it("renders every turn with captions, then opens for sharing", async () => {
    const { t, id } = await scripted();
    expect(await t.query(api.debates.shared, { shareId: "abc" })).toBeNull();
    await t.mutation(api.render.start, { id, ...me });
    await finish(t);
    const show = await t.query(api.debates.shared, { shareId: "abc" });
    expect(show?.turns.every((x) => x.status === "ready" && x.cues.length > 0)).toBe(true);
    expect(show?.mocked).toContain("clips");
    expect(JSON.stringify(show)).not.toContain(me.guestKey);
  });

  it("fails one clip, keeps the others and retries only that one", async () => {
    vi.stubEnv("DEMO_FAIL_TURN", "2");
    const { t, id } = await scripted();
    await t.mutation(api.render.start, { id, ...me });
    await finish(t);
    const failed = await t.query(api.debates.get, { id, ...me });
    expect(failed?.status).toBe("failed");
    expect(failed?.turns.map((x) => x.status)).toEqual(["ready", "failed", "ready"]);
    await t.mutation(api.debates.retry, { id, ...me });
    expect((await t.query(api.debates.get, { id, ...me }))?.turns.map((x) => x.status)).toEqual(["ready", "queued", "ready"]);
    await finish(t);
    expect((await t.query(api.debates.get, { id, ...me }))?.status).toBe("ready");
  });

  it("keeps other people out", async () => {
    const { t, id } = await scripted();
    expect(await t.query(api.debates.get, { id, ...other })).toBeNull();
    await expect(t.mutation(api.render.start, { id, ...other })).rejects.toThrow(/couldn't find/);
    await expect(t.mutation(api.debates.remove, { id, ...other })).rejects.toThrow(/couldn't find/);
    vi.stubEnv("WORKOS_CLIENT_ID", "client_real");
    await expect(t.mutation(api.render.start, { id, ...me })).rejects.toThrow(/sign in/i);
  });

  it("counts one vote per browser and lets it move", async () => {
    const { t, id } = await scripted();
    const vote = (key: string, side: "you" | "contrarian") => t.mutation(api.votes.cast, { debateId: id, voterKey: key, side });
    await expect(vote(me.guestKey, "you")).rejects.toThrow(/Voting opens/);
    await t.mutation(api.render.start, { id, ...me });
    await finish(t);
    await vote(me.guestKey, "you");
    await vote(me.guestKey, "you");
    await vote(other.guestKey, "you");
    await vote(me.guestKey, "contrarian");
    expect((await t.query(api.debates.shared, { shareId: "abc" }))?.votes).toEqual({ you: 1, contrarian: 1 });
  });

  it("refuses an uploaded photo without the permission tick", async () => {
    const { t, id } = await scripted();
    const presenterId = await t.run((ctx) => ctx.db.insert("presenters", { ownerId: `guest:${me.guestKey}`, kind: "upload", name: "X", voiceId: "v", status: "ready" }));
    await t.mutation(api.debates.cast, { id, side: "you", presenterId, ...me });
    await expect(t.mutation(api.render.start, { id, ...me })).rejects.toThrow(/permission tick/);
  });

  it("stops a live render that would go over the daily budget", async () => {
    const { t, id } = await scripted();
    vi.stubEnv("HEDRA_API_KEY", "test:key");
    vi.stubEnv("RENDER_USER_DAILY_CAP_USD", "0.05");
    await expect(t.mutation(api.render.start, { id, ...me })).rejects.toThrow(/rendering budget/);
    expect((await t.query(api.debates.get, { id, ...me }))?.status).toBe("script");
  });

  it("stops paid AI steps once the day's allowance is used", async () => {
    const { t } = await scripted();
    vi.stubEnv("STEPS_DAILY_CAP", "0");
    await expect(t.mutation(api.debates.create, { url: "https://example.com/a", ...me })).rejects.toThrow(/AI allowance/);
    expect((await t.query(api.debates.mine, me)).length).toBe(1);
  });

  it("films with whichever service has its keys, and says what's missing", async () => {
    const { t } = await scripted();
    const status = () => t.query(api.status.providers);
    vi.stubEnv("VEED_API_KEY", "vp_test");
    expect(await status()).toMatchObject({ clipService: "veed", clips: false, missingClipKeys: ["ASSEMBLYAI_API_KEY"], videoModel: "fabric-2.0" });
    vi.stubEnv("ASSEMBLYAI_API_KEY", "test");
    expect(await status()).toMatchObject({ clips: true, missingClipKeys: [] });
    vi.stubEnv("VIDEO_MODEL", "hedra-avatar-540p");
    expect((await status()).videoModel).toBe("fabric-2.0");
    vi.stubEnv("HEDRA_API_KEY", "test:key");
    expect(await status()).toMatchObject({ clipService: "hedra", videoModel: "hedra-avatar-540p" });
    vi.stubEnv("CLIP_PROVIDER", "veed");
    expect((await status()).clipService).toBe("veed");
  });

  it("won't draw presenters with a service that can't", async () => {
    const { t } = await scripted();
    vi.stubEnv("VEED_API_KEY", "vp_test");
    vi.stubEnv("ASSEMBLYAI_API_KEY", "test");
    const asked = { description: "Retired sailor in a navy jumper", name: "", voiceId: VOICES[0].id, ...me };
    await expect(t.mutation(api.presenters.describe, asked)).rejects.toThrow(/VEED can't draw/);
  });

  it("seeds the example once", async () => {
    const { t } = await scripted();
    await t.mutation(api.example.ensure);
    await t.mutation(api.example.ensure);
    const show = await t.query(api.debates.shared, { shareId: "example" });
    expect(show?.turns[0].clipUrl).toBe("/example/turn-1.mp4");
    expect(await t.run(async (ctx) => (await ctx.db.query("presenters").take(20)).length)).toBe(4);
  });
});
