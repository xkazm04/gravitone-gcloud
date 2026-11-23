// A music failure as a job step's outcome - the one place a MusicError kind becomes money, a
// breaker count or the job's sentence (architect 2026-11-22, vendor-errors-one-mapping). The
// render producers each wrote this by hand (lib/producers/score.ts, lib/sound/sfxJob.ts) and
// stored every failure they would not retry as `unavailable`, the one code their readers took
// to mean "this will pass". The sentence now carries the kind's own code.
import type { StepOutcome } from "@gt/kernel/job-core";

import { MUSIC_CODE, musicRetryable, type MusicDoor, type MusicError } from "./errors.ts";

export function musicOutcome(e: MusicError, door: MusicDoor = "render"): StepOutcome {
  // The meter's refusal is money, never a breaker count.
  if (e.kind === "over-budget") return { kind: "money-stop", message: e.message };
  if (musicRetryable(e.kind, door)) return { kind: "vendor-failure", message: e.message };
  return { kind: "fatal", code: MUSIC_CODE[e.kind], message: e.message };
}
