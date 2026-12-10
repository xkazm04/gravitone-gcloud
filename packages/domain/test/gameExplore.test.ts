import { describe, expect, it } from "vitest";

import type { Assign, Choice, Game, GameTest, Route, Screen } from "../src/game.ts";
import type { Cond } from "../src/gameExpr.ts";
import { exploreGame, exploring } from "../src/gameExplore.ts";
import { playTest } from "../src/gameWalk.ts";
import { offered, startWalk, stepsFrom, takenKey, type Step } from "../src/gamePlay.ts";
import { CLEAN, bend, choice, plus, screen } from "./fixtures/game.clean.ts";

// EVERY POSITION A PLAYER CAN BE IN (spark game-engine WP-A).

const MAX = { maxStates: 10_000 };
const game = (screens: readonly Screen[], flags: Game["flags"] = [{ name: "n", type: "int", initial: 0 }, { name: "key", type: "bool", initial: false }]): Game => ({ ...CLEAN, flags, screens });
const end = (id: string): Screen => screen(id, [], { ending: { kind: "good", name: id } });
const add = (value: number): readonly Assign[] => [{ flag: "n", op: "add", value }];
const walkOf = (picks: readonly string[], expect_: GameTest["expect"]): GameTest => ({ id: "t", name: "T", picks, expect: expect_ });

describe("the search", () => {
  it("finishes a clean game: nothing stuck, every screen reached, every ending by its fewest picks", () => {
    const x = exploreGame(CLEAN, MAX);
    expect(x).toMatchObject({ complete: true, stuck: [], unreached: [], neverOffered: [] });
    expect(x.endings).toEqual([{ screenId: "s-5", picks: ["c1", "c4"] }, { screenId: "s-7", picks: ["c1", "c3", "c9"] }, { screenId: "s-6", picks: ["c2", "c5", "c8"] }]);
  });
  it("gives the picks that lead to a stuck state, over the route between them, and they replay", () => {
    const g = game([
      screen("s-1", [choice("take", "s-2", { sets: [{ flag: "key", op: "set", value: true }] }), choice("leave", "s-2")]),
      screen("s-2", [], { next: [{ id: "on", to: "s-3" }] }),
      screen("s-3", [choice("knock", "s-4")]),
      screen("s-4", [choice("open", "s-5", { when: { flag: "key", op: "eq", value: true } })]),
      end("s-5"),
    ]);
    const x = exploreGame(g, MAX);
    expect(x).toMatchObject({ complete: true, stuck: [{ screenId: "s-4", picks: ["leave", "knock"] }], endings: [{ screenId: "s-5", picks: ["take", "knock", "open"] }] });
    expect(playTest(g, walkOf(["leave", "knock"], { screen: "s-4", flags: [{ flag: "key", op: "eq", value: false }] })).pass).toBe(true);
  });
  it("names a gate that never opens and the screen behind it", () => {
    const g = bend("s-3", (s) => ({ ...s, choices: [...s.choices, choice("c30", "s-8", { when: { flag: "coins", op: "gt", value: 5 } })] }), plus(end("s-8")));
    expect(exploreGame(g, MAX)).toMatchObject({ complete: true, unreached: ["s-8"], neverOffered: ["s-3/c30"] });
  });
  it("an open choice to a screen that is not there is no way on, but it is offered", () => {
    expect(exploreGame(game([screen("s-1", [choice("off", "s-99")])]), MAX)).toMatchObject({ stuck: [{ screenId: "s-1", picks: [] }], neverOffered: [] });
  });
  it("stops at an ending, whatever choices it holds", () => {
    expect(exploreGame(bend("s-5", (s) => ({ ...s, choices: [choice("c50", "s-8")] }), plus(end("s-8"))), MAX)).toMatchObject({ complete: true, unreached: ["s-8"], neverOffered: [] });
  });
  it("a spent `once` choice is part of the state: a hub of two runs dry", () => {
    const g = game([screen("s-1", [choice("a", "s-2", { once: true }), choice("b", "s-2", { once: true })]), screen("s-2", [choice("back", "s-1")])]);
    expect(exploreGame(g, MAX)).toMatchObject({ complete: true, states: 7, stuck: [{ screenId: "s-1", picks: ["a", "back", "b", "back"] }] });
  });
});

describe("a search with no end", () => {
  const loop = (when: Choice["when"], extra: Partial<Screen> = {}): Game =>
    game([screen("s-1", [choice("more", "s-1", { sets: add(1) }), choice("out", "s-2", when === undefined ? {} : { when })], extra), end("s-2"), end("s-3")]);
  it("a counter a condition reads answers complete: false, and claims nothing it has not seen", () => {
    const x = exploreGame(loop({ flag: "n", op: "lt", value: 0 }), { maxStates: 500 });
    expect(x).toEqual({ complete: false, states: 500, stuck: [], unreached: [], neverOffered: [], endings: [] });
  });
  it("what an unfinished search did find is still told", () => {
    expect(exploreGame(loop({ flag: "n", op: "gt", value: 2 }), { maxStates: 50 })).toMatchObject({ complete: false, unreached: [], endings: [{ screenId: "s-2", picks: ["more", "more", "more", "out"] }] });
  });
  it("a counter nothing reads, or only a line, is no state", () => {
    const line = { id: "l", roleId: "ada", text: "Again.", takes: [], when: { flag: "n", op: "gt", value: 2 } as const };
    expect(exploreGame(loop(undefined, { lines: [line] }), MAX)).toMatchObject({ complete: true, states: 2, unreached: ["s-3"] });
  });
  it("exactly maxStates states is a finished search", () => {
    const { states } = exploreGame(CLEAN, MAX);
    expect(exploreGame(CLEAN, { maxStates: states }).complete).toBe(true);
    expect(exploreGame(CLEAN, { maxStates: states - 1 }).complete).toBe(false);
  });
  it("a game with no start is not searched, and is not called complete", () => {
    const { start: _s, ...bare } = CLEAN;
    expect(exploreGame(bare, MAX)).toMatchObject({ complete: false, states: 0, unreached: [] });
  });
  it("yields on the way", () => {
    const it_ = exploring(loop({ flag: "n", op: "lt", value: 0 }), { maxStates: 5000 });
    let n = 0;
    while (it_.next().done !== true) n += 1;
    expect(n).toBeGreaterThan(5);
  });
});

/* The same answers from a search that merges nothing but equal positions, over small games drawn from a seed. */
function plainly(g: Game): { stuck: string[]; unreached: string[]; neverOffered: string[]; endings: string[]; states: number } {
  const find = (id: string): Screen | undefined => g.screens.find((s) => s.id === id);
  const key = (st: Step, taken: ReadonlySet<string>): string => JSON.stringify([st.screen, Object.entries(st.flags).sort(), [...taken].sort()]);
  const first = startWalk(g)?.[0];
  if (first === undefined) throw new Error("no start");
  const queue: { st: Step; taken: ReadonlySet<string> }[] = [{ st: first, taken: new Set() }];
  const seen = new Set([key(first, new Set())]);
  const [stuck, reached, open, endings] = [new Set<string>(), new Set<string>(), new Set<string>(), new Set<string>()];
  for (const { st, taken } of queue) {
    const s = find(st.screen);
    if (s === undefined) continue;
    reached.add(s.id);
    if (s.ending !== undefined) { endings.add(s.id); continue; }
    for (const c of offered(s, st.flags, taken)) open.add(takenKey(s.id, c.id));
    const steps = stepsFrom(find, st, taken);
    if (steps.length === 0) stuck.add(s.id);
    for (const next of steps) {
      const t = next.via !== undefined && "choice" in next.via ? new Set([...taken, takenKey(s.id, next.via.choice)]) : taken;
      if (seen.has(key(next, t))) continue;
      seen.add(key(next, t));
      queue.push({ st: next, taken: t });
    }
  }
  const live = g.screens.filter((s) => reached.has(s.id) && s.ending === undefined);
  return { stuck: [...stuck].sort(), unreached: g.screens.filter((s) => !reached.has(s.id)).map((s) => s.id).sort(), neverOffered: live.flatMap((s) => s.choices.map((c) => takenKey(s.id, c.id))).filter((k) => !open.has(k)).sort(), endings: [...endings].sort(), states: seen.size };
}

function drawn(seed: number): Game {
  let x = seed * 2654435761 + 1;
  const roll = (n: number): number => {
    x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) | 0;
    return ((x ^ (x >>> 13)) >>> 0) % n;
  };
  const cond = (): Cond => ({ flag: `f${roll(3)}`, op: roll(2) === 0 ? "eq" : "ne", value: roll(2) === 0 });
  const way = (id: string): Route => ({ id, to: `s-${1 + roll(8)}`, ...(roll(2) === 0 ? { when: roll(3) === 0 ? { all: [cond(), { not: cond() }] } : cond() } : {}), ...(roll(2) === 0 ? { sets: [{ flag: `f${roll(3)}`, op: "set", value: roll(2) === 0 }] } : {}) });
  return game(
    Array.from({ length: 8 }, (_, i) =>
      i > 5
        ? end(`s-${i + 1}`)
        : screen(`s-${i + 1}`, Array.from({ length: roll(3) }, (_c, k): Choice => ({ ...way(`c${k}`), label: "Go", ...(roll(3) === 0 ? { once: true } : {}) })), {
            ...(roll(2) === 0 ? { next: [way("r")] } : {}),
            ...(roll(4) === 0 ? { sets: [{ flag: `f${roll(3)}`, op: "set", value: roll(2) === 0 }] } : {}),
          }),
    ),
    [0, 1, 2].map((n) => ({ name: `f${n}`, type: "bool", initial: false })),
  );
}

describe("merging positions changes no answer", () => {
  it("agrees with a plain search on 400 small games, and every witness replays", () => {
    let smaller = 0;
    let stuck = 0;
    for (let seed = 1; seed <= 400; seed += 1) {
      const g = drawn(seed);
      const x = exploreGame(g, { maxStates: 1_000_000 });
      const p = plainly(g);
      expect({ stuck: x.stuck.map((w) => w.screenId).sort(), unreached: [...x.unreached].sort(), neverOffered: [...x.neverOffered].sort(), endings: x.endings.map((w) => w.screenId).sort() }, `seed ${seed}`).toEqual({ stuck: p.stuck, unreached: p.unreached, neverOffered: p.neverOffered, endings: p.endings });
      expect(x.complete).toBe(true);
      expect(x.states).toBeLessThanOrEqual(p.states);
      if (x.states < p.states) smaller += 1;
      stuck += x.stuck.length;
      for (const w of [...x.stuck, ...x.endings]) expect(playTest(g, walkOf(w.picks, { screen: w.screenId })).pass, `seed ${seed} ${w.screenId}`).toBe(true);
    }
    expect(smaller).toBeGreaterThan(50);
    expect(stuck).toBeGreaterThan(50);
  });
});

describe("a saved walk", () => {
  const g = game([screen("s-1", [choice("go", "s-2", { sets: add(2) })]), screen("s-2", [], { next: [{ id: "r", to: "s-3", sets: add(1) }] }), screen("s-3", [choice("on", "s-4")]), end("s-4")]);
  it("follows the routes between picks, and after the last only as far as the screen it expects", () => {
    expect(playTest(g, walkOf(["go", "on"], { screen: "s-4", flags: [{ flag: "n", op: "eq", value: 3 }] }))).toEqual({ id: "t", name: "T", pass: true, screenId: "s-4", faults: [] });
    expect(playTest(g, walkOf(["go"], { screen: "s-2", flags: [{ flag: "n", op: "eq", value: 2 }] })).pass).toBe(true);
    expect(playTest(g, walkOf(["go"], { screen: "s-3", flags: [{ flag: "n", op: "eq", value: 3 }] })).pass).toBe(true);
    expect(playTest(g, walkOf(["go"], {}))).toMatchObject({ pass: true, screenId: "s-2" });
  });
  it("says which pick was closed and where, and what did not hold at the end", () => {
    expect(playTest(g, walkOf(["go", "off"], {}))).toMatchObject({ pass: false, screenId: "s-3", faults: [{ kind: "pick-closed", pick: "off", index: 1 }] });
    const flag = { flag: "n", op: "gt", value: 9 } as const;
    expect(playTest(g, walkOf(["go", "on"], { screen: "s-1", flags: [flag] }))).toMatchObject({ pass: false, screenId: "s-4", faults: [{ kind: "screen", expected: "s-1" }, { kind: "flags", failed: [flag] }] });
  });
  it("gives up on a loop of routes", () => {
    const round = game([screen("s-1", [], { next: [{ id: "r", to: "s-1" }] })]);
    expect(playTest(round, walkOf(["go"], {})).faults).toEqual([{ kind: "pick-closed", pick: "go", index: 0 }]);
  });
});
