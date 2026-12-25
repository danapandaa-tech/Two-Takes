"use node";
import * as Sentry from "@sentry/node";
import type { ClipService } from "../../shared/formats";

let started = false;
function start(): boolean {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return false;
  if (!started) {
    Sentry.init({
      dsn,
      environment: process.env.SENTRY_ENVIRONMENT ?? "production",
      tracesSampleRate: 1,
      // Convex reuses a warm process: without this, a second identical failure would be
      // dropped as a duplicate. Source context can't be read there either.
      integrations: (defaults) => defaults.filter((i) => i.name !== "Dedupe" && i.name !== "ContextLines"),
      dataCollection: { userInfo: false, httpBodies: [], httpHeaders: false, cookies: false },
    });
    started = true;
  }
  return true;
}

export type StepName = "scrape" | "transcribe" | "script" | `${ClipService}_generation`;

/** Run one pipeline step inside a Sentry span and report anything it throws. */
export async function step<T>(
  name: StepName,
  attributes: Record<string, string | number | boolean>,
  run: () => Promise<T>,
): Promise<T> {
  if (!start()) return await run();
  try {
    return await Sentry.startSpan({ name, op: `pipeline.${name}`, forceTransaction: true, attributes }, run);
  } catch (error) {
    Sentry.captureException(error, { tags: { step: name }, extra: attributes });
    throw error;
  } finally {
    // The action's process can be frozen the moment it returns.
    await Sentry.flush(2000);
  }
}

/** For failures a provider reports back to us rather than throwing. */
export async function report(name: StepName, message: string, attributes: Record<string, string | number>) {
  if (!start()) return;
  Sentry.captureMessage(message, { level: "error", tags: { step: name }, extra: attributes });
  await Sentry.flush(2000);
}

/** Text that is safe and useful to show the person. Details go to Sentry. */
export function friendly(error: unknown, fallback: string): string {
  return error instanceof UserFacingError ? error.message : fallback;
}
export class UserFacingError extends Error {}
