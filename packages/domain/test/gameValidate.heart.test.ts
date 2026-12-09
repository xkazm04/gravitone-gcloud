import { describe, expect, it } from "vitest";

import { parseGame } from "../src/game.schema.ts";
import type { Game } from "../src/game.ts";
import { validateGame, WARNING_KINDS, type FindingKind } from "../src/gameValidate.ts";
import { choice, screen } from "./fixtures/game.clean.ts";
import { DATE, bendDate, heartFlag } from "./fixtures/game.date.ts";

// THE HEART AND THE LIVE WORLD'S FINDINGS (spark dating-sim WP-A), beyond the one bent fixture per kind in
// ./gameValidate.test.ts: the clean dating game, each rule's other faults, and the warnings while a mechanic is off.

const all = (g: Game): FindingKind[] => validateGame(g).map((f) => f.kind);
const off = (g: Game, id: "heart" | "world"): Game => {
  const { [id]: _m, ...rest } = g.mechanics ?? {};
  return { ...g, mechanics: rest };
};
const flags = (...f: Game["flags"]): Game => ({ ...DATE, flags: f });

describe("the clean dating game", () => {
  it("passes the door and yields nothing", () => {
    expect(parseGame(DATE).ok).toBe(true);
    expect(validateGame(DATE)).toEqual([]);
  });
  it("a heart value read by a choice is no lone use and no read before a write", () => {
    const g = bendDate("s-3", (s) => ({ ...s, choices: [...s.choices, choice("c9", "s-6", { when: { flag: "heart-ada-comfort", op: "lt", value: 1 } })] }));
    expect(all(g)).toEqual([]);
  });
});

describe("heart flags", () => {
  it("an unknown value, a role with no heart card, the wrong name, a flag under a heart name with no heart", () => {
    expect(all(flags(heartFlag("interest"), heartFlag("comfort"), heartFlag("lust", { name: "heart-ada-lust" })))).toEqual(["heart-flag-bad"]);
    const noCard: Game = { ...flags(heartFlag("interest"), heartFlag("comfort"), heartFlag("comfort", { name: "heart-bob-comfort", about: "bob" })), roles: [...DATE.roles, { id: "bob", name: "Bob", card: "A man." }] };
    expect(all(noCard)).toEqual(["heart-flag-bad"]);
    expect(all(flags(heartFlag("interest"), heartFlag("comfort"), heartFlag("comfort", { name: "ada-comfort" })))).toEqual(["heart-flag-bad"]);
    const bare = heartFlag("comfort");
    const { heart: _h, about: _a, ...plain } = bare;
    // Not a heart flag, so the ask's read of it is an ordinary read, before any write and alone.
    expect(validateGame(flags(heartFlag("interest"), plain)).map((f) => [f.kind, f.at])).toEqual([
      ["heart-flag-bad", "heart-ada-comfort"],
      ["flag-read-before-write", "heart-ada-comfort"],
      ["flag-singleton", "heart-ada-comfort"],
    ]);
  });
  it("an unknown role is about-unknown-role, a bool one bad-bounds, an initial past max bad-bounds: one finding each", () => {
    const g = flags(heartFlag("interest"), heartFlag("comfort"), heartFlag("comfort", { name: "heart-zoe-comfort", about: "zoe" }));
    expect(all(g)).toEqual(["about-unknown-role"]);
    expect(validateGame(g)[0]?.message).toContain("heart flag");
    expect(all(flags({ name: "heart-ada-interest", type: "bool", initial: false, about: "ada", heart: "interest" }, heartFlag("comfort")))).toEqual(["bad-bounds", "flag-out-of-domain"]);
    expect(all(flags(heartFlag("interest", { initial: 9 }), heartFlag("comfort")))).toEqual(["bad-bounds"]);
  });
  it("min other than 0 is wrong bounds", () => {
    expect(all(flags(heartFlag("interest", { min: 1, initial: 1 }), heartFlag("comfort")))).toEqual(["heart-flag-bad"]);
  });
});

describe("the ask", () => {
  it("to a role the game lacks, to a role with no heart card, with a third choice", () => {
    const ask = DATE.screens[3]?.ask;
    if (ask === undefined) throw new Error("DATE asks on s-4");
    expect(all(bendDate("s-4", (s) => ({ ...s, ask: { ...ask, roleId: "zoe" } })))).toEqual(["ask-bad"]);
    const withBob: Game = { ...DATE, roles: [...DATE.roles, { id: "bob", name: "Bob", card: "A man." }] };
    expect(all(bendDate("s-4", (s) => ({ ...s, ask: { ...ask, roleId: "bob" } }), withBob))).toEqual(["ask-bad"]);
    expect(all(bendDate("s-4", (s) => ({ ...s, choices: [...s.choices, choice("wait", "s-3")] })))).toEqual(["ask-bad"]);
  });
  it("its condition is a read: an undeclared flag is flag-undeclared (and, used once, a singleton)", () => {
    const ask = { roleId: "ada", yes: { flag: "heart-ada-lust", op: "gt", value: 1 } } as const;
    expect(all(bendDate("s-4", (s) => ({ ...s, ask })))).toEqual(["flag-undeclared", "flag-singleton"]);
  });
});

describe("the live world", () => {
  it("no landmark, a beat twice, no ask, an ask no path reaches", () => {
    const flat = { ...DATE, screens: DATE.screens.map(({ landmark: _l, ...s }) => s) };
    expect(all(flat)).toEqual(["world-bad"]);
    expect(all(bendDate("s-3", (s) => ({ ...s, landmark: { beat: 2, withinScenes: 1 } })))).toEqual(["world-bad"]);
    expect(validateGame(bendDate("s-3", (s) => ({ ...s, landmark: { beat: 2, withinScenes: 1 } })))[0]).toMatchObject({ screenId: "s-3" });
    expect(all(bendDate("s-4", ({ ask: _a, ...s }) => s))).toEqual(["world-bad"]);
    const stray: Game = {
      ...bendDate("s-4", ({ ask: _a, ...s }) => s),
      screens: [...bendDate("s-4", ({ ask: _a, ...s }) => s).screens, screen("s-9", [choice("yes", "s-5"), choice("no", "s-6")], { ask: { roleId: "ada", yes: { flag: "heart-ada-interest", op: "gt", value: 3 } } })],
    };
    expect(all(stray)).toEqual(["orphan", "world-bad"]);
  });
  it("without heart, no ask is asked for", () => {
    expect(all(off(bendDate("s-4", ({ ask: _a, ...s }) => s, { ...DATE, roles: DATE.roles.map(({ heart: _h, ...r }) => r), flags: [] }), "heart"))).toEqual([]);
  });
});

describe("mechanic-off, a warning", () => {
  it("heart off: the heart card, each heart flag and the ask warn, nothing else", () => {
    const g = off(DATE, "heart");
    expect(validateGame(g).map((f) => [f.kind, f.at ?? f.screenId])).toEqual([
      ["mechanic-off", "heart-ada-interest"],
      ["mechanic-off", "heart-ada-comfort"],
      ["mechanic-off", "ada"],
      ["mechanic-off", "s-4"],
    ]);
  });
  it("world off: each landmark and the world warn", () => {
    const g = off(DATE, "world");
    expect(all(g)).toEqual(["mechanic-off", "mechanic-off", "mechanic-off", "mechanic-off", "mechanic-off"]);
    expect(validateGame(g).every((f) => WARNING_KINDS.has(f.kind))).toBe(true);
  });
});
