import { describe, expect, it } from "vitest";

import type { Game } from "../src/game.ts";
import { reconcile } from "../src/gameReconcile.ts";
import type { Walk } from "../src/gamePlay.ts";
import { advance, choose, forward, startPlay } from "../src/gameRun.ts";
import type { GameSave } from "../src/gameSave.ts";
import { CLEAN, bend, choice, screen } from "./fixtures/game.clean.ts";

// A SAVE READ AGAINST AN EDITED GAME (spark game-engine WP-A). The save stands on s-4, its second line up, having come
// s-1 -c1-> s-2 -c3-> s-4, with c9 ahead.

const AT = CLEAN.updatedAt;
const WALK: Walk = [
  { screen: "s-1", flags: { trust: false, coins: 0 } },
  { screen: "s-2", flags: { trust: true, coins: 0 }, via: { choice: "c1", label: "Go c1" } },
  { screen: "s-4", flags: { trust: true, coins: 2 }, via: { choice: "c3", label: "Go c3" } },
];
const save = (play: Partial<GameSave["play"]> = {}): GameSave => ({ v: 1, slug: CLEAN.slug, rev: AT, slot: "1", at: AT, playMs: 0, screenId: "s-4", play: { walk: WALK, lineId: "l4b", future: ["c9"], ...play } });
const without = (id: string, g: Game = CLEAN): Game => ({ ...g, screens: g.screens.filter((s) => s.id !== id) });
function frozen<T>(x: T): T {
  if (typeof x === "object" && x !== null && !Object.isFrozen(x)) {
    Object.freeze(x);
    Object.values(x).forEach(frozen);
  }
  return x;
}
const { lineId: _l, ...up } = save().play;
const choicesUp: GameSave = { ...save(), play: up };

describe("reconcile", () => {
  it("an unedited game loads to the same place, and nothing changed", () => {
    expect(reconcile(frozen(save()), frozen(structuredClone(CLEAN)))).toEqual({ play: { walk: WALK, line: 1, future: ["c9"] }, changes: [] });
    expect(reconcile(choicesUp, CLEAN).play.line).toBe(2);
  });
  it("cuts the walk at the first screen that is gone, and stands where the one before was left", () => {
    const r = reconcile(frozen(save()), frozen(without("s-4")));
    expect(r).toEqual({ play: { walk: WALK.slice(0, 2), line: 2, future: [] }, changes: [{ kind: "walk-cut", screen: "s-4", at: "s-2", steps: 1 }] });
    expect(reconcile(save(), without("s-2"))).toMatchObject({ play: { walk: WALK.slice(0, 1) }, changes: [{ kind: "walk-cut", screen: "s-2", at: "s-1", steps: 2 }] });
  });
  it("starts the game again when the first screen is gone, and says only that", () => {
    const g: Game = { ...without("s-1"), start: "s-3", flags: [{ name: "coins", type: "int", initial: 7 }] };
    expect(reconcile(save(), g)).toEqual({ play: startPlay(g), changes: [{ kind: "restarted", screen: "s-1" }] });
    const { start: _s, ...bare } = without("s-1");
    expect(reconcile(save(), bare).play.walk).toEqual([]);
  });
  it("gives a new flag its initial value, resets one out of its domain and drops an undeclared one, in every step, each told once", () => {
    const g: Game = { ...CLEAN, flags: [{ name: "coins", type: "enum", values: ["few", "many"], initial: "few" }, { name: "mood", type: "int", initial: 3 }] };
    const r = reconcile(frozen(save()), frozen(g));
    expect(r.play.walk.map((st) => st.flags)).toEqual(WALK.map(() => ({ coins: "few", mood: 3 })));
    expect(r.play.walk.map((st) => st.via)).toEqual(WALK.map((st) => st.via));
    expect(r.changes.slice(0, 3)).toEqual([{ kind: "flag-reset", flag: "coins", was: 2, value: "few" }, { kind: "flag-added", flag: "mood", value: 3 }, { kind: "flag-removed", flag: "trust" }]);
  });
  it("finds a line that moved by its id, and starts the screen again when it is gone or no longer spoken", () => {
    const moved = bend("s-4", (s) => ({ ...s, lines: [{ id: "new", roleId: "ada", text: "First.", takes: [] }, ...s.lines] }));
    expect(reconcile(save(), moved)).toMatchObject({ play: { line: 2 }, changes: [] });
    const lost = { play: { line: 0 }, changes: [{ kind: "line-lost", screen: "s-4", line: "l4b" }] };
    expect(reconcile(save(), bend("s-4", (s) => ({ ...s, lines: s.lines.slice(0, 1) })))).toMatchObject(lost);
    expect(reconcile(save(), bend("s-4", (s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, when: { flag: "coins", op: "gt", value: 5 } as const })) })))).toMatchObject(lost);
  });
  it("keeps the last line up, not an empty list of choices, where the choices became a route", () => {
    const g = bend("s-4", (s) => ({ ...s, choices: [], next: [{ id: "r4", to: "s-6" }] }));
    const r = reconcile(choicesUp, g);
    expect(r).toMatchObject({ play: { line: 1, future: [] }, changes: [{ kind: "future-cut", screen: "s-4", way: "c9" }] });
    expect(advance(g, r.play).walk.at(-1)?.screen).toBe("s-6");
  });
  it("keeps the future as far as it can be walked, over routes and `once` choices", () => {
    const g = bend("s-4", (s) => ({ ...s, choices: [choice("again", "s-8", { once: true })] }), { ...CLEAN, screens: [...CLEAN.screens, screen("s-8", [], { next: [{ id: "r8", to: "s-4" }] })] });
    const r = reconcile(save({ future: ["again", "r8", "again"] }), g);
    expect(r).toMatchObject({ play: { future: ["again", "r8"] }, changes: [{ kind: "future-cut", screen: "s-4", way: "again" }] });
    expect(choose(g, r.play, "again").future).toEqual(["r8"]);
    expect(forward(g, { ...r.play, line: 2 }).walk.at(-1)?.screen).toBe("s-8");
  });
});
