import type { Heat } from "../../../shared/formats";

/**
 * What Two Takes needs from a video service. ./hedra.ts and ./veed.ts both do this. To try
 * another, write one file that implements this, add it to ./index.ts, and list its name,
 * models and prices in shared/formats.ts: the pipeline, retries, storage, captions and
 * player don't know or care who makes the clips.
 */
export interface ClipMaker {
  /** Used in Sentry spans and logs. */
  models(): { voice: string; video: string; image?: string };
  /** The line, spoken. Services that answer straight away return the audio itself. */
  startVoice(a: { text: string; voiceId: string; heat: Heat }): Promise<{ jobId: string } | Spoken>;
  /** Returns the service's job id, as `startImage` does. */
  startVideo(a: { portrait: Media; audio: Media; heat: Heat }): Promise<string>;
  /** Left out when the service can't draw presenters. */
  startImage?(a: { description: string; key: string }): Promise<string>;
  check(jobId: string): Promise<JobState>;
}
export interface Spoken {
  audio: Blob;
  durationMs?: number;
}
/** Some services take the file itself, others fetch it from a public link. */
export interface Media {
  blob(): Promise<Blob>;
  url(): Promise<string>;
}
export type JobState =
  | { state: "running"; progress?: number }
  | { state: "failed"; code: string; retryable: boolean }
  | { state: "done"; url: string; durationMs?: number };

export class ClipError extends Error {
  constructor(message: string, readonly code: string, readonly retryable: boolean) {
    super(message);
  }
}
/** Some services quote the key back when they refuse it. Error text goes to logs and Sentry. */
export const without = (key: string, text: string) => (key ? text.replaceAll(key, "[key]") : text);
export async function download(url: string): Promise<Blob> {
  // Signed storage link: never send an API key along with it.
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new ClipError("The finished clip could not be downloaded.", "UNAVAILABLE", true);
  return await response.blob();
}
