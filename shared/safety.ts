/**
 * Presenter rules: original people only. This catches the obvious cases before we spend
 * anything. When an LLM key is set, convex/llm.ts runs a second check that knows names.
 */
const LOOKALIKE =
  /\b(looks?\s+(?:just\s+|exactly\s+)?like|look-?alike|resembl\w+|in the (?:style|likeness) of|dressed as|impersonat\w+|deep-?fake|doppelg[aä]nger|spitting image|clone of|based on (?:the )?(?:actor|actress|singer|politician|president|celebrity)|celebrity|famous)\b/i;
const PUBLIC_FIGURES = [
  "elon musk", "donald trump", "joe biden", "kamala harris", "barack obama", "keir starmer",
  "rishi sunak", "boris johnson", "king charles", "prince harry", "meghan markle", "taylor swift",
  "beyonce", "kim kardashian", "kanye west", "oprah", "jeff bezos", "mark zuckerberg", "bill gates",
  "steve jobs", "sam altman", "dario amodei", "satya nadella", "sundar pichai", "tim cook",
  "jensen huang", "joe rogan", "mrbeast", "greta thunberg", "vladimir putin", "volodymyr zelensky",
  "xi jinping", "narendra modi", "emmanuel macron", "angela merkel", "pope francis", "pope leo",
  "cristiano ronaldo", "lionel messi", "david attenborough", "morgan freeman", "tom cruise",
  "tom hanks", "scarlett johansson", "ryan reynolds", "keanu reeves", "leonardo dicaprio",
  "albert einstein", "marilyn monroe", "michael jackson", "elvis presley",
];
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const PRESENTER_RULE =
  "Presenters have to be original people. Describe an age, a style and a setting, not a real or famous person.";

export function checkPresenterDescription(text: string): { ok: true } | { ok: false; reason: string } {
  const t = fold(text).replace(/\s+/g, " ").trim();
  if (t.length < 8) return { ok: false, reason: "Add a little more detail, such as age, clothes and setting." };
  if (t.length > 400) return { ok: false, reason: "Keep the description under 400 characters." };
  if (LOOKALIKE.test(t)) return { ok: false, reason: PRESENTER_RULE };
  if (PUBLIC_FIGURES.some((n) => new RegExp(`\\b${n}\\b`).test(t))) return { ok: false, reason: PRESENTER_RULE };
  if (/\b(child|kid|toddler|baby|teen(?:ager)?|schoolgirl|schoolboy|nude|naked|lingerie)\b/.test(t))
    return { ok: false, reason: "Presenters have to be adults in everyday clothes." };
  return { ok: true };
}

const SENSITIVE =
  /\b(suicid\w*|self-harm|sexual(?:ly)? (?:assault|abuse)|rape|child abuse|domestic (?:abuse|violence)|miscarriage|stillbirth|bereave\w*|obituar\w*|terminal(?:ly)? ill|eating disorder|murder(?:ed)?|funeral|overdose)\b/gi;
/** A page that keeps returning to a painful personal subject stays at "friendly". */
export function looksSensitive(title: string, body: string): boolean {
  if (title.match(SENSITIVE)) return true;
  return (body.slice(0, 20000).match(SENSITIVE)?.length ?? 0) >= 3;
}

/** Only public web pages: no local hosts, private ranges, credentials or odd ports. */
export function normaliseUrl(raw: string): string {
  const text = raw.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    throw new Error("That doesn't look like a link. Try one that starts with https://");
  }
  const host = url.hostname.toLowerCase();
  const isIp = /^[\d.]+$/.test(host) || host.includes(":") || host.startsWith("[");
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.port || isIp ||
      !host.includes(".") || /\.(local|internal|localhost|test|invalid)$/.test(host)) {
    throw new Error("Please use a public web page link.");
  }
  url.hash = "";
  return url.toString();
}
