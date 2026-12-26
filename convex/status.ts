import { query } from "./_generated/server";
import { clipService, isLive, missingClipKeys, ownKeyModels, sentryLive, videoModel, workosLive } from "./lib/providers";

/** Which services are real right now. Booleans only, never a key. */
export const providers = query({
  args: {},
  handler: async () => ({
    workos: workosLive(),
    firecrawl: isLive("firecrawl"),
    assemblyai: isLive("assemblyai"),
    llm: isLive("llm"),
    clips: isLive("clips"),
    clipService: clipService(),
    /** Names only, so the demo badge can say what to add. */
    missingClipKeys: missingClipKeys(),
    sentry: sentryLive(),
    videoModel: videoModel(),
    /** What each service would film with on a visitor's own key, or null where that isn't possible. */
    ownKeyModels: ownKeyModels(),
  }),
});
