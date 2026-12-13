// The ElevenLabs wire door: the key, the deadline, the failure taxonomy and the one
// fetch every vendor call in lib/music goes through. SERVER ONLY: reads
// ELEVENLABS_API_KEY, which is never NEXT_PUBLIC_. lib/music/elevenlabs.ts is the
// import surface and states the wire facts; this module imports nothing from it.
//
// The key is read lazily per call, like lib/imaging/env.ts: a route handler
// that booted before .env.local was filled must not hold a stale absence.

import { errorMessage } from "@gt/domain/errors";
import { MusicError } from "./errors";

/** The account's plan, balance and voice slots: the one subscription read (./outputFormat.ts, ./voiceDesign.ts). */
const SUBSCRIPTION_ENDPOINT = "https://api.elevenlabs.io/v1/user/subscription";
/** Music generation is slow; give the vendor room but not forever. */
export const TIMEOUT_MS = 240_000;

/** Safe for any thrown value: a null, a string or a name-less object is not an abort. */
export function isAbort(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError";
}

export const MUSIC_KEY_VAR = "ELEVENLABS_API_KEY";

export function keyOrThrow(): string {
  const v = process.env[MUSIC_KEY_VAR];
  if (!v || !v.trim())
    throw new MusicError(
      "no-key",
      `No ${MUSIC_KEY_VAR} configured — the music engine is off, not broken. Set it server-side.`,
    );
  return v.trim();
}

export function isMusicConfigured(): boolean {
  const v = process.env[MUSIC_KEY_VAR];
  return Boolean(v && v.trim());
}

/**
 * A vendor's non-ok response, classified.
 *
 * ORDER IS THE DEFECT THIS FIXES. Both call sites used to compute
 * `refusal = status === 451 || /moderat|policy|not allowed|prohibited/i.test(detail)`
 * and throw on it BEFORE checking 429 / 401 / 403 — so a definite status was
 * overruled by a fuzzy word match against the vendor's prose. "policy" is
 * ordinary vocabulary in a rate-limit or auth body ("quota policy exceeded",
 * "your API key policy does not allow this model"), and the two outcomes are
 * opposites in this codebase: `refused` is a routing decision the Score surface
 * renders as refused-silence and NEVER retries (see errors.ts), while
 * `rate-limited` is precisely the one a caller should retry with backoff. A
 * throttled request was therefore capable of being recorded as the model
 * declining the brief, permanently, and a rejected key as the same.
 *
 * So: the codes the vendor states outright are read first, and the text
 * heuristic is the LAST resort, reached only for a status that says nothing on
 * its own. 451 stays a refusal by status - that is what the code means.
 */
export function vendorFailure(status: number, detail: string, what: string): MusicError {
  const tail = detail.slice(0, 300);
  if (status === 429) return new MusicError("rate-limited", "Vendor rate limit; retry with backoff.");
  if (status === 401 || status === 403)
    return new MusicError("no-key", `The vendor rejected the key (${status}).`);
  if (status === 451) return new MusicError("refused", `The model declined this ${what}: ${tail}`);
  if (status >= 500) return new MusicError("failed", `Vendor answered ${status}: ${tail}`);
  // Only now, and only for a 4xx that named no reason of its own.
  if (/moderat|policy|not allowed|prohibited/i.test(detail))
    return new MusicError("refused", `The model declined this ${what}: ${tail}`);
  return new MusicError("bad-request", `Vendor answered ${status}: ${tail}`);
}

// `read` consumes the body INSIDE the deadline, for the reason composeCall's
// comment gives (./elevenCompose.ts): the fetch resolves on the response HEAD, and clearing the timer
// there left the body read - the megabyte of audio - with no deadline at all. A
// vendor that answered 200 and stalled mid-stream was not a timeout; it was a
// handler that sat until maxDuration (moonshot backlog Q2, 2026-10-05, pinned by
// tests/golden-path/music-body-deadline.probe.spec.ts).
export async function vendorFetch<T>(url: string, body: unknown, read: (res: Response) => Promise<T>): Promise<T> {
  const key = keyOrThrow();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    try {
      // No body is a GET (lib/music/voiceDesign.ts reads the subscription).
      res = await fetch(url, {
        method: body === undefined ? "GET" : "POST",
        headers: { "xi-api-key": key, "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw new MusicError(
        isAbort(e) ? "timeout" : "failed",
        isAbort(e)
          ? `The vendor did not answer within ${TIMEOUT_MS / 1000}s.`
          : `The vendor could not be reached: ${errorMessage(e)}`,
      );
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw vendorFailure(res.status, detail, "request");
    }
    try {
      return await read(res);
    } catch (e) {
      if (isAbort(e))
        throw new MusicError("timeout", `The vendor began answering but did not finish within ${TIMEOUT_MS / 1000}s.`);
      throw e;
    }
  } finally {
    clearTimeout(timer);
  }
}

/** GET /v1/user/subscription, parsed: the one read the tier (./outputFormat.ts) and the balance (./voiceDesign.ts) share. */
export const readSubscription = (): Promise<unknown> => vendorFetch(SUBSCRIPTION_ENDPOINT, undefined, (res) => res.json() as Promise<unknown>);
