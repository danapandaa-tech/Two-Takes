# Two Takes

**Paste a link. Say your take. Watch it get challenged.**

You give Two Takes an article and an opinion. It reads the page, writes a short debate, and films two presenters arguing it out: one makes your case, the other makes the strongest fair case against it. You get a split-screen video with captions, a share page, and a live vote on who won.

Built for [Build Break](https://buildbreak.sh) with Convex, AssemblyAI, Firecrawl, Sentry and WorkOS. Hedra is wired in and switches on when its key is added. Presenters are filmed by [VEED](https://api.veed.io) or [Hedra](https://www.hedra.com), whichever has a key. The build log is in [hackathon.md](hackathon.md).

![Landing page with the example debate](docs/screens/landing.jpg)

| Edit the script | Watch it film | Play and vote |
|---|---|---|
| ![Script editor](docs/screens/script.jpg) | ![Progress board](docs/screens/board.jpg) | ![Share page with voting](docs/screens/share.jpg) |

**Live:** https://two-takes-five.vercel.app. Watch [a debate filmed with VEED and AssemblyAI voices](https://two-takes-five.vercel.app/d/eyv7kj24gtvj). On the live site, page reading and script writing are real. New debates play as a free demo with drawn, silent presenters, or you can film them for real on your own VEED or Hedra key.

## How it works

```mermaid
flowchart LR
  person([You]) -->|sign in| workos[WorkOS AuthKit]
  person -->|link, voice, votes| app[React app]
  app <-->|live queries and mutations| db[(Convex database and files)]
  db -->|scheduled jobs| scrape[Read the page] --> firecrawl[Firecrawl]
  db --> transcribe[Transcribe and time captions] --> assembly[AssemblyAI]
  db --> write[Write the script] --> llm[Claude or OpenRouter]
  db --> film[Film each turn] --> maker{Clip service}
  maker --> veed[VEED video, AssemblyAI voices]
  maker --> hedra[Hedra video, voices, portraits]
  veed & hedra -->|poll until finished| db
  scrape & transcribe & write & film -.->|timings and errors| sentry[Sentry]
  app -.->|errors| sentry
```

1. Firecrawl turns the link into clean text, and the app shows three bullets on what the source says.
2. You record 15 to 90 seconds or type. AssemblyAI transcribes, and you can edit the result. You can also ask for two opposing sides to pick from.
3. Pick a 45-second Short, a 90-second debate, a Lightning round or a 3-minute debate, and how heated it gets. The 3-minute debate films only on your own key.
4. The script is written turn by turn. Edit, cut or rewrite before anything is filmed.
5. Cast both sides: an original preset, your own photo, or someone new from a description (Hedra only).
6. VEED or Hedra films one clip per turn, on the app's key or on yours. With VEED, AssemblyAI speaks the lines. Convex runs the jobs, retries failures and updates the board live.
7. The player runs the clips as one split-screen show. Your browser can stitch them into a single MP4.

## Run it

You need Node 22 or later. No accounts or keys are needed for demo mode.

```bash
npm install
npx convex dev                              # terminal 1; offers a local backend if you have no account
npx convex env set WORKOS_CLIENT_ID demo    # once, in another terminal
npm run dev                                 # terminal 2, then open http://localhost:5173
```

`convex dev` stops with a message about `WORKOS_CLIENT_ID` until you've run the second command.

```bash
npm test             # script length, turn parsing, caption cues, vote counts, safety rules, pipeline states
npm run typecheck
npm run build
```

### Demo mode

Any service without a key gets a stand-in, and the yellow **Demo mode** badge lists which ones. Add a key and that service goes live with no code change. In demo mode every link opens one sample source, and new clips use drawn, silent presenters.

### Filming on your own key

Signed-in visitors can film on their own VEED or Hedra account, whether or not the app has a film key. The page shows an estimated price first. With VEED, the voices still come from the app's AssemblyAI key, so each line counts towards `STEPS_DAILY_CAP`; the app's own filming budget is untouched.

The key is stored in the Convex database only while that debate is filming, and is deleted when filming finishes, fails or gets stuck, or when the debate is deleted. No page can read it back, and it is kept out of logs, Sentry and scheduled job arguments. Whoever runs the Convex project could see it in the database during filming. Retrying a failed clip means pasting it again (`convex/lib/filming.ts`).

The 3-minute debate only films this way, at roughly $18 on VEED or $9 on Hedra by our estimate. Filming it uses 12 steps of `STEPS_DAILY_CAP`. If the service says too much is running at once, the remaining clips queue for up to about 20 minutes. Where the app has no film key of its own, it can also play as a free demo.

### Environment variables

Browser variables go in `.env.local` or in your host's settings:

| Name | What it's for |
|---|---|
| `VITE_CONVEX_URL` | Written for you by `npx convex dev` |
| `VITE_WORKOS_CLIENT_ID` | Turns on WorkOS sign-in |
| `VITE_WORKOS_REDIRECT_URI` | Optional. Defaults to this site plus `/callback` |
| `VITE_SENTRY_DSN` | Browser errors and page timings |

Server variables go in Convex with `npx convex env set NAME` (add `--prod` for production):

| Name | What it's for |
|---|---|
| `WORKOS_CLIENT_ID` | Must always have a value. `demo` means guest sessions. For WorkOS, use the client ID of the environment's default application, even if `VITE_WORKOS_CLIENT_ID` is another one |
| `VEED_API_KEY` | Talking clips on VEED Fabric. Needs `ASSEMBLYAI_API_KEY` too, for the voices |
| `HEDRA_API_KEY` | Talking clips, voices and generated portraits on Hedra |
| `ASSEMBLYAI_API_KEY` | Transcribing takes, timing captions, and presenter voices with VEED |
| `FIRECRAWL_API_KEY` | Reading links |
| `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY` | Writing the script. Anthropic wins if both are set |
| `SENTRY_DSN` | Server errors and step timings |
| `CLIP_PROVIDER` | Optional: `veed` or `hedra`. Without it, whichever has a key films, and Hedra if both do |
| `VIDEO_MODEL` | Optional. VEED: `fabric-2.0` (default), `fabric-1.0-480p`, `fabric-2.0-1080p`. Hedra: `hedra-avatar` (default), `hedra-avatar-540p`, `omnihuman-15` |
| `RENDER_DAILY_CAP_USD`, `RENDER_USER_DAILY_CAP_USD` | Optional spending limits per day. Default 15 for the app, 10 per person |
| `STEPS_DAILY_CAP` | Optional. Page reads, transcripts, scripts, and lines filmed on visitors' own keys, per day for the whole app. Default 300 |
| `ANTHROPIC_MODEL`, `OPENROUTER_MODEL` | Optional model overrides |
| `DEMO_MODE` | Set to `1` to force every stand-in on |

Keys live only in Convex and never reach the browser.

VEED downloads each picture and voice from Convex, so real VEED clips need a Convex cloud deployment. A local backend can't be reached from outside.

### Deploy

`vercel.json` makes Vercel deploy the Convex functions and the site together. Set `WORKOS_CLIENT_ID` on the production Convex deployment first, then give Vercel a `CONVEX_DEPLOY_KEY` and the `VITE_` variables. For WorkOS, add your site's `/callback` address as a redirect and the site itself as an allowed origin.

## How each sponsor is used

| Sponsor | What it does here | Where |
|---|---|---|
| **Convex** | Database, file storage, scheduled render jobs and polling, a rescue cron for stuck debates, and live updates for the board, library and votes | [`convex/schema.ts`](convex/schema.ts), [`convex/debates.ts`](convex/debates.ts), [`convex/pipeline.ts`](convex/pipeline.ts), [`convex/votes.ts`](convex/votes.ts), [`convex/crons.ts`](convex/crons.ts) |
| **WorkOS** | AuthKit sign-in, with tokens checked by Convex | [`src/lib/session.tsx`](src/lib/session.tsx), [`convex/auth.config.ts`](convex/auth.config.ts), [`convex/lib/identity.ts`](convex/lib/identity.ts) |
| **AssemblyAI** | Transcribes your spoken take, gives both presenters their voices when VEED films, and times every caption to those voices | [`convex/transcribe.ts`](convex/transcribe.ts), [`convex/lib/clips/veed.ts`](convex/lib/clips/veed.ts), [`shared/captions.ts`](shared/captions.ts) |
| **Firecrawl** | Turns the link into clean text for the bullets and script | [`convex/scrape.ts`](convex/scrape.ts) |
| **Sentry** | Errors in the browser and on the server, plus `scrape`, `transcribe`, `script` and `veed_generation` or `hedra_generation` spans | [`src/main.tsx`](src/main.tsx), [`convex/lib/sentry.ts`](convex/lib/sentry.ts) |
| **Hedra** | Optional. Films the clips instead of VEED when it has a key, with its own voices, and draws presenters from a description | [`convex/lib/clips/hedra.ts`](convex/lib/clips/hedra.ts) |

VEED makes the talking clips but is not a Build Break sponsor. Its code is in [`convex/lib/clips/veed.ts`](convex/lib/clips/veed.ts).

### Using another video service

The pipeline talks to a small `ClipMaker` interface in [`convex/lib/clips/types.ts`](convex/lib/clips/types.ts): start a voice, start a video, check a job, and optionally draw a portrait. To add a service:

1. Write one file that implements `ClipMaker`, and list it in [`convex/lib/clips/index.ts`](convex/lib/clips/index.ts).
2. Add its name, keys, models and prices to [`shared/formats.ts`](shared/formats.ts), and its name to `clipServiceName` in [`convex/schema.ts`](convex/schema.ts).
3. If it brings its own voices, add them to [`shared/presenters.ts`](shared/presenters.ts).

[`scripts/fake-veed.mjs`](scripts/fake-veed.mjs) and [`scripts/fake-hedra.mjs`](scripts/fake-hedra.mjs) are stand-in servers for trying the live path without a key.

## Responsible use

- **Permission comes first.** You can't upload a photo without ticking "This is me, or I have this person's permission". The answer is stored with the presenter and the debate.
- **No public figures.** Descriptions that ask for a lookalike or name a famous person are refused. The local check covers common phrases and names; with a writing model connected, a second check catches more. Uploaded photos aren't face-matched, so the permission box is the safeguard there.
- **Always labelled.** The player, the share page and the downloaded video all say "AI-generated".
- **The source stays visible.** The player names the source and the share page links to it. Scripts may carry one short credited quote, and long copied passages are rejected.
- **No made-up numbers.** A script using a figure that isn't in the source or your take is rejected and rewritten.
- **Ideas, never people.** The script rules forbid personal attacks, and painful personal topics are held at "friendly".

### Artwork and voices

The four presets (Bex, Juno, Malachi and Prof. Rafferty) are original characters drawn in code for this project, with no real person as a model: see [`scripts/art/`](scripts/art). The example debate was voiced with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), an open model under Apache 2.0. Its source is METR's [study of AI and developer productivity](https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/). The fonts are Anton and Bricolage Grotesque, both under the SIL Open Font License.

## Three-minute demo script

| Time | Show | Say |
|---|---|---|
| 0:00 | Landing page, press play on the example | "Most AI agrees with you. This one argues back, on camera." |
| 0:25 | Paste a link everyone has an opinion on | "Firecrawl reads the page. These three bullets are all either side gets to work from." |
| 0:45 | Record a 15-second take | "I just say what I think, and AssemblyAI writes it down." |
| 1:05 | Pick Lightning round, spirited | "I choose the format and how heated it gets." |
| 1:15 | Script page: change a line, cast both sides | "I can edit any line before it's filmed. That's my own photo, with my permission on record." |
| 1:35 | Roll cameras, show the board | "AssemblyAI gives each side a voice, and VEED films every turn. Convex runs those jobs and updates this board live." |
| 1:55 | Switch to a finished debate and play it | "Here's one I filmed earlier." |
| 2:30 | Share page, vote from a phone | "Anyone can vote, and the score moves live." |
| 2:45 | Sentry trace, then the rematch button | "Sentry times each step. And if I lose, I swap sides and go again." |

Film a debate before you present, because real clips take time to render.
