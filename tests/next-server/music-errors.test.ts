// The music vendor's one classification (lib/music/errors.ts, lib/music/outcome.ts): every kind
// has exactly one code, and whether a call may run again is answered beside the code, never by it.
// This table is the test the decision note asks for (architect 2026-11-22, vendor-errors-one-mapping).
import { isAppError } from "@gt/domain/errors";
import { describe, expect, test } from "vitest";

import { BILLED_ON_FAILURE } from "../../lib/music/elevenlabs.ts";
import { BILLED_KINDS, MUSIC_CODE, MusicError, musicRetryable, musicRetryOf, toAppError, type MusicErrorKind } from "../../lib/music/errors.ts";
import { musicOutcome } from "../../lib/music/outcome.ts";

const KINDS: readonly MusicErrorKind[] = ["no-key", "refused", "over-budget", "rate-limited", "timeout", "bad-response", "bad-request", "failed"];

describe("one code per kind", () => {
  test("the table covers every kind and nothing else", () => {
    expect(Object.keys(MUSIC_CODE).sort()).toEqual([...KINDS].sort());
  });
  test.each([
    ["no-key", "unauthenticated"],
    ["refused", "refused"],
    ["over-budget", "budget"],
    ["rate-limited", "unavailable"],
    ["timeout", "unavailable"],
    ["bad-response", "unavailable"],
    ["bad-request", "invalid"],
    ["failed", "unavailable"],
  ] as const)("%s is %s", (kind, code) => {
    expect(MUSIC_CODE[kind]).toBe(code);
  });
  test("no vendor failure is ever the class that must not fire", () => {
    expect(Object.values(MUSIC_CODE)).not.toContain("internal");
  });
});

describe("the retry answer rides beside the code", () => {
  test("the adapter's billed set is this module's", () => {
    expect(BILLED_ON_FAILURE).toBe(BILLED_KINDS);
  });
  test("voice design never runs a billed failure again, though its code is unavailable", () => {
    for (const kind of BILLED_KINDS) {
      expect(MUSIC_CODE[kind]).toBe("unavailable");
      expect(musicRetryable(kind, "design")).toBe(false);
    }
  });
  test("a refusal, a missing key, a bad request and a money stop are never retried at either door", () => {
    for (const kind of ["refused", "no-key", "bad-request", "over-budget"] as const) {
      expect(musicRetryable(kind, "render")).toBe(false);
      expect(musicRetryable(kind, "design")).toBe(false);
    }
  });
  test("the two doors differ on the timeout alone (the open decision D1)", () => {
    const differing = KINDS.filter((k) => musicRetryable(k, "render") !== musicRetryable(k, "design"));
    expect(differing).toEqual(["timeout"]);
  });
});

describe("the failure as an AppError keeps what it was", () => {
  test("code, sentence, a detail tag and the MusicError as cause", () => {
    const e = toAppError(new MusicError("timeout", "ElevenLabs did not answer in 120 s"));
    expect(isAppError(e)).toBe(true);
    expect(e.code).toBe("unavailable");
    expect(e.message).toBe("ElevenLabs did not answer in 120 s");
    expect(e.detail).toBe("music-timeout");
    expect(e.cause).toBeInstanceOf(MusicError);
  });
  test("the retry answer is read through the cause", () => {
    expect(musicRetryOf(toAppError(new MusicError("timeout", "x")), "design")).toBe(false);
    expect(musicRetryOf(toAppError(new MusicError("rate-limited", "x")), "design")).toBe(true);
    expect(musicRetryOf(new MusicError("failed", "x"), "render")).toBe(true);
  });
  test("a failure that is not the vendor's has no retry answer of this kind", () => {
    expect(musicRetryOf(new Error("EIO"), "render")).toBeUndefined();
  });
});

describe("a render's step outcome", () => {
  test("the meter's refusal is money", () => {
    expect(musicOutcome(new MusicError("over-budget", "spent"))).toEqual({ kind: "money-stop", message: "spent" });
  });
  test("a vendor that may answer next time feeds the breaker", () => {
    expect(musicOutcome(new MusicError("rate-limited", "429"))).toEqual({ kind: "vendor-failure", message: "429" });
  });
  test.each([
    ["refused", "refused"],
    ["no-key", "unauthenticated"],
    ["bad-request", "invalid"],
    ["bad-response", "unavailable"],
  ] as const)("%s is the job's sentence with its own code, %s", (kind, code) => {
    expect(musicOutcome(new MusicError(kind, "m"))).toEqual({ kind: "fatal", code, message: "m" });
  });
});
