// The error taxonomy for the music vendor — same shape as lib/imaging/errors.ts
// and lib/claudeCli.ts on purpose: one class, a `kind` the caller switches on,
// a message already written for a human. The route maps `kind` → HTTP status.
//
// `refused` stays distinct from `failed` here for the same field-tested reason
// as in imaging: a refusal is a routing/spotting decision (the cue reverts to
// refused-silence and the cut says so — see app/_studio/score.ts's cue-2),
// never a retry loop. A music model declining a brief is a first-class outcome
// the Score surface already knows how to render.

import { AppError, isAppError, type AppErrorCode } from "@gt/domain/errors";

export type MusicErrorKind =
  | "no-key"
  | "refused"
  /** The spend ceiling (lib/music/budget.ts) refused this render BEFORE the
   *  vendor was called, so nothing was billed. Distinct from every kind below
   *  it: the vendor was never asked, and the answer will be different once the
   *  rolling window rolls over. HTTP 402 — the same status imaging's
   *  `over-budget` uses, for the same reason. */
  | "over-budget"
  | "rate-limited"
  | "timeout"
  | "bad-response"
  | "bad-request"
  | "failed";

export class MusicError extends Error {
  readonly kind: MusicErrorKind;
  constructor(kind: MusicErrorKind, message: string) {
    super(message);
    this.name = "MusicError";
    this.kind = kind;
  }
}

/* ── The one classification (architect 2026-11-22, vendor-errors-one-mapping) ──
 *
 * A music failure answers TWO questions and they are kept apart: what happened (the taxonomy code)
 * and may the same call run again (the retry answer). Before this they shared one field: voice
 * design wrote a timeout as `internal` so that nothing reading "`unavailable` means retry" would
 * buy it twice, while the render producers stored a refusal as `unavailable` and did not retry it.
 * One code meant "retry me" in one module and "do not" in another.
 */

/** What happened, in the app's taxonomy. A consumer never maps a kind itself. */
export const MUSIC_CODE: Readonly<Record<MusicErrorKind, AppErrorCode>> = {
  "no-key": "unauthenticated",
  refused: "refused",
  "over-budget": "budget",
  "rate-limited": "unavailable",
  timeout: "unavailable",
  "bad-response": "unavailable",
  "bad-request": "invalid",
  failed: "unavailable",
};

/** The failures the vendor charges for: the render ran (lib/music/elevenlabs.ts says why, and
 *  re-exports this as BILLED_ON_FAILURE). */
export const BILLED_KINDS: ReadonlySet<MusicErrorKind> = new Set<MusicErrorKind>(["timeout", "bad-response"]);

/** Which door asked. The two differ on ONE kind, and the difference is an open owner decision
 *  (D1 in the decision note), written here so that it is one line and not two files:
 *  a RENDER (music, sfx, speech through generateTake) retries a timeout, as it always has;
 *  voice DESIGN never retries a billed failure. */
export type MusicDoor = "render" | "design";

const RETRIED: Readonly<Record<MusicDoor, ReadonlySet<MusicErrorKind>>> = {
  render: new Set<MusicErrorKind>(["rate-limited", "failed", "timeout"]),
  design: new Set<MusicErrorKind>(["rate-limited", "failed"]),
};

/** May the same call run again? */
export const musicRetryable = (kind: MusicErrorKind, door: MusicDoor): boolean => RETRIED[door].has(kind);

/** The failure as the app's error: its code, the vendor's sentence, the MusicError as the cause. */
export function toAppError(e: MusicError): AppError {
  return new AppError(MUSIC_CODE[e.kind], e.message, { detail: `music-${e.kind}`, cause: e });
}

/** The retry answer of anything a music call failed with: a MusicError's own, or the one its
 *  AppError carries as cause. Undefined when the failure is not the vendor's. */
export function musicRetryOf(e: unknown, door: MusicDoor): boolean | undefined {
  if (e instanceof MusicError) return musicRetryable(e.kind, door);
  if (isAppError(e) && e.cause instanceof MusicError) return musicRetryable(e.cause.kind, door);
  return undefined;
}

export function statusFor(kind: MusicErrorKind): number {
  switch (kind) {
    case "no-key":
      return 503;
    case "bad-request":
      return 400;
    case "refused":
      return 422;
    case "over-budget":
      return 402;
    case "rate-limited":
      return 429;
    case "timeout":
      return 504;
    default:
      return 502;
  }
}
