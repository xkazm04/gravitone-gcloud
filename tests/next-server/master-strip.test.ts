// THE MASTER STAGE'S STRIP, ITS WORDS AND ITS KEYS (spark audio-compose-unify S2, look C): the reference says what tone-1
// aimed at and why; a loudness carries its real minus; the after side says the job's state until it exists; a wait reads
// as a person reads one and never goes negative; the kept choice maps onto the A/B's sides and onto the take carried on;
// the A/B's keys are the keymap's `audio.master` rows (A before, B after, Space play), with no other mode's claim on them.
import { describe, expect, it } from "vitest";

import { capsFor } from "@gt/ui/components/keycaps/caps.ts";
import { conflicts } from "@gt/ui/keymap/keymap";
import { KEYMAP } from "@gt/ui/keymap/bindings";

import { MASTER_FIXTURES } from "../../app/(studio)/audio/studio/_master/fixture.ts";
import { afterWords, keptId, keptSide, loudWords, num, refWords, sinceWords } from "../../app/(studio)/audio/studio/_master/words.ts";

describe("the master stage's words", () => {
  it("names the reference and why it was chosen", () => {
    expect(refWords({ kind: "genre", genre: "dream pop", n: 7 })).toEqual({ name: "dream pop", basis: "average of 7 kept local files" });
    expect(refWords({ kind: "misu", reason: "no house genre" }).basis).toBe("album shape · no house genre");
    expect(refWords({ kind: "misu", reason: "under three local files" }).basis).toBe("album shape · under three local files");
  });

  it("writes a loudness with a real minus, and an unmeasured one as unmeasured", () => {
    expect(num(-14.06)).toBe("−14.1");
    expect(num(0)).toBe("0.0");
    expect(loudWords({ lufs: -16.8, dbtp: -1.9, basis: "integrated, whole file" })).toBe("−16.8 LUFS · −1.9 dBTP");
    expect(loudWords(null)).toBe("unmeasured");
  });

  it("says the job's state for the after side until there is one", () => {
    expect(afterWords(MASTER_FIXTURES.none)).toBe("not mastered");
    expect(afterWords(MASTER_FIXTURES.running)).toBe("rendering");
    expect(afterWords(MASTER_FIXTURES.failed)).toBe("failed");
    expect(afterWords(MASTER_FIXTURES["done-genre"])).toBe("−14.1 LUFS · −1.0 dBTP");
  });

  it("reads a wait in seconds, minutes, then hours, and never below zero", () => {
    const t0 = Date.parse("2026-11-22T19:40:00.000Z");
    expect(sinceWords("2026-11-22T19:40:00.000Z", t0 + 12_000)).toBe("12 s");
    expect(sinceWords("2026-11-22T19:40:00.000Z", t0 + 64_000)).toBe("1 min 04 s");
    expect(sinceWords("2026-11-22T19:40:00.000Z", t0 + 7_380_000)).toBe("2 h 03 min");
    expect(sinceWords("2026-11-22T19:40:00.000Z", t0 - 5_000)).toBe("0 s");
    expect(sinceWords("not a time", t0)).toBe("");
  });

  it("maps the keep onto the A/B's sides and the take carried on", () => {
    const kept = MASTER_FIXTURES.kept;
    expect(keptSide(kept)).toBe("after");
    expect(keptId(kept)).toBe("take-fixture-master");
    expect(keptSide({ ...kept, kept: "original" })).toBe("before");
    expect(keptId({ ...kept, kept: "original" })).toBe("take-fixture-src");
    expect(keptSide(MASTER_FIXTURES["done-genre"])).toBeUndefined();
    expect(keptId(MASTER_FIXTURES["done-genre"])).toBeNull();
  });
});

describe("the A/B's keys", () => {
  it("are A before, B after and Space play, in the keymap's audio.master mode", () => {
    expect(capsFor("audio.master", "before")).toEqual(["A"]);
    expect(capsFor("audio.master", "after")).toEqual(["B"]);
    expect(capsFor("audio.master", "play")).toEqual(["Space"]);
    expect(conflicts(KEYMAP).filter((c) => c.a.mode === "audio.master" || c.b.mode === "audio.master")).toEqual([]);
  });
});
