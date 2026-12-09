import { describe, expect, it } from "vitest";

import type { Game } from "../src/game.ts";
import { DEFAULT_BANDS } from "../src/gameMechanics.ts";
import { applySets, checkAt, choose as chooseOn, rulesOf, startWalk, stepsFrom, type Walk } from "../src/gamePlay.ts";
import { reconcile } from "../src/gameReconcile.ts";
import { back, choose, forward, historyOf, rollAhead, startPlay, type Play } from "../src/gameRun.ts";
import type { GameSave } from "../src/gameSave.ts";
import { parseGameSave } from "../src/gameSave.schema.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// THE MECHANICS IN PLAY (spark game-mechanics WP-1): bounds clamp every write, a checked choice is two outcomes while
// checks are on, and a roll is kept on the walk so back, forward and a reload replay it.
//
// s-1 "lie" checks nerve (0..3, starts at 2) against 8: success to s-2 (nerve +5, held at 3), fail to s-3 (heat +2).

const CHECKS = { checks: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS } } as const;
const DICE: Game = {
  ...CLEAN,
  flags: [
    { name: "nerve", type: "int", initial: 2, min: 0, max: 3 },
    { name: "heat", type: "int", initial: 0, min: 0, max: 5 },
  ],
  mechanics: CHECKS,
  screens: [
    screen("s-1", [
      choice("lie", "s-2", { sets: [{ flag: "nerve", op: "add", value: 5 }], check: { stat: "nerve", target: 8, fail: { to: "s-3", sets: [{ flag: "heat", op: "add", value: 2 }] } } }),
      choice("wait", "s-4"),
    ]),
    screen("s-2", [], { ending: { kind: "good", name: "Believed" } }),
    screen("s-3", [choice("on", "s-4")]),
    screen("s-4", [], { ending: { kind: "bad", name: "Caught" } }),
  ],
};
const { mechanics: _m, ...PLAIN } = DICE;
const find = (g: Game) => (id: string) => g.screens.find((s) => s.id === id);
const FAIL = { value: 4, ok: false } as const;
const WIN = { value: 11, ok: true } as const;

describe("bounds clamp every write", () => {
  const b = rulesOf(DICE).bounds;
  it("an add past either bound stops at it, and a set too", () => {
    expect(applySets({ nerve: 2, heat: 0 }, [{ flag: "nerve", op: "add", value: 5 }, { flag: "heat", op: "add", value: -3 }], b)).toEqual({ nerve: 3, heat: 0 });
    expect(applySets({ nerve: 2, heat: 0 }, [{ flag: "heat", op: "set", value: 9 }, { flag: "nerve", op: "set", value: -1 }], b)).toEqual({ nerve: 0, heat: 5 });
  });
  it("without bounds a number runs on, and the state given is never changed", () => {
    const st = { nerve: 2, heat: 0 };
    expect(applySets(st, [{ flag: "nerve", op: "add", value: 5 }])).toEqual({ nerve: 7, heat: 0 });
    expect(applySets(st, [{ flag: "nerve", op: "add", value: 5 }], b)).not.toBe(st);
    expect(st).toEqual({ nerve: 2, heat: 0 });
  });
  it("a one-sided bound holds that side only", () => {
    const g: Game = { ...PLAIN, flags: [{ name: "nerve", type: "int", initial: 2, min: 0 }] };
    expect(applySets({ nerve: 2 }, [{ flag: "nerve", op: "add", value: -9 }], rulesOf(g).bounds)).toEqual({ nerve: 0 });
    expect(applySets({ nerve: 2 }, [{ flag: "nerve", op: "add", value: 90 }], rulesOf(g).bounds)).toEqual({ nerve: 92 });
  });
  it("a screen's own writes on the start are clamped too", () => {
    const g: Game = { ...DICE, screens: DICE.screens.map((s) => (s.id === "s-1" ? { ...s, sets: [{ flag: "heat", op: "add", value: 40 }] } : s)) };
    expect(startWalk(g)?.[0]?.flags).toEqual({ nerve: 2, heat: 5 });
  });
});

describe("a check's chance", () => {
  const lie = DICE.screens[0]?.choices[0] ?? choice("x", "s-1");
  it("adds the stat to 2d6 against the target: nerve 2 needs a 6 or more", () => {
    expect(checkAt(DICE, lie, { nerve: 2 })).toEqual({ chance: 26 / 36, bonus: 2 });
    expect(checkAt(DICE, lie, { nerve: true })).toEqual({ chance: 15 / 36, bonus: 0 });
  });
  it("is nothing with checks off or no check on the choice", () => {
    expect(checkAt({}, lie, { nerve: 2 })).toBeUndefined();
    expect(checkAt({ mechanics: { counters: { notices: true } } }, lie, { nerve: 2 })).toBeUndefined();
    expect(checkAt(DICE, choice("wait", "s-4"), { nerve: 2 })).toBeUndefined();
  });
});

describe("a checked choice is two outcomes", () => {
  const first = startWalk(DICE)?.[0];
  it("stepsFrom yields success then fail, each with its own writes", () => {
    const steps = first === undefined ? [] : stepsFrom(find(DICE), first, undefined, rulesOf(DICE));
    expect(steps.map((s) => [s.screen, s.via, s.flags])).toEqual([
      ["s-2", { choice: "lie", label: "Go lie", roll: { ok: true } }, { nerve: 3, heat: 0 }],
      ["s-3", { choice: "lie", label: "Go lie", roll: { ok: false } }, { nerve: 2, heat: 2 }],
      ["s-4", { choice: "wait", label: "Go wait" }, { nerve: 2, heat: 0 }],
    ]);
  });
  it("with checks off it is a plain choice: its success", () => {
    const steps = first === undefined ? [] : stepsFrom(find(PLAIN), first, undefined, rulesOf(PLAIN));
    expect(steps.map((s) => [s.screen, s.via])).toEqual([
      ["s-2", { choice: "lie", label: "Go lie" }],
      ["s-4", { choice: "wait", label: "Go wait" }],
    ]);
  });
  it("choose goes where the roll says and keeps it; without one it succeeds and keeps none", () => {
    const w: Walk = startWalk(DICE) ?? [];
    expect(chooseOn(DICE, w, "lie", FAIL).at(-1)).toEqual({ screen: "s-3", flags: { nerve: 2, heat: 2 }, via: { choice: "lie", label: "Go lie", roll: FAIL } });
    expect(chooseOn(DICE, w, "lie", WIN).at(-1)).toEqual({ screen: "s-2", flags: { nerve: 3, heat: 0 }, via: { choice: "lie", label: "Go lie", roll: WIN } });
    expect(chooseOn(DICE, w, "lie").at(-1)?.via).toEqual({ choice: "lie", label: "Go lie" });
  });
  it("with checks off a roll is ignored and not kept", () => {
    const w: Walk = startWalk(PLAIN) ?? [];
    expect(chooseOn(PLAIN, w, "lie", FAIL).at(-1)).toEqual({ screen: "s-2", flags: { nerve: 3, heat: 0 }, via: { choice: "lie", label: "Go lie" } });
  });
  it("a fail to a screen the game lacks is refused: the same walk", () => {
    const g: Game = { ...DICE, screens: DICE.screens.filter((s) => s.id !== "s-3") };
    const w: Walk = startWalk(g) ?? [];
    expect(chooseOn(g, w, "lie", FAIL)).toBe(w);
    expect(chooseOn(g, w, "lie", WIN)).toHaveLength(2);
  });
});

describe("a roll is never made twice", () => {
  const p0 = startPlay(DICE) as Play;
  const read = (p: Play): Play => ({ ...p, line: 2 });
  const failed = choose(DICE, read(p0), "lie", FAIL);
  it("back keeps the roll by its step, and forward replays it", () => {
    const b = back(DICE, failed);
    expect(b.rolls).toEqual({ 1: FAIL });
    expect(rollAhead(b, "lie")).toEqual(FAIL);
    expect(rollAhead(b, "wait")).toBeUndefined();
    const f = forward(DICE, b);
    expect(f.walk).toEqual(failed.walk);
    expect(f.walk.at(-1)?.screen).toBe("s-3");
  });
  it("choosing another way drops the rolls with the future", () => {
    const other = choose(DICE, back(DICE, failed), "wait");
    expect(other.future).toEqual([]);
    expect(other).not.toHaveProperty("rolls");
  });
  it("back over a plain choice holds no roll for its index", () => {
    const g = choose(DICE, read(back(DICE, failed)), "wait");
    expect(back(DICE, g)).not.toHaveProperty("rolls");
  });
  it("the history tells the outcome", () => {
    expect(historyOf(DICE, failed).filter((e) => e.kind === "choice")).toEqual([{ kind: "choice", step: 0, screen: "s-1", label: "Go lie", roll: FAIL }]);
  });
});

describe("a reload replays the roll", () => {
  const AT = CLEAN.updatedAt;
  const failed = choose(DICE, { ...(startPlay(DICE) as Play), line: 2 }, "lie", FAIL);
  const save = (play: GameSave["play"]): GameSave => ({ v: 1, slug: DICE.slug, rev: AT, slot: "1", at: AT, playMs: 0, screenId: "s-3", play });
  it("the walk keeps the outcome rolled", () => {
    const r = reconcile(save({ walk: failed.walk, future: [] }), DICE);
    expect(r.play.walk).toEqual(failed.walk);
    expect(r.changes).toEqual([]);
  });
  it("a future through a check ends before it, untold: no roll was saved for it", () => {
    const b = back(DICE, failed);
    const r = reconcile(save({ walk: b.walk, future: b.future }), DICE);
    expect(r.play.future).toEqual([]);
    expect(r.changes).toEqual([]);
    expect(reconcile(save({ walk: b.walk, future: ["lie"] }), PLAIN).play.future).toEqual(["lie"]);
  });
  it("a future roll the save kept is replayed: forward after a reload lands where the roll did", () => {
    const b = back(DICE, failed);
    const r = reconcile(save({ walk: b.walk, future: b.future, rolls: b.rolls ?? {} }), DICE);
    expect(r.play.future).toEqual(["lie"]);
    expect(r.play.rolls).toEqual({ 1: FAIL });
    expect(forward(DICE, r.play).walk.at(-1)?.screen).toBe("s-3");
  });
  it("the kept rolls cross the save door with their keys as a file writes them", () => {
    const b = back(DICE, failed);
    const read = parseGameSave(structuredClone({ ...save({ walk: b.walk, future: b.future }), play: { walk: b.walk, future: b.future, rolls: { "1": FAIL } } }));
    expect(read.ok && reconcile(read.value, DICE).play.rolls).toEqual({ 1: FAIL });
    expect(parseGameSave(structuredClone({ ...save({ walk: b.walk, future: b.future }), play: { walk: b.walk, future: b.future, rolls: { "-1": FAIL } } })).ok).toBe(false);
  });
  it("a kept roll for a step the walk no longer stands at is dropped", () => {
    const b = back(DICE, failed);
    const r = reconcile(save({ walk: b.walk, future: b.future, rolls: { 7: FAIL } }), DICE);
    expect(r.play.future).toEqual([]);
    expect(r.play).not.toHaveProperty("rolls");
  });
  it("a value outside bounds tightened since goes back to the initial one", () => {
    const g: Game = { ...DICE, flags: DICE.flags.map((f) => (f.name === "heat" ? { ...f, max: 1 } : f)) };
    const r = reconcile(save({ walk: failed.walk, future: [] }), g);
    expect(r.play.walk.at(-1)?.flags).toEqual({ nerve: 2, heat: 0 });
    expect(r.changes).toEqual([{ kind: "flag-reset", flag: "heat", was: 2, value: 0 }]);
  });
});
