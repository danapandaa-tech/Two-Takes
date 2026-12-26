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

  describe("filming on a visitor's own key", () => {
    const KEY = "vp_a-visitors-own-key";
    const veed = { service: "veed" as const, key: KEY };
    const keys = (t: Awaited<ReturnType<typeof scripted>>["t"]) => t.run((ctx) => ctx.db.query("filmKeys").take(5));
    const spent = (t: Awaited<ReturnType<typeof scripted>>["t"]) => t.run((ctx) => ctx.db.query("spend").take(9));
    const firstTurn = async (t: Awaited<ReturnType<typeof scripted>>["t"]) => (await t.run((ctx) => ctx.db.query("turns").first()))!;
    // The live site: no film key of ours, and nothing in our filming budget.
    beforeEach(() => { vi.stubEnv("VEED_API_KEY", ""); vi.stubEnv("ASSEMBLYAI_API_KEY", "test"); vi.stubEnv("CLIP_PROVIDER", "veed"); vi.stubEnv("RENDER_DAILY_CAP_USD", "0"); });

    async function filming() {
      const { t, id } = await scripted();
      await t.mutation(api.render.start, { id, ownKey: { ...veed, key: `  ${KEY}\n` }, ...me });
      return { t, id };
    }
    async function failAll(t: Awaited<ReturnType<typeof scripted>>["t"], keep = 0) {
      const turns = await t.run((ctx) => ctx.db.query("turns").take(9));
      for (const [i, turn] of turns.entries()) {
        if (i < keep) await t.run((ctx) => ctx.db.patch("turns", turn._id, { status: "ready" }));
        else await t.mutation(internal.render.submitFailed, { turnId: turn._id, clipKey: turn.clipKey!, kind: "video", attempt: 1, error: "No credit", retryable: false });
      }
    }

    it("films outside our budget, counts our voices, and gives the key to the film step only", async () => {
      const { t, id } = await filming();
      const turn = await firstTurn(t);
      expect((await t.query(internal.render.turnContext, { turnId: turn._id, clipKey: turn.clipKey! }))?.filming).toEqual({ service: "veed", own: true, key: KEY });
      expect((await spent(t)).map((s) => [s.scope, s.cents])).toEqual([["steps", 3]]);
      const seen = await t.query(api.debates.get, { id, ...me });
      expect(seen).toMatchObject({ status: "rendering", ownKeyService: "veed", mocked: ["llm"] });
      expect(JSON.stringify([seen, await t.query(api.debates.mine, me), await t.query(api.status.providers)])).not.toContain(KEY);
      const queued = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").take(50));
      expect(queued.length).toBeGreaterThan(0);
      expect(JSON.stringify(queued)).not.toContain(KEY);
    });

    it("deletes the key when filming fails, is finished, gets stuck or is thrown away", async () => {
      const failed = await filming();
      expect(await keys(failed.t)).toHaveLength(1);
      await failAll(failed.t);
      expect((await failed.t.query(api.debates.get, { id: failed.id, ...me }))?.status).toBe("failed");
      expect(await keys(failed.t)).toEqual([]);

      const done = await filming();
      const turns = await done.t.run((ctx) => ctx.db.query("turns").take(9));
      for (const turn of turns) {
        const clipId = await done.t.run((ctx) => ctx.storage.store(new Blob(["x"])));
        const jobId = await done.t.mutation(internal.render.jobStarted, { kind: "video", turnId: turn._id, clipKey: turn.clipKey!, externalId: "e", service: "veed", own: true, attempt: 1, instant: true });
        expect((await done.t.query(internal.render.jobContext, { jobId }))?.key).toBe(KEY);
        await done.t.mutation(internal.render.clipReady, { jobId, clipId });
      }
      expect((await done.t.query(api.debates.get, { id: done.id, ...me }))?.status).toBe("ready");
      expect(await keys(done.t)).toEqual([]);

      const stuck = await filming();
      vi.setSystemTime(Date.now() + 3_600_000);
      await stuck.t.mutation(internal.pipeline.rescueStuck, {});
      expect(await keys(stuck.t)).toEqual([]);

      const binned = await filming();
      await binned.t.mutation(api.debates.remove, { id: binned.id, ...me });
      expect(await keys(binned.t)).toEqual([]);
    });

    it("never carries on with our key or our credit", async () => {
      const { t, id } = await filming();
      await failAll(t, 1);
      await expect(t.mutation(api.debates.retry, { id, ...me })).rejects.toThrow(/Paste your key again/);
      await t.mutation(api.debates.retry, { id, ownKey: veed, ...me });
      expect((await t.query(api.debates.get, { id, ...me }))?.turns.map((x) => x.status)).toEqual(["ready", "queued", "queued"]);
      // The key vanishes mid-film: the film step is told so, rather than handed ours.
      await t.run(async (ctx) => { for (const k of await ctx.db.query("filmKeys").take(5)) await ctx.db.delete("filmKeys", k._id); });
      const last = (await t.run((ctx) => ctx.db.query("turns").take(9)))[2];
      expect((await t.query(internal.render.turnContext, { turnId: last._id, clipKey: last.clipKey! }))?.filming).toEqual({ service: "veed", own: true, key: null });
    });

    it("lets a debate with nothing filmed fall back to the free demo, and a demo be filmed for real", async () => {
      const { t, id } = await filming();
      await failAll(t);
      await t.mutation(api.debates.retry, { id, ...me });
      await finish(t);
      expect(await t.query(api.debates.get, { id, ...me })).toMatchObject({ status: "ready", ownKeyService: null, mocked: ["llm", "clips"] });
      await expect(t.mutation(api.render.start, { id, ...me })).rejects.toThrow(/isn't ready/);
      await t.mutation(api.render.start, { id, ownKey: veed, ...me });
      expect(await t.query(api.debates.get, { id, ...me })).toMatchObject({ status: "rendering", ownKeyService: "veed", mocked: ["llm"] });
    });

    it("films a 3-minute debate on a visitor's key, never on ours", async () => {
      const { t, id } = await scripted();
      await t.run((ctx) => ctx.db.patch("debates", id, { format: "long" }));
      vi.stubEnv("VEED_API_KEY", "vp_ours"); vi.stubEnv("RENDER_DAILY_CAP_USD", "50");
      await expect(t.mutation(api.render.start, { id, ...me })).rejects.toThrow(/on your own VEED or Hedra key/);
      await t.mutation(api.render.start, { id, ownKey: veed, ...me });
      expect((await t.query(api.debates.get, { id, ...me }))?.status).toBe("rendering");
    });

    it("queues a clip while the service is full, without using up its attempts, and gives up in the end", async () => {
      const { t } = await filming();
      const turn = await firstTurn(t);
      const refused = { turnId: turn._id, clipKey: turn.clipKey!, kind: "video" as const, attempt: 1, error: "Busy", retryable: true, busy: true };
      const film = async () => (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").order("desc").first()))!;
      await t.mutation(internal.render.submitFailed, { ...refused, waits: 9 });
      expect((await film()).args[0]).toMatchObject({ attempt: 1, waits: 10 });
      expect((await firstTurn(t)).status).toBe("queued");
      await t.mutation(internal.render.submitFailed, { ...refused, attempt: 3, waits: 60 });
      expect((await firstTurn(t)).status).toBe("failed");
    });

    it("turns away the wrong key, the wrong person and a spent allowance", async () => {
      const { t, id } = await scripted();
      const go = (ownKey: { service: "veed" | "hedra"; key: string }, who = me) => t.mutation(api.render.start, { id, ownKey, ...who });
      await expect(go({ service: "hedra", key: KEY })).rejects.toThrow(/looks like a VEED key/);
      await expect(go({ service: "veed", key: "id:secret-value" })).rejects.toThrow(/start with vp_/);
      await expect(go({ service: "veed", key: "vp_two words here" })).rejects.toThrow(/Copy the whole key/);
      await expect(go(veed, other)).rejects.toThrow(/couldn't find/);
      vi.stubEnv("STEPS_DAILY_CAP", "2");
      await expect(go(veed)).rejects.toThrow(/takes 3 steps.*2 are left/);
      vi.stubEnv("ASSEMBLYAI_API_KEY", "");
      await expect(go(veed)).rejects.toThrow(/isn't available here/);
      expect(await keys(t)).toEqual([]);
    });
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
