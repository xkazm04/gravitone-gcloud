import { describe, expect, it } from "vitest";

import type { Game, GamePromise, PromiseRule, Screen } from "../src/game.ts";
import { promiseSchema } from "../src/game.schema.ts";
import { breaksAt, promiseCandidates } from "../src/gamePromise.ts";
import { searchGameReadings } from "../src/gameSearch.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// WHAT THE STORY PROMISES (tiger L1): each of the four forms broken by a planted hole with a walk that plays, holding once
// the hole is fixed, never exercised where nothing meets it, unknown when the search stops early; the door refuses a draft
// its walk does not break; the search keeps apart two positions a promise tells apart, though no condition does.

const MAX = { maxStates: 10_000 };
const FLAGS: Game["flags"] = [
  { name: "opened", type: "bool", initial: false },
  { name: "side", type: "bool", initial: false },
  { name: "n", type: "int", initial: 0 },
];
const game = (screens: readonly Screen[]): Game => ({ ...CLEAN, flags: FLAGS, screens });
const end = (id: string): Screen => screen(id, [], { ending: { kind: "good", name: id } });
const opened = { flag: "opened", op: "eq", value: true } as const;
const shut = { flag: "opened", op: "eq", value: false } as const;
const set = (flag: string) => ({ sets: [{ flag, op: "set" as const, value: true }] });

// The letter: steaming it brings the desk back with steam still offered (the P16 hole).
const letter = (steam: Partial<Screen["choices"][number]> = {}): Game =>
  game([
    screen("s-1", [choice("steam", "s-2", { ...set("opened"), ...steam }), choice("sealed", "s-3")]),
    screen("s-2", [], { next: [{ id: "back", to: "s-1" }] }),
    screen("s-3", [choice("read", "s-4", { when: opened }), choice("give", "s-5")]),
    end("s-4"),
    end("s-5"),
  ]);
const LETTER = letter();
const FIXED = letter({ when: shut });

const P = (holds: PromiseRule, picks: readonly string[] = []): GamePromise => ({ id: `p-${holds.kind}`, says: "it holds", holds, from: { picks }, kept: true });
const prove = (g: Game, p: GamePromise, o = MAX) => searchGameReadings(g, { ...o, promises: [p] }).promises[0];
/** A broken proof's walk, played back through the door's own test: it breaks the promise where it ends. */
const playsBroken = (g: Game, p: GamePromise): string | undefined => {
  const w = prove(g, p)?.walk;
  return w === undefined ? "no walk" : breaksAt(g, { holds: p.holds, from: { picks: w.picks, ...(w.fails === undefined ? {} : { fails: w.fails }) } });
};

describe("never", () => {
  const steamShut = P({ kind: "never", screen: "s-1", choice: "steam", when: opened }, ["steam"]);
  it("broken where the choice is offered while the condition holds, by a walk that plays there; holds once fixed", () => {
    expect(prove(LETTER, steamShut)).toMatchObject({ state: "broken", walk: { screenId: "s-1", picks: ["steam"] } });
    expect(playsBroken(LETTER, steamShut)).toBeUndefined();
    expect(prove(FIXED, steamShut)).toMatchObject({ state: "holds" });
    expect(prove(FIXED, steamShut)?.met).toBeGreaterThan(0);
  });
  it("two-sided: the choice stays offered where the condition does not hold, and an unvisited side counts 0", () => {
    const two = P({ kind: "never", screen: "s-1", choice: "steam", when: opened, otherwise: "open" });
    expect(prove(FIXED, two)).toMatchObject({ state: "holds", otherwise: 1 });
    const never = letter({ when: { flag: "n", op: "eq", value: 5 } });
    expect(prove(never, two)).toMatchObject({ state: "broken", walk: { screenId: "s-1", picks: [] }, met: 0, otherwise: 1 });
  });
  it("a line not said while the condition holds", () => {
    const g = game([screen("s-1", [choice("steam", "s-2", set("opened")), choice("on", "s-2")]), screen("s-2", [choice("go", "s-3")], { lines: [{ id: "l2", roleId: "ada", text: "You read it.", takes: [], when: opened }] }), end("s-3")]);
    const p = P({ kind: "never", screen: "s-2", line: "l2", when: shut });
    expect(prove(g, p)).toMatchObject({ state: "holds", met: 1 });
    expect(prove(g, P({ kind: "never", screen: "s-2", line: "l2" }))).toMatchObject({ state: "broken", walk: { screenId: "s-2", picks: ["steam"] } });
  });
  it("never exercised where no position meets the premise, and unknown when the search stops before a breach", () => {
    expect(prove(LETTER, P({ kind: "never", screen: "s-4", when: shut }))).toMatchObject({ state: "never-exercised", met: 0 });
    expect(prove(FIXED, P({ kind: "never", screen: "s-1", choice: "steam", when: opened }), { maxStates: 2 })).toMatchObject({ state: "unknown" });
  });
  it("two positions a promise tells apart stay apart, though no condition reads its flag", () => {
    const g = game([screen("s-1", [choice("b", "s-2"), choice("a", "s-2", set("side"))]), screen("s-2", [choice("go", "s-3")]), end("s-3")]);
    expect(prove(g, P({ kind: "never", screen: "s-2", when: { flag: "side", op: "eq", value: true } }))).toMatchObject({ state: "broken", walk: { screenId: "s-2", picks: ["a"] } });
  });
});

describe("once", () => {
  it("a choice taken twice on one walk, though the position it returns to looks like the start", () => {
    const g = game([screen("s-1", [choice("ring", "s-2"), choice("leave", "s-3")]), screen("s-2", [], { next: [{ id: "back", to: "s-1" }] }), end("s-3")]);
    const p = P({ kind: "once", screen: "s-1", choice: "ring" });
    expect(prove(g, p)).toMatchObject({ state: "broken", walk: { screenId: "s-2", picks: ["ring", "ring"] } });
    expect(playsBroken(g, p)).toBeUndefined();
    const fixed = game([screen("s-1", [choice("ring", "s-2", { once: true }), choice("leave", "s-3")]), screen("s-2", [], { next: [{ id: "back", to: "s-1" }] }), end("s-3")]);
    expect(prove(fixed, p)).toMatchObject({ state: "holds", met: 1 });
  });
  it("a screen reached twice, and a line said twice", () => {
    expect(prove(LETTER, P({ kind: "once", screen: "s-2" }))).toMatchObject({ state: "broken", walk: { screenId: "s-2", picks: ["steam", "steam"] } });
    expect(prove(FIXED, P({ kind: "once", screen: "s-2" }))).toMatchObject({ state: "holds" });
    expect(prove(LETTER, P({ kind: "once", screen: "s-2", line: "l2a" }))).toMatchObject({ state: "broken" });
  });
});

describe("reaches and matters", () => {
  it("reaches: an arrival without the condition breaks it", () => {
    const p = P({ kind: "reaches", screen: "s-3", when: opened });
    expect(prove(LETTER, p)).toMatchObject({ state: "broken", walk: { screenId: "s-3", picks: ["sealed"] } });
    expect(playsBroken(LETTER, p)).toBeUndefined();
  });
  it("matters: two choices leaving the same remembered state; a write a later condition reads tells them apart", () => {
    const chapel = (read: boolean): Game => game([screen("s-1", [choice("chapel", "s-2"), choice("plan", "s-2", set("side"))]), screen("s-2", [choice("on", "s-3", read ? { when: { flag: "side", op: "eq", value: false } } : {}), choice("off", "s-3")]), end("s-3")]);
    const p = P({ kind: "matters", screen: "s-1", choices: ["chapel", "plan"] });
    expect(prove(chapel(false), p)).toMatchObject({ state: "broken", walk: { screenId: "s-1", picks: [] } });
    expect(playsBroken(chapel(false), p)).toBeUndefined();
    expect(prove(chapel(true), p)).toMatchObject({ state: "holds", met: 1 });
  });
});

describe("the door", () => {
  it("takes a draft its walk breaks on the game as written; refuses it after the fix, mis-aimed, or misnamed", () => {
    const p = P({ kind: "never", screen: "s-1", choice: "steam", when: opened }, ["steam"]);
    expect(breaksAt(LETTER, p)).toBeUndefined();
    expect(breaksAt(FIXED, p)).toMatch(/keeps it/);
    expect(breaksAt(LETTER, { ...p, holds: { kind: "never", screen: "s-1", choice: "steam", when: shut } })).toMatch(/keeps it/);
    expect(breaksAt(LETTER, { ...p, holds: { kind: "never", screen: "s-1", choice: "stem" } })).toBe("s-1 has no choice stem");
    expect(breaksAt(LETTER, { ...p, from: { picks: ["read"] } })).toMatch(/pick 1 of the walk, read/);
  });
  it("the schema: says <= 160, a choice or a line, two-sided needs a choice and a condition", () => {
    const base = { id: "p-1", says: "x", from: { picks: [] } };
    expect(promiseSchema.safeParse({ ...base, holds: { kind: "never", screen: "s-1", choice: "a", when: opened, otherwise: "open" } }).success).toBe(true);
    expect(promiseSchema.safeParse({ ...base, holds: { kind: "never", screen: "s-1", choice: "a", line: "l1" } }).success).toBe(false);
    expect(promiseSchema.safeParse({ ...base, holds: { kind: "never", screen: "s-1", choice: "a", otherwise: "open" } }).success).toBe(false);
    expect(promiseSchema.safeParse({ ...base, says: "x".repeat(161), holds: { kind: "once", screen: "s-1" } }).success).toBe(false);
    expect(promiseSchema.safeParse({ ...base, holds: { kind: "matters", screen: "s-1", choices: ["a", "a"] } }).success).toBe(false);
  });
});

describe("candidates", () => {
  it("a re-done reading becomes a never-promise its own walk breaks; one settled as written, or held already, does not", () => {
    const r = searchGameReadings(LETTER, MAX).readings;
    const [c] = promiseCandidates(LETTER, r);
    expect(c).toMatchObject({ holds: { kind: "never", screen: "s-1", choice: "steam", when: opened }, from: { picks: ["steam"] } });
    expect(c?.says).toMatch(/^“Go steam” stays shut on s-1 once opened is true$/);
    expect(c === undefined ? "none" : breaksAt(LETTER, c)).toBeUndefined();
    expect(promiseCandidates(LETTER, r, ["re-done:s-1/steam"])).toEqual([]);
    expect(promiseCandidates({ ...LETTER, promises: [c as GamePromise] }, r)).toEqual([]);
  });
  it("a pin that expects a choice closed suggests the same promise from the pin's own walk", () => {
    const pinned: Game = { ...LETTER, tests: [{ id: "t-1", name: "pin s-1 · steam", picks: ["steam"], note: "Steam should be gone now.", expect: { screen: "s-1", closed: ["steam"] } }] };
    expect(promiseCandidates(pinned, undefined)).toMatchObject([{ holds: { kind: "never", screen: "s-1", choice: "steam" }, from: { picks: ["steam"] } }]);
  });
});
