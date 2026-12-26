import { FORMATS, countWords, type FormatId, type Heat } from "./formats";
import { assignKinds, type DebateScript, type ScriptTurn } from "./script";

/** Our own summary of a real, public study. Used when Firecrawl has no key. */
export const DEMO_SOURCE = {
  url: "https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/",
  title: "Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity",
  siteName: "METR",
  bullets: [
    "16 experienced open-source developers worked through 246 real issues in large projects they knew well, with AI randomly allowed or not.",
    "They expected AI to make them 24% faster. With AI allowed, the work took 19% longer.",
    "Afterwards they still believed AI had sped them up by about 20%. METR says the results may not carry over to other developers or newer tools.",
  ],
  markdown: `# Measuring the Impact of Early-2025 AI on Experienced Open-Source Developer Productivity

This is a short summary written for Two Takes' demo mode, not the article itself.

METR ran a randomised controlled trial in 2025 with 16 experienced open-source developers. They completed 246 real issues in large, mature repositories they had contributed to for years. Each issue was randomly assigned to allow or disallow AI tools. When AI was allowed, developers mostly used Cursor Pro with Claude 3.5 and 3.7 Sonnet.

Before starting, developers forecast that AI would cut their completion time by 24%. The measured result went the other way: with AI allowed, issues took 19% longer. After the study the developers still estimated that AI had made them about 20% faster.

METR is careful about limits. The developers and projects may not represent most software work. The study does not show that AI fails to help less experienced people, or people in unfamiliar code. It does not rule out better ways of using the tools. METR's page now notes that these results are out of date and points to a later update with newer tools.`,
};

export const DEMO_TAKE =
  "Honestly, I think AI coding tools are worth it. Even if I'm not faster on every single task, I start things I used to avoid, and I finish the day with energy left. Speed isn't the only thing that matters.";

export const DEMO_POSITIONS = {
  you: "AI coding tools are worth using, even when they don't make every task faster.",
  contrarian: "If you can't tell that a tool is slowing you down, you shouldn't trust your feeling that it helps.",
};

const DEMO_LINES: Record<FormatId, Omit<ScriptTurn, "kind">[]> = {
  short: [
    { speaker: "you", basis: "opinion", text: "AI makes me a better developer, and I don't care what the stopwatch says. I start work I used to avoid." },
    { speaker: "contrarian", basis: "source", text: "The stopwatch says plenty. In METR's trial, experienced developers took 19% longer with AI. And they felt 20% faster." },
    { speaker: "you", basis: "source", text: "That was 16 people, in codebases they knew inside out. Give me a strange repo on a Monday, and I want the help." },
    { speaker: "contrarian", basis: "opinion", text: "Fair. But if you can't feel a slowdown while it's happening, your gut is the last thing you should trust." },
    { speaker: "you", basis: "opinion", text: "So we agree on one thing: measure it, don't guess. When did you last time yourself without AI?" },
  ],
  debate: [
    { speaker: "you", basis: "opinion", text: "AI makes me a better developer, and I don't care what the stopwatch says. I start projects I used to avoid, and I finish the day with energy left. That counts for something." },
    { speaker: "contrarian", basis: "source", text: "Lovely feeling. Let's test it. METR gave 16 experienced developers 246 real issues. With AI allowed, the work took 19% longer. Afterwards they still believed they'd been about 20% faster." },
    { speaker: "you", basis: "source", text: "Those developers knew their projects inside out. They were already the fastest person in the room. Drop me into a codebase I've never seen, and that result might look very different. METR says so too." },
    { speaker: "contrarian", basis: "opinion", text: "It might. But look at the gap between the feeling and the clock. If experts can't notice a slowdown while they're living it, then \"it feels faster\" isn't evidence. It's a mood." },
    { speaker: "you", basis: "source", text: "Moods matter when you do this for thirty years. And those were early 2025 tools. METR itself now says the results are out of date. I'd rather learn the tools than wait for a perfect study." },
    { speaker: "contrarian", basis: "opinion", text: "Then we agree on this much: measure it, don't guess. Time one task with AI and one without. So, honestly, which one do you think wins?" },
  ],
  lightning: [
    { speaker: "you", basis: "opinion", text: "AI coding tools are worth it. Full stop." },
    { speaker: "contrarian", basis: "source", text: "In METR's trial, they made experts 19% slower." },
    { speaker: "you", basis: "source", text: "Sixteen experts, in code they already knew." },
    { speaker: "contrarian", basis: "source", text: "Who still swore they were 20% faster." },
    { speaker: "you", basis: "opinion", text: "Fine. I'll time myself this week." },
    { speaker: "contrarian", basis: "opinion", text: "Finally, we agree. Will you post the result?" },
  ],
  long: [
    { speaker: "you", basis: "opinion", text: "AI makes me a better developer, and I don't care what the stopwatch says. I start projects I used to avoid, I stay curious for longer, and I finish the day with energy left. That counts for something." },
    { speaker: "contrarian", basis: "source", text: "Lovely feeling. Let's test it. METR gave 16 experienced developers 246 real issues, and flipped a coin on whether AI was allowed. With AI, the work took 19% longer. That isn't a rounding error. That's most of a morning." },
    { speaker: "you", basis: "source", text: "Look at who they were, though. These people had worked on those projects for years. They were already the fastest person in the room. Drop me into a codebase I've never opened, and I suspect that number moves." },
    { speaker: "contrarian", basis: "source", text: "It might, and METR says so. But here's the part that keeps me up. Before starting, they predicted AI would save them 24%. Afterwards, slower, they still believed they'd gained about 20%. Their own gut was wrong twice." },
    { speaker: "you", basis: "opinion", text: "So people are bad at estimating time. That isn't news, and it isn't AI's fault. I misjudge how long dinner takes. I don't stop cooking. I just stop promising everyone it will be ready at seven." },
    { speaker: "contrarian", basis: "opinion", text: "But you don't bet your company on dinner. Teams are changing budgets, deadlines and hiring because this feels fast. If the people doing the work can't notice a slowdown, who exactly is going to tell the boss?" },
    { speaker: "you", basis: "source", text: "Then tell the boss the rest of it. Those were early 2025 tools, and METR's own page now says the results are out of date. You're asking me to judge today's kit by a photo of last year's." },
    { speaker: "contrarian", basis: "opinion", text: "I'm asking you to notice the pattern. Every new version arrives with the same promise and the same warm glow. Maybe this one really is quicker. My bet is you'd say so either way, and that's my whole problem." },
    { speaker: "you", basis: "opinion", text: "Fine, but speed was never my main claim. Some mornings the blank page wins. With a tool that sketches a first attempt, I begin. A slow start still beats the brilliant piece of work I never got round to." },
    { speaker: "contrarian", basis: "opinion", text: "That's your best argument, and I'll take it seriously. Starting matters. But then somebody has to read, fix and own what the tool wrote. If that quietly eats the afternoon, you've swapped a hard beginning for a longer ending." },
    { speaker: "you", basis: "opinion", text: "Sometimes, yes. So I'd choose by the job. For strange code, dull chores and first drafts, I want the help. For the project I know by heart, maybe I close the window and trust my own two hands." },
    { speaker: "contrarian", basis: "opinion", text: "Now that I can shake hands on. We agree on this much: measure it, don't guess. Take one task with AI and one without, and write down the times. So, honestly, which one do you think wins?" },
  ],
};

/** The same argument from the other corner, for a demo rematch with the sides swapped. */
const SWAPPED_LINES: Record<FormatId, Omit<ScriptTurn, "kind">[]> = {
  short: [
    { speaker: "you", basis: "source", text: "METR put a clock on experienced developers. With AI they took 19% longer, and they felt 20% faster. Trust the clock." },
    { speaker: "contrarian", basis: "source", text: "Sixteen people, in projects they knew by heart. METR says that may not carry over to the rest of us." },
    { speaker: "you", basis: "opinion", text: "Maybe not. But they were sure they'd sped up. If experts can't tell, why would you and I do better?" },
    { speaker: "contrarian", basis: "opinion", text: "Because speed isn't the only prize. If a tool gets me started on work I'd dodge, that's a win no stopwatch sees." },
    { speaker: "you", basis: "opinion", text: "So we agree on one thing: measure it, don't guess. When did you last time yourself without AI?" },
  ],
  debate: [
    { speaker: "you", basis: "source", text: "I don't trust the feeling that AI makes me faster. METR timed 16 experienced developers on 246 real issues. With AI allowed, the work took 19% longer." },
    { speaker: "contrarian", basis: "source", text: "In projects they'd known for years. That's the hardest place to help anyone. METR says plainly that the result may not carry over to other developers." },
    { speaker: "you", basis: "source", text: "Then look at the other number. Afterwards they still believed they'd been about 20% faster. They couldn't feel the slowdown, even while they were in it." },
    { speaker: "contrarian", basis: "source", text: "Fair hit. But those were early 2025 tools, and METR now says the results are out of date. You don't judge phones by the first one you owned." },
    { speaker: "you", basis: "opinion", text: "I'd judge the next one the same way, with a clock. New tools don't fix old wishful thinking." },
    { speaker: "contrarian", basis: "opinion", text: "Then we agree on this much: measure it, don't guess. Time one task with AI and one without. Which one do you think wins?" },
  ],
  lightning: [
    { speaker: "you", basis: "source", text: "AI made METR's experts 19% slower." },
    { speaker: "contrarian", basis: "source", text: "In code they already knew by heart." },
    { speaker: "you", basis: "source", text: "They swore they were 20% faster." },
    { speaker: "contrarian", basis: "source", text: "With early 2025 tools. That's ancient." },
    { speaker: "you", basis: "opinion", text: "New tools, same old wishful thinking." },
    { speaker: "contrarian", basis: "opinion", text: "Then let's both use a clock. Deal?" },
  ],
  long: [
    { speaker: "you", basis: "source", text: "I don't trust the feeling that AI makes me faster, because somebody checked. METR timed 16 experienced developers on 246 real issues. With AI allowed, the work took 19% longer. The feeling said one thing, and the clock said another." },
    { speaker: "contrarian", basis: "source", text: "In projects they'd known for years. That's the hardest place on earth to help anyone. It's like handing a map to a taxi driver. METR says plainly that the result may not carry over to other developers." },
    { speaker: "you", basis: "source", text: "Then look at the other number, because it's worse. They expected to be 24% faster. Afterwards they still believed they'd been about 20% faster. They couldn't feel the slowdown, even while they were sitting right in it." },
    { speaker: "contrarian", basis: "opinion", text: "Fair hit. But maybe they were feeling something real and giving it the wrong name. Less strain, less dread, fewer dead ends. If a day costs you less, you'll call it quick, even when the clock disagrees." },
    { speaker: "you", basis: "opinion", text: "Then call it pleasant, and I'll happily agree. What bothers me is that people sell it as speed. Managers cut deadlines on the strength of it, and somebody's evening pays for the gap between the promise and the clock." },
    { speaker: "contrarian", basis: "source", text: "That's a problem with managers. And the evidence is ageing. Those were early 2025 tools, and METR now says the results are out of date. You don't judge phones by the first one you owned." },
    { speaker: "you", basis: "opinion", text: "I'd judge the next one the same way, with a clock. New tools don't fix old wishful thinking. If this version really is quicker, a fair test will show it, and I'll be the first to cheer." },
    { speaker: "contrarian", basis: "opinion", text: "And while you wait for the perfect test, the rest of us are learning. Knowing when to lean on a tool is a skill. You don't pick it up from the sidelines, holding a stopwatch and a raised eyebrow." },
    { speaker: "you", basis: "opinion", text: "I'm not on the sidelines. I use it too. I just count the reading, the fixing and the second guessing. Leave those out, and of course it looks like magic. Put them in, and it looks like work." },
    { speaker: "contrarian", basis: "opinion", text: "Work I'd have dodged, though. Some mornings the blank page wins. If a rough first attempt gets me moving, that's worth paying for. No stopwatch ever recorded the project that somebody was too tired to start." },
    { speaker: "you", basis: "opinion", text: "That one I'll give you. Starting counts, and I can't put a number on it. But the moment you say faster, you owe me one. Say it helps you begin, and we have nothing left to fight about." },
    { speaker: "contrarian", basis: "opinion", text: "Deal. Then we agree on this much: measure it, don't guess. Take one task with AI and one without, and write down the times before you form an opinion. Which one do you think wins?" },
  ],
};

/**
 * The canned script. It opens with the person's own words when they said something of their
 * own, and argues from the other corner after a side swap.
 */
export function demoScript(format: FormatId, take: string = DEMO_TAKE): DebateScript {
  const swapped = take === DEMO_POSITIONS.contrarian || Object.values(DEMO_LINES).some((l) => take.startsWith(l[1].text));
  const lines = (swapped ? SWAPPED_LINES : DEMO_LINES)[format].map((t) => ({ ...t }));
  if (!swapped && take !== DEMO_TAKE && take !== DEMO_POSITIONS.you) {
    lines[0].text = clip(take, FORMATS[format].maxWordsPerTurn);
  }
  return {
    title: "Is AI actually making you faster?",
    hook: "They felt 20% faster. The clock said 19% slower.",
    youLabel: swapped ? "Check the clock" : "Worth it anyway",
    contrarianLabel: swapped ? "Worth it anyway" : "Check the clock",
    turns: assignKinds(lines.map((t) => ({ ...t, kind: "rebuttal" as const }))),
    agree: "Measure it. Don't trust the feeling alone.",
    question: "When did you last time yourself without AI?",
  };
}

function clip(text: string, words: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const first = flat.split(/(?<=[.!?])\s/)[0] ?? flat;
  const parts = first.split(" ");
  if (parts.length <= words) return /[.!?]$/.test(first) ? first : `${first}.`;
  return `${parts.slice(0, words).join(" ").replace(/[,;:.]$/, "")}…`;
}

/**
 * A plain template script for when a real page was read but no writing model is connected.
 * It only repeats what the person said and what the page's bullets say.
 */
export function templateScript(args: {
  format: FormatId;
  heat: Heat;
  title: string;
  siteName: string;
  bullets: string[];
  take: string;
}): DebateScript {
  const max = FORMATS[args.format].maxWordsPerTurn;
  const [a, b, c] = [0, 1, 2].map((i) => clip(args.bullets[i] ?? args.bullets[0] ?? args.title, max - 5));
  const opener = { friendly: "I hear you.", spirited: "Hold on.", fierce: "Not so fast." }[args.heat];
  const lines: Omit<ScriptTurn, "kind">[] = [
    { speaker: "you", basis: "opinion", text: clip(args.take, max) },
    { speaker: "contrarian", basis: "source", text: `${opener} The page says: ${a}` },
    { speaker: "you", basis: "source", text: `It also says: ${b}` },
    { speaker: "contrarian", basis: "source", text: `And this part cuts the other way: ${c}` },
    { speaker: "you", basis: "opinion", text: "I still stand by my view, but that's a fair challenge." },
    { speaker: "contrarian", basis: "opinion", text: "We agree people should read the source. Where do you land?" },
  ];
  const turns = lines.slice(0, FORMATS[args.format].turns);
  if (args.format === "short") {
    turns[4] = { speaker: "you", basis: "opinion", text: "We agree people should read the source. Where do you land?" };
  }
  return {
    title: args.title.slice(0, 90),
    hook: clip(args.take, 12),
    youLabel: "Your take",
    contrarianLabel: "The other take",
    turns: assignKinds(turns.filter((t) => countWords(t.text) > 0).map((t) => ({ ...t, kind: "rebuttal" as const }))),
    agree: "Read the source before you pick a side.",
    question: "Where do you land?",
  };
}
