import { describe, expect, it } from "vitest";

import type { Expr } from "../src/gameExpr.ts";
import { aboutWords, boundsWords, checkWords, liveWords, setWords, showWords, whenWords, type WordsGame } from "../src/gameWords.ts";

// CONDITIONS IN PLAIN WORDS (spark game-engine WP-E), on The Lantern Quarter's own flags and the shapes it has none of.

const bool = (name: string) => ({ name, type: "bool", initial: false }) as const;
const int = (name: string) => ({ name, type: "int", initial: 0 }) as const;
const G: WordsGame = {
  flags: [bool("letter_opened"), bool("latch_trusted"), bool("quill_alive"), bool("warned_mission"), bool("has_key"), bool("fire_set"), bool("seed_bed"), bool("awake"), int("hale_suspicion"), int("cell_size"), { name: "informant", type: "enum", values: ["quill", "latch", "old_man"], initial: "quill" }],
  roles: [{ id: "latch", name: "Latch" }, { id: "quill", name: "Quill" }, { id: "hale", name: "Inspector Hale" }],
};
const is = (flag: string, value: boolean | number | string, op: "eq" | "ne" | "gt" | "lt" = "eq"): Expr => ({ flag, op, value });
const w = (x: Expr): string => whenWords(G, x);

describe("whenWords", () => {
  it("reads a yes-or-no flag as a sentence, both ways round", () => {
    expect(w(is("letter_opened", true))).toBe("only if the letter is opened");
    expect(w(is("letter_opened", false))).toBe("only if the letter is not opened");
    expect(w(is("latch_trusted", true, "ne"))).toBe("only if Latch is not trusted");
    expect(w(is("quill_alive", false, "ne"))).toBe("only if Quill is alive");
    expect(w(is("warned_mission", true))).toBe("only if the mission is warned");
    expect(w(is("awake", false))).toBe("only if not awake");
  });
  it("says a name with no state in it as it stands", () => {
    expect(w(is("has_key", true))).toBe("only if has key: yes");
    expect(w(is("seed_bed", false))).toBe("only if seed bed: no");
  });
  it("compares numbers and names", () => {
    expect(w(is("hale_suspicion", 2, "gt"))).toBe("only if Hale's suspicion is above 2");
    expect(w(is("cell_size", 4, "lt"))).toBe("only if the cell size is below 4");
    expect(w(is("informant", "latch"))).toBe("only if the informant is Latch");
    expect(w(is("informant", "old_man", "ne"))).toBe("only if the informant is not old man");
  });
  it("joins with and / or, brackets what is nested, and carries a not inward", () => {
    const a = is("letter_opened", true);
    const b = is("latch_trusted", true);
    const c = is("hale_suspicion", 2, "gt");
    expect(w({ all: [a, { any: [b, c] }] })).toBe("only if the letter is opened and (Latch is trusted or Hale's suspicion is above 2)");
    expect(w({ not: { all: [a, c] } })).toBe("only if the letter is not opened or Hale's suspicion is not above 2");
    expect(w({ not: { not: a } })).toBe("only if the letter is opened");
    expect(w({ all: [{ any: [a] }, b] })).toBe("only if the letter is opened and Latch is trusted");
  });
  it("leaves an undeclared flag raw: its condition never holds", () => {
    expect(w(is("leter_opened", true))).toBe("only if leter_opened = true");
    expect(w({ not: is("leter_opened", true) })).toBe("only if not leter_opened = true");
  });
});

describe("setWords", () => {
  it("says what a write leaves", () => {
    expect(setWords(G, { flag: "fire_set", op: "set", value: true })).toBe("the fire is set");
    expect(setWords(G, { flag: "hale_suspicion", op: "add", value: 1 })).toBe("Hale's suspicion +1");
    expect(setWords(G, { flag: "cell_size", op: "add", value: -2 })).toBe("the cell size −2");
    expect(setWords(G, { flag: "cell_size", op: "set", value: 3 })).toBe("the cell size is 3");
    expect(setWords(G, { flag: "nope", op: "add", value: 1 })).toBe("nope +1");
  });
});

describe("the mechanics in words", () => {
  it("bounds, both sides or one, and none", () => {
    expect([boundsWords({ min: 0, max: 5 }), boundsWords({ min: 1 }), boundsWords({ max: 6 }), boundsWords({})]).toEqual(["0 to 5", "at least 1", "at most 6", undefined]);
  });
  it("a shown flag with its notices, and trust toward a role", () => {
    expect(showWords({ show: { label: "Suspicion", as: "lamps", up: "Hale's suspicion rises" } })).toBe("Suspicion, as lamps; up: “Hale's suspicion rises”");
    expect(showWords({ show: { label: "Cell", as: "count", down: "One fewer" } })).toBe("Cell, as count; down: “One fewer”");
    expect(showWords({})).toBeUndefined();
    expect([aboutWords(G, { about: "latch" }), aboutWords(G, { about: "nobody" }), aboutWords(G, {})]).toEqual(["trust toward Latch", "trust toward nobody", undefined]);
  });
  it("a check: the dice, the stat, the target, and where a fail goes", () => {
    const fail = { to: "s-23", sets: [{ flag: "hale_suspicion", op: "add", value: 1 }] } as const;
    expect(checkWords({ ...G, flags: [...G.flags, int("nerve")] }, { stat: "nerve", target: 8, fail: { to: "s-23" } })).toBe("roll 2d6 + nerve against 8; on a fail: s-23");
    expect(checkWords({ ...G, mechanics: { checks: { dice: "d20", odds: "exact", bands: [] } } }, { stat: "hale_suspicion", target: 12, fail })).toBe("roll d20 + Hale's suspicion against 12; on a fail: s-23, Hale's suspicion +1");
    expect(checkWords(G, { target: 7, fail: { to: "s-2" } })).toBe("roll 2d6 against 7; on a fail: s-2");
  });
  it("a live screen: who, how long, what they know", () => {
    expect(liveWords(G, { roleId: "hale", goal: "Make him slip.", turnsMax: 4, facts: [{ text: "He keeps a key." }, { text: "He let the lock be.", secret: true }] })).toBe("questioning Inspector Hale, up to 4 turns; 2 facts, 1 secret");
    expect(liveWords(G, { roleId: "ghost", goal: "Ask.", turnsMax: 1, facts: [{ text: "Cold." }] })).toBe("questioning ghost, up to 1 turn; 1 fact");
  });
});
