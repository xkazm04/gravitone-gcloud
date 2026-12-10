// A SAVED WALK AND A PIN (tiger C1): the walk as it is kept or said (picks with the failed rolls among them), a walk through a
// failed check replayed as it fell, and a pin's expectations judged where its walk ends - failing on the story before the fix
// and passing after. The says' door takes a walk and still takes a say without one.
import { describe, expect, it } from "vitest";

import type { Choice, Game, GameTest, Screen } from "../src/game.ts";
import { parseGame, parseGameSay } from "../src/game.schema.ts";
import { playPicks } from "../src/gameExplore.ts";
import { hereOf } from "../src/gamePlay.ts";
import { pinExpect, pinnedOnly, playTest, walkOf } from "../src/gameWalk.ts";

const AT = "2026-12-09T10:00:00.000Z";
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: "x", locationId: "room", roleIds: [], lines: [], choices: [], ...extra });
const OPEN = [{ flag: "opened", op: "set", value: true }] as const;
const shut = { flag: "opened", op: "eq", value: false } as const;
const done = { flag: "opened", op: "eq", value: true } as const;

/** The letter: opened at s-1 or not; at s-2 it can be steamed open - before the fix, even when it is open already. */
function letter(fixed: boolean): Game {
  const steam: Choice = { id: "steam", label: "Steam it", to: "s-3", sets: [...OPEN], ...(fixed ? { when: shut } : {}) };
  const read: Choice = { id: "read", label: "Read it", to: "s-3", when: done };
  return {
    slug: "letter",
    title: "Letter",
    concepts: [],
    start: "s-1",
    flags: [{ name: "opened", type: "bool", initial: false }],
    roles: [],
    locations: [{ id: "room", name: "Room", card: "A room." }],
    screens: [
      screen("s-1", { choices: [{ id: "open", label: "Open it", to: "s-2", sets: [...OPEN] }, { id: "keep", label: "Keep it", to: "s-2" }] }),
      screen("s-2", { lines: [{ id: "l-1", roleId: "narrator", text: "The seal holds.", takes: [], ...(fixed ? { when: shut } : {}) }], choices: [steam, ...(fixed ? [read] : [])] }),
      screen("s-3", { ending: { kind: "good", name: "Read" } }),
    ],
    createdAt: AT,
    updatedAt: AT,
  };
}

const pin = (picks: readonly string[], expect_: GameTest["expect"]): GameTest => ({ id: "walk-1", name: "pin s-2", picks, expect: expect_, note: "steamed twice" });

describe("a pin", () => {
  it("fails on the story before the fix, on what it pins, and passes after", () => {
    const t = pin(["open"], { screen: "s-2", closed: ["steam"] });
    const before = playTest(letter(false), t);
    expect(before).toEqual({ id: "walk-1", name: "pin s-2", pass: false, screenId: "s-2", faults: [{ kind: "offered", choice: "steam" }] });
    expect(pinnedOnly(before)).toBe(true);
    expect(playTest(letter(true), t)).toMatchObject({ pass: true, faults: [] });
  });
  it("on a line fails while the line is said there, and on a shut choice while it stays shut", () => {
    expect(playTest(letter(false), pin(["open"], { screen: "s-2", unsaid: ["l-1"] })).faults).toEqual([{ kind: "spoken", line: "l-1" }]);
    expect(playTest(letter(true), pin(["open"], { screen: "s-2", unsaid: ["l-1"] })).pass).toBe(true);
    expect(playTest(letter(false), pin(["open"], { screen: "s-2", open: ["read"] })).faults).toEqual([{ kind: "not-offered", choice: "read" }]);
    expect(playTest(letter(true), pin(["open"], { screen: "s-2", open: ["read"] })).pass).toBe(true);
  });
  it("judges nothing where the walk did not arrive: the walk's own fault is the one named", () => {
    const r = playTest(letter(false), pin(["keep", "steam"], { screen: "s-2", closed: ["steam"] }));
    expect(r.faults).toEqual([{ kind: "screen", expected: "s-2" }]);
    expect(pinnedOnly(r)).toBe(false);
  });
  it("expects what was pressed: an open choice closed, a shut one open, a line unsaid, the screen nothing", () => {
    expect(pinExpect(letter(false), "s-2", { picks: ["open"], choiceId: "steam" })).toEqual({ closed: ["steam"] });
    expect(pinExpect(letter(true), "s-2", { picks: ["open"], choiceId: "steam" })).toEqual({ open: ["steam"] });
    expect(pinExpect(letter(false), "s-2", { picks: ["open"], lineId: "l-1" })).toEqual({ unsaid: ["l-1"] });
    expect(pinExpect(letter(false), "s-2", { picks: ["open"] })).toEqual({});
  });
});

describe("a walk through a failed check", () => {
  const dice: Game = {
    ...letter(false),
    mechanics: { checks: { dice: "2d6", odds: "words", bands: [{ upTo: 0.5, word: "risky" }, { upTo: 1, word: "likely" }] } },
    screens: [
      screen("s-1", { choices: [{ id: "climb", label: "Climb", to: "s-2", check: { target: 7, fail: { to: "s-4" } } }] }),
      screen("s-2", { ending: { kind: "good", name: "Over" } }),
      screen("s-4", { choices: [{ id: "again", label: "Again", to: "s-3" }] }),
      screen("s-3", { ending: { kind: "bad", name: "Fell" } }),
    ],
  };
  it("keeps the failed roll, and replays as it fell", () => {
    const fell = playPicks(dice, ["climb", "again"], undefined, [0]);
    const w = fell?.walk ?? [];
    expect(hereOf(w)?.screen).toBe("s-3");
    expect(walkOf(w)).toEqual({ picks: ["climb", "again"], fails: [0] });
    const t: GameTest = { id: "t", name: "fell", picks: ["climb", "again"], fails: [0], expect: { screen: "s-3" } };
    expect(playTest(dice, t).pass).toBe(true);
    const { fails: _f, ...asIfMade } = t;
    expect(playTest(dice, asIfMade).faults).toEqual([{ kind: "pick-closed", pick: "again", index: 1 }]);
  });
  it("is plain picks with no fails key when every roll was made", () => {
    expect(walkOf(playPicks(dice, ["climb"])?.walk ?? [])).toEqual({ picks: ["climb"] });
  });
});

describe("the doors", () => {
  const base = { slug: "letter", turnId: "u-mx1-abcd", text: "steamed twice", focus: "s-2", at: AT };
  it("take a say with its walk, and a say from before pins", () => {
    expect(parseGameSay(base).ok).toBe(true);
    const r = parseGameSay({ ...base, walk: { picks: ["open"], fails: [0], choiceId: "steam" } });
    expect(r.ok && r.value.walk).toEqual({ picks: ["open"], fails: [0], choiceId: "steam" });
    expect(parseGameSay({ ...base, walk: { picks: ["open"], at: AT } }).ok).toBe(false);
    expect(parseGameSay({ ...base, walk: { picks: ["open"], fails: [] } }).ok).toBe(false);
  });
  it("keep a pin in a game: its fails, note and expectations", () => {
    const t: GameTest = { ...pin(["open"], { screen: "s-2", closed: ["steam"], unsaid: ["l-1"] }), fails: [0] };
    const r = parseGame({ ...letter(false), tests: [t] });
    expect(r.ok && r.value.tests).toEqual([t]);
    expect(parseGame({ ...letter(false), tests: [{ ...t, note: "x".repeat(161) }] }).ok).toBe(false);
  });
});
