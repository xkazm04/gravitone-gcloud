import { describe, expect, it } from "vitest";

import type { Expr } from "../src/gameExpr.ts";
import { setWords, whenWords, type WordsGame } from "../src/gameWords.ts";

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
