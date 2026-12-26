import { describe, expect, it } from "vitest";
import { MAX_CUE_CHARS, buildCues, cueAt, estimateWords, joinCues, toSrt, toVtt } from "../shared/captions";
import { DEMO_POSITIONS, DEMO_SOURCE, demoScript, templateScript } from "../shared/demo";
import { FORMATS, countWords, durationFit, estimateRenderCents, estimateScriptSeconds, estimateTurnSeconds, formatClock, type FormatId } from "../shared/formats";
import { badge, canMove, pollDelayMs, rollUp } from "../shared/pipeline";
import { distinctVoice } from "../shared/presenters";
import { checkPresenterDescription, looksSensitive, normaliseUrl } from "../shared/safety";
import { ScriptError, longestCopiedRun, parseScript, unsupportedNumbers } from "../shared/script";
import { applyVote, leader, percentages } from "../shared/votes";

const formats = Object.keys(FORMATS) as FormatId[];

describe("duration estimate", () => {
  it("counts spoken words, not punctuation", () => {
    expect(countWords("It's 19% slower, isn't it?")).toBe(5);
    expect(countWords("… —")).toBe(0);
  });
  it("grows with words and pauses, and has a floor", () => {
    expect(estimateTurnSeconds("")).toBe(0);
    expect(estimateTurnSeconds("Yes.")).toBe(1.2);
    expect(estimateTurnSeconds("One two three. Four five six.")).toBeGreaterThan(estimateTurnSeconds("One two three four five six."));
  });
  it("adds a beat between turns only", () => {
    const one = estimateScriptSeconds(["One two three four five six."]);
    expect(estimateScriptSeconds(["One two three four five six.", "One two three four five six."])).toBeCloseTo(one * 2 + 0.35, 0);
  });
  it.each(formats)("fits the demo %s script to its format", (f) => {
    const s = estimateScriptSeconds(demoScript(f).turns.map((t) => t.text));
    expect(durationFit(s, f)).toBe("good");
  });
  it("gives the long demo three real minutes, both ways round", () => {
    for (const take of [undefined, DEMO_POSITIONS.contrarian]) {
      const lines = demoScript("long", take).turns.map((t) => t.text);
      const seconds = estimateScriptSeconds(lines);
      expect(lines).toHaveLength(12);
      expect(seconds).toBeGreaterThan(160);
      expect(seconds).toBeLessThan(200);
    }
  });
  it("prices a render by the second", () => {
    expect(estimateRenderCents(["Yes."], "hedra-avatar")).toBe(10);
    expect(estimateRenderCents(["Yes."], "omnihuman-15")).toBe(32);
    expect(estimateRenderCents(["Yes."], "fabric-2.0")).toBe(20);
    expect(formatClock(89.6)).toBe("1:30");
  });
});

const turn = (speaker: string, text: string) => ({ speaker, text, basis: "opinion" });
const good = {
  title: "T", hook: "H", youLabel: "A", contrarianLabel: "B", agree: "Yes", question: "Well?",
  turns: [turn("you", "One."), turn("contrarian", "Two."), turn("you", "Three."), turn("contrarian", "Four.")],
};
describe("turn parsing", () => {
  it("reads JSON wrapped in chatter and labels the turns", () => {
    const s = parseScript(`Sure!\n\`\`\`json\n${JSON.stringify(good)}\n\`\`\``, "short");
    expect(s.turns.map((t) => t.kind)).toEqual(["hook", "rebuttal", "case", "close"]);
  });
  it("joins two lines in a row from one side", () => {
    const s = parseScript({ ...good, turns: [good.turns[0], turn("you", "More."), ...good.turns.slice(1)] }, "short");
    expect(s.turns[0].text).toBe("One. More.");
  });
  it("keeps to the format's number of turns", () => {
    const many = Array.from({ length: 12 }, (_, i) => turn(i % 2 ? "contrarian" : "you", `Line ${i}.`));
    expect(parseScript({ ...good, turns: many }, "debate").turns).toHaveLength(6);
  });
  it("refuses broken, short or back-to-front scripts", () => {
    expect(() => parseScript("no json here", "short")).toThrow(ScriptError);
    expect(() => parseScript({ ...good, turns: good.turns.slice(0, 2) }, "short")).toThrow(/too short/);
    expect(() => parseScript({ ...good, turns: [...good.turns.slice(1), turn("you", "x")] }, "short")).toThrow(/open the debate/);
  });
  it("spots copied passages and numbers the source never gave", () => {
    expect(longestCopiedRun("the quick brown fox jumps", "Look: the quick brown fox sleeps")).toBe(4);
    expect(unsupportedNumbers("It was 19% and 73%", "about 19% slower")).toEqual(["73"]);
  });
  it.each(formats)("demo %s scripts pass our own fact checks", (f) => {
    for (const take of [undefined, DEMO_POSITIONS.contrarian]) {
      const text = demoScript(f, take).turns.map((t) => t.text).join(" ");
      expect(unsupportedNumbers(text, DEMO_SOURCE.markdown)).toEqual([]);
    }
  });
  it("swaps the demo sides and opens with the person's own words", () => {
    const normal = demoScript("short"), swapped = demoScript("short", DEMO_POSITIONS.contrarian);
    expect(swapped.youLabel).toBe(normal.contrarianLabel);
    expect(swapped.turns[0].text).not.toBe(normal.turns[0].text);
    expect(demoScript("short", "I hate waiting for builds. Truly.").turns[0].text).toBe("I hate waiting for builds.");
  });
  it("never invents facts in the template script", () => {
    const s = templateScript({ format: "lightning", heat: "fierce", title: "Tea", siteName: "x", bullets: ["Tea is hot.", "Tea is wet."], take: "I like tea." });
    expect(s.turns).toHaveLength(6);
    expect(s.turns[1].text).toContain("Tea is hot.");
  });
});

describe("caption cues", () => {
  const words = (text: string, ms = 6000) => estimateWords(text, ms);
  it("keeps every word, in order, without overlaps", () => {
    const text = "Lovely feeling. Let's test it. METR gave 16 experienced developers 246 real issues, and the work took longer.";
    const cues = buildCues(words(text));
    expect(cues.map((c) => c.text).join(" ")).toBe(text);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].end);
    for (const c of cues) expect(c.text.length).toBeLessThanOrEqual(MAX_CUE_CHARS + 14);
  });
  it("starts a new cue at a sentence end and after a silence", () => {
    expect(buildCues([{ text: "Stop.", start: 0, end: 300 }, { text: "Go", start: 350, end: 600 }])).toHaveLength(2);
    expect(buildCues([{ text: "Well", start: 0, end: 300 }, { text: "then now", start: 1500, end: 1900 }])).toHaveLength(2);
  });
  it("doesn't strand one last word", () => {
    const cues = buildCues(words("They built it over a very long weekend with friends", 3000));
    expect(cues.at(-1)!.text).toContain(" ");
  });
  it("ends the last word on the clip's last moment", () => {
    expect(words("a bb ccc", 1000).at(-1)!.end).toBe(1000);
    expect(estimateWords("", 1000)).toEqual([]);
  });
  it("shifts turns onto one timeline and writes both file types", () => {
    const joined = joinCues([{ cues: [{ start: 0, end: 500, text: "A" }], durationMs: 1000 }, { cues: [{ start: 100, end: 500, text: "B <i>" }], durationMs: 1000 }]);
    expect(joined[1].start).toBe(1100);
    expect(cueAt(joined, 1200)?.text).toBe("B <i>");
    expect(cueAt(joined, 700)).toBeNull();
    expect(toSrt(joined)).toContain("2\n00:00:01,100 --> 00:00:01,500\nB <i>");
    expect(toVtt(joined)).toContain("00:00:01.100 --> 00:00:01.500\nB &lt;i&gt;");
  });
});

describe("votes", () => {
  it("adds, moves and ignores repeats", () => {
    const one = applyVote({ you: 0, contrarian: 0 }, null, "you");
    expect(one).toEqual({ you: 1, contrarian: 0 });
    expect(applyVote(one, "you", "contrarian")).toEqual({ you: 0, contrarian: 1 });
    expect(applyVote(one, "you", "you")).toBe(one);
  });
  it("always shares out 100%", () => {
    expect(percentages({ you: 1, contrarian: 2 })).toEqual({ you: 33, contrarian: 67 });
    expect(percentages({ you: 0, contrarian: 0 })).toEqual({ you: 50, contrarian: 50 });
    expect(leader({ you: 2, contrarian: 2 })).toBe("tie");
  });
});

describe("pipeline state", () => {
  it("only allows real next steps", () => {
    expect(canMove("scraping", "take")).toBe(true);
    expect(canMove("scraping", "ready")).toBe(false);
    expect(canMove("ready", "writing")).toBe(false);
    expect(canMove("failed", "rendering")).toBe(true);
  });
  it("waits for every clip before calling it ready or failed", () => {
    expect(rollUp(["ready", "ready"])).toEqual({ status: "ready", done: 2 });
    expect(rollUp(["ready", "failed", "filming"]).status).toBe("rendering");
    expect(rollUp(["ready", "failed"])).toEqual({ status: "failed", done: 1 });
    expect(rollUp([]).status).toBe("rendering");
  });
  it("eases off polling and labels progress", () => {
    expect(pollDelayMs(0)).toBe(4000);
    expect(pollDelayMs(100)).toBe(15000);
    expect(badge("rendering", 2, 6)).toBe("Rendering 2/6");
  });
});

describe("safety", () => {
  it("turns away real people, lookalikes and minors", () => {
    for (const t of ["A man who looks like a famous actor", "Elon Musk in a suit", "Beyoncé on stage at night", "a teenager in a hoodie"])
      expect(checkPresenterDescription(t).ok).toBe(false);
    expect(checkPresenterDescription("Skeptical professor in tweed, sixties").ok).toBe(true);
  });
  it("only accepts public web links", () => {
    expect(normaliseUrl("example.com/a#b")).toBe("https://example.com/a");
    for (const u of ["http://localhost/x", "http://169.254.169.254/", "file:///etc/passwd", "https://a:b@c.com", "http://[::1]/", "nonsense"])
      expect(() => normaliseUrl(u)).toThrow();
  });
  it("flags painful subjects without tripping on one mention", () => {
    expect(looksSensitive("Coping with bereavement", "")).toBe(true);
    expect(looksSensitive("Phones", "One mention of a funeral.")).toBe(false);
  });
  it("gives two presenters two voices", () => {
    expect(distinctVoice("a", "a")).not.toBe("a");
    expect(distinctVoice("a", "b")).toBe("a");
  });
});
