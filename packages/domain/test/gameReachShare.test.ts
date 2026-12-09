import { describe, expect, it } from "vitest";

import { NARRATOR, type Game, type Line } from "../src/game.ts";
import { DEFAULT_BANDS } from "../src/gameMechanics.ts";
import { checkAt } from "../src/gamePlay.ts";
import { PLAY_STEPS, reachOf, reachStop } from "../src/gameReachShare.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// WHERE RANDOM PLAYERS GO (tiger S3): seeded random plays through the engine's step function. A fork splits plays evenly
// whatever a choice is called, a dice check splits them at its own odds, a `once` choice is gone once taken, the same seed
// gives the same answer, and a listening stop is the most-seen screens that make its share.

const said = (id: string, text: string, extra: Partial<Line> = {}): Line => ({ id, roleId: NARRATOR, text, takes: [], ...extra });
const base = { ...CLEAN, flags: [], mechanics: undefined } as const;
const { mechanics: _drop, ...NO_MECHANICS } = base;

// s-1 forks to s-2 or s-3; s-2 forks again to the endings s-4 and s-5, s-3 runs on to s-5.
const FORK: Game = {
  ...NO_MECHANICS,
  screens: [
    screen("s-1", [choice("a", "s-2"), choice("b", "s-3")], { lines: [said("l1", "1234567890")] }),
    screen("s-2", [choice("c", "s-4"), choice("d", "s-5")], { lines: [said("l2", "12345")] }),
    screen("s-3", [choice("e", "s-5")], { lines: [said("l3", "12345678901234567890")] }),
    screen("s-4", [], { ending: { kind: "good", name: "Out" }, lines: [] }),
    screen("s-5", [], { ending: { kind: "bad", name: "Down" }, lines: [said("l5", "123")] }),
  ],
};

const share = (r: ReturnType<typeof reachOf>, id: string): number => r.screens.find((s) => s.screenId === id)?.share ?? -1;
const ending = (r: ReturnType<typeof reachOf>, id: string): number => r.endings.find((e) => e.screenId === id)?.share ?? 0;

describe("reachOf", () => {
  const r = reachOf(FORK, { runs: 20_000, seed: 7 });
  it("one uniform pick per open way: each side of a fork takes half the plays", () => {
    expect(share(r, "s-1")).toBe(1);
    expect(share(r, "s-2")).toBeCloseTo(0.5, 1);
    expect(share(r, "s-3")).toBeCloseTo(0.5, 1);
    expect(ending(r, "s-4")).toBeCloseTo(0.25, 1);
    expect(ending(r, "s-5")).toBeCloseTo(0.75, 1);
    expect(r.stuck + r.cut).toBe(0);
  });
  it("characters heard per play are each line's characters times the share that hears it", () => {
    expect(r.chars).toBe(38);
    expect(r.heard).toBeCloseTo(10 + 0.5 * 5 + 0.5 * 20 + 0.75 * 3, 0);
    expect(r.screens.find((s) => s.screenId === "s-3")?.heard).toBeCloseTo(10, 0);
  });
  it("the same seed gives the same answer; another seed another one", () => {
    expect(reachOf(FORK, { runs: 5_000, seed: 12_345 })).toEqual(reachOf(FORK, { runs: 5_000, seed: 12_345 }));
    expect(reachOf(FORK, { runs: 5_000, seed: 12_346 })).not.toEqual(reachOf(FORK, { runs: 5_000, seed: 12_345 }));
  });
  it("a line whose condition fails is not heard, and a line is heard once per play however often it comes round", () => {
    const g: Game = {
      ...NO_MECHANICS,
      flags: [{ name: "lap", type: "int", initial: 0, min: 0, max: 3 }],
      screens: [
        screen("s-1", [choice("round", "s-1", { when: { flag: "lap", op: "lt", value: 2 }, sets: [{ flag: "lap", op: "add", value: 1 }] }), choice("out", "s-2", { when: { flag: "lap", op: "gt", value: 1 } })], { lines: [said("l1", "abcd"), said("l9", "zzzzzzzz", { when: { flag: "lap", op: "gt", value: 5 } })] }),
        screen("s-2", [], { ending: { kind: "good", name: "Done" }, lines: [] }),
      ],
    };
    const x = reachOf(g, { runs: 200, seed: 1 });
    expect(x.heard).toBe(4);
    expect(ending(x, "s-2")).toBe(1);
  });
});

describe("a dice check plays at its own odds", () => {
  const g: Game = {
    ...NO_MECHANICS,
    flags: [{ name: "nerve", type: "int", initial: 2, min: 0, max: 3 }],
    mechanics: { checks: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS } },
    screens: [
      screen("s-1", [choice("lie", "s-2", { check: { stat: "nerve", target: 8, fail: { to: "s-3" } } })]),
      screen("s-2", [], { ending: { kind: "good", name: "Believed" } }),
      screen("s-3", [], { ending: { kind: "bad", name: "Caught" } }),
    ],
  };
  it("success takes the check's chance of the plays, fail the rest; one way, not two", () => {
    const odds = checkAt(g, { check: { stat: "nerve", target: 8, fail: { to: "s-3" } } }, { nerve: 2 })?.chance ?? 0;
    expect(odds).toBeCloseTo(26 / 36, 5);
    const x = reachOf(g, { runs: 20_000, seed: 3 });
    expect(ending(x, "s-2")).toBeCloseTo(odds, 1);
    expect(ending(x, "s-3")).toBeCloseTo(1 - odds, 1);
  });
  it("with checks off the choice is plain: every play succeeds", () => {
    const { mechanics: _m, ...plain } = g;
    expect(ending(reachOf(plain, { runs: 500, seed: 3 }), "s-2")).toBe(1);
  });
});

describe("plays end", () => {
  it("a once choice is gone once taken: the loop it closes is left by the other way", () => {
    const g: Game = {
      ...NO_MECHANICS,
      screens: [screen("s-1", [choice("again", "s-1", { once: true }), choice("on", "s-2")]), screen("s-2", [], { ending: { kind: "good", name: "Done" } })],
    };
    const x = reachOf(g, { runs: 2_000, seed: 9 });
    expect(ending(x, "s-2")).toBe(1);
    expect(x.cut).toBe(0);
  });
  it("a taken once choice stays shut: a hub whose only choice is once lets its route out on the second visit", () => {
    // s-1's one choice loops back to s-1 once; spent, no choice is open and the route to s-2 is the way on. A once choice
    // that stayed open would loop until the play is cut.
    const g: Game = {
      ...NO_MECHANICS,
      screens: [screen("s-1", [choice("again", "s-1", { once: true })], { next: [{ id: "r-out", to: "s-2" }] }), screen("s-2", [], { ending: { kind: "good", name: "Done" } })],
    };
    const x = reachOf(g, { runs: 50, seed: 9 });
    expect(ending(x, "s-2")).toBe(1);
    expect(x.cut).toBe(0);
  });
  it("a screen with no way on leaves the play stuck; a loop no die leaves is cut at PLAY_STEPS", () => {
    const stuck: Game = { ...NO_MECHANICS, screens: [screen("s-1", [choice("x", "s-2")]), screen("s-2", [])] };
    expect(reachOf(stuck, { runs: 50, seed: 1 }).stuck).toBe(1);
    const loop: Game = { ...NO_MECHANICS, screens: [screen("s-1", [choice("x", "s-2")]), screen("s-2", [choice("y", "s-1")])] };
    const x = reachOf(loop, { runs: 3, seed: 1 });
    expect(x.cut).toBe(1);
    expect(PLAY_STEPS).toBeGreaterThan(100);
  });
  it("a game with no start plays nothing", () => {
    const { start: _s, ...none } = FORK;
    const x = reachOf(none, { runs: 10, seed: 1 });
    expect(x.endings).toEqual([]);
    expect(x.screens.every((s) => s.share === 0)).toBe(true);
  });
});

describe("reachStop", () => {
  const r = reachOf(FORK, { runs: 20_000, seed: 7 });
  it("the most-seen screens first, until their lines make the share", () => {
    expect(r.screens[0]?.screenId).toBe("s-1");
    // s-1 is 10 of ~24.75 heard, s-5 (three plays in four) adds 2.25: under half, so a side of the fork joins them.
    const half = reachStop(r, 0.5);
    expect(half.screenIds.slice(0, 2)).toEqual(["s-1", "s-5"]);
    expect(half.screenIds.length).toBe(3);
    expect(half.heard).toBeGreaterThanOrEqual(r.heard * 0.5);
    expect(reachStop(r, 0.3).screenIds).toEqual(["s-1"]);
  });
  it("all of it is every screen a line is heard on; a screen no play saw never joins", () => {
    const all = reachStop(r, 1);
    expect(new Set(all.screenIds)).toEqual(new Set(["s-1", "s-2", "s-3", "s-5"]));
    expect(all.chars).toBe(38);
    const { start: _s, ...none } = FORK;
    expect(reachStop(reachOf(none, { runs: 10, seed: 1 }), 0.5).screenIds).toEqual([]);
  });
});
