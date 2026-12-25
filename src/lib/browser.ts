import { ConvexError } from "convex/values";
import { useSyncExternalStore } from "react";

/** A random key kept in this browser. It stands in for an account in demo mode, and marks one voter. */
function browserKey(name: string): string {
  try {
    const saved = localStorage.getItem(name);
    if (saved) return saved;
    const fresh = crypto.randomUUID();
    localStorage.setItem(name, fresh);
    return fresh;
  } catch {
    // Storage is blocked: the key lasts for this visit only.
    return crypto.randomUUID();
  }
}
export const guestKey = browserKey("two-takes-guest");
export const voterKey = browserKey("two-takes-voter");

/** Our own server messages are written for people. Anything else gets a plain fallback. */
export function message(error: unknown): string {
  return error instanceof ConvexError && typeof error.data === "string"
    ? error.data
    : "Something went wrong on our side. Please try again.";
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const m = matchMedia(query);
      m.addEventListener("change", notify);
      return () => m.removeEventListener("change", notify);
    },
    () => matchMedia(query).matches,
  );
}
export const useReducedMotion = () => useMedia("(prefers-reduced-motion: reduce)");

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "debate";
