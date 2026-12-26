# Hackathon log

- **Project:** Two Takes
- **Event:** Build Break
- **What it does:** Turns a link and your opinion into a short split-screen video debate between two AI presenters.
- **Live app:** https://two-takes-five.vercel.app
- **Repo:** https://github.com/danapandaa-tech/Two-Takes
- **Frontend:** Vercel
- **Convex deployment:** https://greedy-egret-641.convex.cloud
- **Components:** none
- **Partner stack:** convex, firecrawl, assemblyai, sentry, workos
- **Convex features:** schema, tables, indexes, queries, mutations, actions, scheduled functions, crons, file storage, realtime queries
- **Auth:** WorkOS AuthKit. Watching and voting need no account
- **AI models:** openrouter/auto, assemblyai-tts-1-1, assemblyai-stt-3-7, fabric-2.0
- **Started:** 2026-12-25T11:26:54Z
- **Last updated:** 2026-12-26T04:35:49Z

## Partner evidence

- **Convex:** database, file storage, scheduled render jobs, a rescue cron and live votes (`convex/schema.ts`, `convex/pipeline.ts`, `convex/render.ts`, `convex/crons.ts`, `convex/votes.ts`)
- **Firecrawl:** reads the pasted link into clean text, run live (`convex/scrape.ts`)
- **AssemblyAI:** gives the presenters their voices and times the captions, run live. It also transcribes spoken takes, which has only been tested with a stand-in (`convex/transcribe.ts`, `convex/lib/clips/veed.ts`)
- **Sentry:** catches browser and server errors, run live on the public site. Each pipeline step also sends a timing, checked live for the page-reading step (`src/main.tsx`, `convex/lib/sentry.ts`)
- **WorkOS:** AuthKit sign-in, checked by Convex, so each person's debates stay in their own library. Run live on the public site (`src/lib/session.tsx`, `convex/auth.config.ts`, `convex/lib/identity.ts`)

Wired in, but no real clip made yet, so not counted in the stack above:

- **Hedra:** optional clip service for voices, talking clips and generated portraits, used when its key is set or a visitor films on their own Hedra key. Its API has answered us, but no Hedra clip has been filmed (`convex/lib/clips/hedra.ts`, `convex/lib/clips/index.ts`)

## Log

### 2026-12-25
Set up the debate from link to finished clips: source, take, script, casting and
one render job per turn. Services without a key use a stand-in, so the whole flow
runs locally. Convex features: schema, indexes, queries, mutations, actions,
scheduled functions, crons, file storage (`convex/schema.ts`, `convex/pipeline.ts`).

### 2026-12-25
Moved clips to Hedra Avatar behind a small provider interface. Drew four original
presenters, voiced an example debate, and built the studio, split-screen player,
MP4 download, share page, live voting and library
(`convex/lib/clips/hedra.ts`, `src/pages/Studio.tsx`, `src/components/Player.tsx`).

### 2026-12-25
Added 38 tests for scripts, captions, votes, safety rules and render retries, and
improved the player on phones. Everything has run locally in demo mode. No real
partner service has been called with a key yet (`tests/pipeline.test.ts`, `vercel.json`).

### 2026-12-25
Added VEED Fabric as a second clip service, with AssemblyAI text-to-speech giving
the presenters their voices. Whichever service has its keys films the debate.
Rehearsed both against stand-in servers built from their published APIs. No real
clip has been filmed yet (`convex/lib/clips/veed.ts`, `scripts/fake-veed.mjs`).

### 2026-12-25
First real run. Firecrawl read a Wikipedia page, OpenRouter wrote the script,
AssemblyAI voiced it and VEED filmed two turns, both on the first attempt. Added a
shared daily allowance for AI steps and put the app live on Convex and Vercel. The
live site shows the filmed debate, and new debates there use stand-in clips
(`convex/render.ts`, `convex/debates.ts`, `docs/test-debate.mp4`).

### 2026-12-25
Switched on Sentry for the live site and checked it with a test error in the browser,
a real unreadable page on the server and a timed page read
(`src/main.tsx`, `convex/lib/sentry.ts`).

### 2026-12-26
Switched on WorkOS AuthKit sign-in, first locally and then on the live site. Fixed
Convex refusing valid sign-ins: WorkOS names the environment's default application
as the issuer, whichever application a person signs in through. Anyone can still
watch and vote signed out (`convex/auth.config.ts`, `src/lib/session.tsx`).

### 2026-12-26
Signed-in visitors can now film on their own VEED or Hedra key, with an estimated
price shown first. The key is kept only while that debate films, then deleted, and
never falls back to ours. Rehearsed both services against stand-in servers, filmed a
real two-line VEED round this way, and saw both real services refuse a made-up key.
Added 5 tests, 46 in all (`convex/lib/filming.ts`, `convex/render.ts`,
`src/components/OwnKey.tsx`, `tests/pipeline.test.ts`).

### 2026-12-26
Added a 3-minute, 12-turn debate that films only on the visitor's own key, with a
rough price on the format card and an estimate from the script before filming. Clips
now queue when a service is busy. Rehearsed at full length with stand-in clips,
including the queue and the single-MP4 download. The real script writer produced a
12-turn script, but no real 3-minute film has been made. 51 tests in all
(`shared/formats.ts`, `convex/render.ts`, `convex/clips.ts`, `src/pages/Studio.tsx`).
