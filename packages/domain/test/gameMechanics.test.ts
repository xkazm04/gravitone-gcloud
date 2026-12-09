import { describe, expect, it } from "vitest";

import { parseGame } from "../src/game.schema.ts";
import type { Game } from "../src/game.ts";
import { chanceOf, DEFAULT_BANDS, MECHANIC_IDS, MECHANIC_TEMPLATES, MECHANICS, oddsWord, rollOf, type GameMechanics } from "../src/gameMechanics.ts";
import { parseGameMechanics } from "../src/gameMechanics.schema.ts";
import { DEFAULT_PREFS, PREFS_DEFAULTS } from "../src/gameSave.ts";
import { parseGameSave, parsePrefs } from "../src/gameSave.schema.ts";
import { CLEAN, bend } from "./fixtures/game.clean.ts";

// THE MECHANICS CONTRACT (spark game-mechanics WP-0): exact chances, odds words on band edges, and the door reading
// every new key back as written while an old game keeps every new key absent.

const FULL: GameMechanics = {
  counters: { notices: true },
  trust: { notices: false },
  checks: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS },
  flowchart: { marks: true, playFrom: false },
  live: { turnsMax: 5 },
};

const MECHANICAL: Game = bend(
  "s-2",
  (s) => ({
    ...s,
    choices: s.choices.map((c) => (c.id === "c3" ? { ...c, check: { stat: "nerve", target: 8, fail: { to: "s-6", sets: [{ flag: "coins", op: "add", value: -1 }] } } } : c)),
    live: { roleId: "ada", goal: "Get the name of the buyer.", turnsMax: 4, facts: [{ text: "She saw the cart." }, { text: "The buyer was her brother.", secret: true, revealWhen: { flag: "nerve", op: "gt", value: 1 } }] },
  }),
  {
    ...CLEAN,
    flags: [
      ...CLEAN.flags,
      { name: "nerve", type: "int", initial: 0, min: 0, max: 3, show: { label: "Nerve", as: "lamps", up: "Your nerve steadies.", down: "Your nerve slips." } },
      { name: "ada_trust", type: "int", initial: 1, min: 0, max: 4, about: "ada", show: { label: "Ada", as: "word" } },
    ],
    mechanics: FULL,
  },
);

const close = (x: number, y: number): void => {
  expect(x).toBeCloseTo(y, 12);
};

describe("chanceOf is exact", () => {
  it("2d6 by enumeration", () => {
    close(chanceOf("2d6", 0, 7), 21 / 36);
    expect(chanceOf("2d6", 0, 2)).toBe(1);
    expect(chanceOf("2d6", 0, 12)).toBe(1 / 36);
    expect(chanceOf("2d6", 0, 13)).toBe(0);
    close(chanceOf("2d6", 0, 10), 6 / 36);
  });
  it("2d6 with a bonus moves the target", () => {
    close(chanceOf("2d6", 2, 9), 21 / 36);
    expect(chanceOf("2d6", 3, 15)).toBe(1 / 36);
    expect(chanceOf("2d6", -1, 2)).toBe(35 / 36);
    expect(chanceOf("2d6", 10, 5)).toBe(1);
  });
  it("d20 and d100 in closed form, clamped to 0..1", () => {
    expect(chanceOf("d20", 0, 1)).toBe(1);
    expect(chanceOf("d20", 0, 20)).toBe(1 / 20);
    expect(chanceOf("d20", 0, 21)).toBe(0);
    expect(chanceOf("d20", 0, 11)).toBe(0.5);
    expect(chanceOf("d20", 5, 21)).toBe(5 / 20);
    expect(chanceOf("d20", 0, -4)).toBe(1);
    expect(chanceOf("d100", 0, 100)).toBe(1 / 100);
    expect(chanceOf("d100", 0, 101)).toBe(0);
    expect(chanceOf("d100", 0, 1)).toBe(1);
    expect(chanceOf("d100", 10, 51)).toBe(0.6);
  });
  it("a fractional need rounds up and NaN is no chance", () => {
    expect(chanceOf("d20", 0.5, 11)).toBe(0.5);
    expect(chanceOf("d20", 0, Number.NaN)).toBe(0);
  });
});

describe("rollOf", () => {
  it("covers each dice's range, an rng touching 1 included", () => {
    expect(rollOf("2d6", () => 0)).toBe(2);
    expect(rollOf("2d6", () => 0.9999999)).toBe(12);
    expect(rollOf("2d6", () => 1)).toBe(12);
    expect(rollOf("d20", () => 0)).toBe(1);
    expect(rollOf("d20", () => 0.5)).toBe(11);
    expect(rollOf("d100", () => 0.999)).toBe(100);
  });
  it("2d6 draws twice", () => {
    const rs = [0, 0.5];
    expect(rollOf("2d6", () => rs.shift() ?? 0)).toBe(1 + 4);
  });
});

describe("oddsWord", () => {
  it("a band's upTo is its own; just past it is the next", () => {
    expect(oddsWord(0, DEFAULT_BANDS)).toBe("desperate");
    expect(oddsWord(0.34, DEFAULT_BANDS)).toBe("desperate");
    expect(oddsWord(0.3401, DEFAULT_BANDS)).toBe("risky");
    expect(oddsWord(0.67, DEFAULT_BANDS)).toBe("risky");
    expect(oddsWord(0.6701, DEFAULT_BANDS)).toBe("likely");
    expect(oddsWord(1, DEFAULT_BANDS)).toBe("likely");
    expect(oddsWord(chanceOf("2d6", 0, 7), DEFAULT_BANDS)).toBe("risky");
  });
  it("no bands, no word", () => {
    expect(oddsWord(0.5, [])).toBe("");
  });
});

describe("the registry", () => {
  it("defines every mechanic, and its defaults pass the door", () => {
    expect(Object.keys(MECHANICS).sort()).toEqual([...MECHANIC_IDS].sort());
    for (const k of MECHANIC_IDS) {
      expect(MECHANICS[k].id).toBe(k);
      expect(MECHANICS[k].what.split(/\s+/).length).toBeLessThanOrEqual(12);
      expect(parseGameMechanics({ [k]: MECHANICS[k].defaults }).ok).toBe(true);
    }
  });
  it("offers the three templates, each passing the door", () => {
    expect(MECHANIC_TEMPLATES.map((t) => t.id)).toEqual(expect.arrayContaining(["detective", "relationships", "classic"]));
    for (const t of MECHANIC_TEMPLATES) expect(parseGameMechanics(t.mechanics).ok).toBe(true);
    expect(Object.keys(MECHANIC_TEMPLATES.find((t) => t.id === "classic")?.mechanics ?? {})).toEqual(["flowchart"]);
    expect(MECHANIC_TEMPLATES.find((t) => t.id === "detective")?.mechanics.checks?.odds).toBe("words");
  });
});

describe("the door", () => {
  it("reads a game with every new key back exactly", () => {
    expect(parseGame(structuredClone(MECHANICAL))).toEqual({ ok: true, value: MECHANICAL });
  });
  it("keeps absent keys absent", () => {
    const r = parseGame(structuredClone(CLEAN));
    if (!r.ok) throw new Error(r.error.message);
    expect("mechanics" in r.value).toBe(false);
    for (const f of r.value.flags) for (const k of ["min", "max", "show", "about"]) expect(k in f).toBe(false);
    for (const s of r.value.screens) {
      expect("live" in s).toBe(false);
      for (const c of s.choices) expect("check" in c).toBe(false);
    }
    expect(parseGameMechanics({})).toEqual({ ok: true, value: {} });
  });
  it.each([
    ["one band", [{ upTo: 1, word: "sure" }]],
    ["six bands", [0.1, 0.2, 0.3, 0.4, 0.5, 1].map((upTo) => ({ upTo, word: "w" }))],
    ["descending", [{ upTo: 0.6, word: "a" }, { upTo: 0.3, word: "b" }, { upTo: 1, word: "c" }]],
    ["a repeated edge", [{ upTo: 0.5, word: "a" }, { upTo: 0.5, word: "b" }, { upTo: 1, word: "c" }]],
    ["last short of 1", [{ upTo: 0.4, word: "a" }, { upTo: 0.9, word: "b" }]],
    ["a long word", [{ upTo: 0.5, word: "x".repeat(25) }, { upTo: 1, word: "b" }]],
    ["a blank word", [{ upTo: 0.5, word: " " }, { upTo: 1, word: "b" }]],
  ])("refuses bands with %s", (_, bands) => {
    expect(parseGameMechanics({ checks: { dice: "2d6", odds: "words", bands } }).ok).toBe(false);
  });
  it("refuses a bad shape or limit", () => {
    expect(parseGameMechanics({ live: { turnsMax: 9 } }).ok).toBe(false);
    expect(parseGameMechanics({ counters: {} }).ok).toBe(false);
    expect(parseGameMechanics({ dice: "2d6" }).ok).toBe(false);
    expect(parseGame({ ...MECHANICAL, flags: [{ name: "x", type: "int", initial: 0, min: 0.5 }] }).ok).toBe(false);
    const longFacts = bend("s-3", (s) => ({ ...s, live: { roleId: "ada", goal: "g", turnsMax: 2, facts: Array.from({ length: 13 }, () => ({ text: "f" })) } }));
    expect(parseGame(longFacts).ok).toBe(false);
  });
  it("leaves whole-game rules to the findings: bounds around a wrong initial still parse", () => {
    expect(parseGame({ ...CLEAN, flags: [{ name: "x", type: "int", initial: 9, min: 0, max: 3, about: "nobody" }] }).ok).toBe(true);
  });
});

describe("saves and prefs", () => {
  it("a checked step keeps its roll; an old step still reads", () => {
    const AT = "2026-12-09T10:00:00.000Z";
    const save = { v: 1, slug: "clean-game", rev: AT, slot: "1", at: AT, playMs: 0, screenId: "s-4", play: { walk: [{ screen: "s-2", flags: {} }, { screen: "s-4", flags: {}, via: { choice: "c3", label: "Go c3", roll: { value: 9, ok: true } } }, { screen: "s-5", flags: {}, via: { choice: "c7", label: "Go" } }], future: [] } };
    expect(parseGameSave(structuredClone(save))).toEqual({ ok: true, value: save });
  });
  it("old prefs read; new keys are bounded", () => {
    expect(parsePrefs(DEFAULT_PREFS)).toEqual({ ok: true, value: DEFAULT_PREFS });
    const more = { ...DEFAULT_PREFS, waitVoice: false, roleVolumes: { ada: 3 }, box: 7, plainFont: true, notices: false };
    expect(parsePrefs(more)).toEqual({ ok: true, value: more });
    expect(parsePrefs({ ...DEFAULT_PREFS, box: 11 }).ok).toBe(false);
    expect(parsePrefs({ ...DEFAULT_PREFS, roleVolumes: { ada: -1 } }).ok).toBe(false);
    expect(PREFS_DEFAULTS).toEqual({ waitVoice: true, roleVolume: 10, plainFont: false, notices: true });
  });
});

describe("a heart value's meaning", () => {
  it("is optional, trimmed to its bound, and the defaults carry one each", () => {
    const meant = parseGameMechanics({ heart: { values: [{ id: "curiosity", name: "Curiosity", max: 8, what: "she wants to know who he is" }] } });
    expect(meant.ok && meant.value.heart?.values[0]?.what).toBe("she wants to know who he is");
    expect(parseGameMechanics({ heart: { values: [{ id: "curiosity", name: "Curiosity", max: 8 }] } }).ok).toBe(true);
    expect(parseGameMechanics({ heart: { values: [{ id: "curiosity", name: "Curiosity", max: 8, what: "x".repeat(121) }] } }).ok).toBe(false);
    expect(MECHANICS.heart.defaults.values.every((v) => (v.what ?? "").length > 0)).toBe(true);
  });
});
