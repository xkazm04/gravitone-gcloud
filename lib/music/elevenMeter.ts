// The music meter: the chokepoint every ElevenLabs music and SFX call passes through.
// SERVER ONLY, as the rest of lib/music. Speech has its own ceiling and its own
// wrapper (./elevenSpeech.ts `meteredTts`), built on the same three steps.

import { releaseMusic, reserveMusic, settleMusic } from "./budget";
import { BILLED_KINDS, MusicError } from "./errors";
import { logCall } from "./log";
import { priceCall, type MusicOp } from "./pricing";

/* ── THE CHOKEPOINT ─────────────────────────────────────────────────────────
 *
 * Every vendor call in this engine goes through `metered`, and the eleven*.ts
 * modules are the only files that call the vendor — so there is nowhere to forget it. lib/imaging
 * puts the same gate in its router; music has no router, so the adapter IS the
 * chokepoint, and it is stated here rather than left to be noticed.
 *
 * Three things happen around each call, in this order:
 *
 *   1. THE CEILING REFUSES BEFORE THE VENDOR IS TOUCHED, OR HOLDS THE SECONDS.
 *      `reserveMusic` throws `over-budget` (HTTP 402) with nothing billed.
 *      Refusing rather than billing is the entire distinction — a meter you can
 *      read but not enforce is a dashboard. When it admits the call it HOLDS the
 *      seconds until the vendor answers: a check that held nothing let two
 *      renders that each fit both pass against the same total (card IMG-A
 *      stage 2).
 *   2. THE HOLD IS SETTLED into a booked row when the vendor rendered, and
 *      released with nothing booked when it did not.
 *   3. ONE GREPPABLE LINE is written, whatever happened.
 */

/**
 * WHICH FAILURES THE VENDOR STILL BILLS FOR.
 *
 * A refusal, a rate-limit, a rejected key or a request this adapter never sent
 * consumed no renderer time and cost nothing — booking them would let a 401
 * loop eat a ceiling it never spent. But a `timeout` mid-body or a
 * `bad-response` means the render RAN and the vendor will charge for it; those
 * are exactly the calls whose absence made imaging's meter under-read during an
 * incident, which is the worst shape a meter can have.
 *
 * Exported so the budget probe asserts on the real set rather than a copy.
 */
export const BILLED_ON_FAILURE: ReadonlySet<string> = BILLED_KINDS;

export async function metered<T>(
  op: MusicOp,
  /** Seconds of audio requested — the metered quantity. See lib/music/budget.ts
   *  for why this engine's ceiling is denominated in seconds and not dollars. */
  seconds: number,
  model: string,
  run: () => Promise<T>,
): Promise<T> {
  // OUTSIDE the try on purpose: a budget refusal is not a call, so it must not
  // be booked or logged as one. budget.ts writes its own `[music] budget
  // refused ...` line, which is where a refusal belongs.
  const hold = await reserveMusic(seconds);

  const started = Date.now();
  try {
    const out = await run();
    // A zero-second call (a free plan draft) asked for no audio: it books
    // nothing and is not counted as unmetered, as before holds existed.
    if (seconds > 0) await settleMusic(hold, { seconds, op, model, outcome: "served" });
    const quote = priceCall({ op, model, seconds });
    logCall({
      op,
      ms: Date.now() - started,
      seconds,
      model,
      basis: quote.basis,
      credits: quote.credits,
      usd: quote.usd,
    });
    return out;
  } catch (e) {
    const err =
      e instanceof MusicError ? e : new MusicError("failed", `The ${op} call failed unexpectedly.`);
    if (seconds > 0 && BILLED_ON_FAILURE.has(err.kind))
      await settleMusic(hold, { seconds, op, model, outcome: "failed" });
    logCall({ op, ms: Date.now() - started, seconds, kind: err.kind, message: err.message });
    throw err;
  } finally {
    // Whatever was not settled above rendered nothing the vendor bills: a
    // rejected key, a refusal, a rate limit, a request that never left. Its
    // seconds go back with nothing booked. After a settle this is a no-op.
    await releaseMusic(hold);
  }
}
