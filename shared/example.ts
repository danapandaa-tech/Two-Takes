import timing from "./example.json";
import { DEMO_SOURCE, demoScript } from "./demo";

export const EXAMPLE_SHARE_ID = "example";
export const exampleClip = (index: number) => `/example/turn-${index + 1}.mp4`;

/** The debate on the landing page. Its clips are drawn in code and voiced by an open-source model. */
export const EXAMPLE = (() => {
  const script = demoScript("debate");
  return {
    ...script,
    format: "debate" as const,
    heat: "spirited" as const,
    source: DEMO_SOURCE,
    you: "juno",
    contrarian: "rafferty",
    turns: script.turns.map((t, i) => ({ ...t, index: i, ...timing[i] })),
  };
})();
