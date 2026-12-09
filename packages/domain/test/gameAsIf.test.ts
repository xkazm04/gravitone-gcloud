import { describe, expect, it } from "vitest";

import type { Choice, Game, Screen } from "../src/game.ts";
import { asIf, asIfStamp, combinations, mergeKept } from "../src/gameAsIf.ts";
import { applyCut, cutOf } from "../src/gameCut.ts";
import { exploreDelta, failingWalks, quiet } from "../src/gameDelta.ts";
import { exploreGame } from "../src/gameExplore.ts";
import { edgesOf, firstChanges } from "../src/gameFirst.ts";
import { changesOf, type Revision } from "../src/gameRevision.ts";

// A CHANGE AS IF KEPT (tiger games-making S1): the merge Keep writes, a stamp per cut, the search's delta, the first line heard
// differently past each touched choice (the story fix of The Lantern Quarter in miniature: s-22's lie now meets s-460, and
// s-21's answer into s-23 stays the control), and a revision row as a cut laid over the game.

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const say = (id: string, text: string) => ({ id, roleId: "hale", text, takes: [] });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: [], lines: [say("l1", `At ${id}.`)], choices, ...extra });
const end = (id: string): Screen => screen(id, [], { ending: { kind: "good", name: `End ${id}` } });

const base: Game = {
  slug: "lq",
  title: "LQ",
  concepts: [],
  flags: [],
  roles: [{ id: "hale", name: "Hale", card: "an inspector" }],
  locations: [{ id: "dock", name: "Dock", card: "a dock" }],
  start: "s-21",
  screens: [screen("s-21", [go("lie", "s-22"), go("tell", "s-23")]), screen("s-22", [go("lie", "s-23"), go("half", "s-90")]), screen("s-23", [go("on", "s-90")], { lines: [say("l1", "A machine that never saw him.")] }), end("s-90")],
  createdAt: AT,
  updatedAt: AT,
};
const fixOpt = [screen("s-22", [go("lie", "s-460"), go("half", "s-90")]), screen("s-460", [go("on", "s-90")], { lines: [say("l1", "A machine he said nothing to.")] })];
const strandOpt = [screen("s-22", [go("lie", "s-461"), go("half", "s-90")]), screen("s-461", [])];
const clashOpt = [screen("s-22", [go("lie", "s-23", { label: "Lie again" }), go("half", "s-90")])];
const g: Game = { ...base, proposals: [{ id: "bp-1", from: "s-22", options: [fixOpt, strandOpt, clashOpt] }] };

describe("asIf", () => {
  it("writes what Keep writes, under a stamp of its own per combination", () => {
    const one = asIf(g, { proposal: "bp-1", kept: [0] });
    expect(one.ok && one.value.screens.map((s) => s.id)).toEqual(["s-21", "s-22", "s-23", "s-90", "s-460"]);
    expect(one.ok && one.value.updatedAt).toBe(asIfStamp(AT, [0]));
    expect(new Set([AT, asIfStamp(AT, [0]), asIfStamp(AT, [1]), asIfStamp(AT, [0, 1])]).size).toBe(4);
    expect(one.ok && one.value.proposals).toEqual(g.proposals);
  });
  it("refuses a combination in Keep's words", () => {
    const both = asIf(g, { proposal: "bp-1", kept: [0, 2] });
    expect(both.ok ? "" : both.error.message).toBe("two kept options give s-22 a different choice lie; keep one of them");
    expect(mergeKept(base.screens, [fixOpt, clashOpt])).toEqual(both);
    expect(combinations(3)).toEqual([[0], [1], [2], [0, 1], [0, 2], [1, 2]]);
  });
});

describe("the search's delta", () => {
  const x = (game: Game) => exploreGame(game, { maxStates: 10_000 });
  it("names the screen an option strands at, with a walk that reaches it", () => {
    const cut = asIf(g, { proposal: "bp-1", kept: [1] });
    if (!cut.ok) throw new Error(cut.error.message);
    const d = exploreDelta(x(base), x(cut.value), { before: failingWalks(base), after: failingWalks(cut.value) });
    expect(d.stuck.added.map((w) => [w.screenId, w.picks])).toEqual([["s-461", ["lie", "lie"]]]);
    expect(d.unreached.added).toEqual([]);
    expect(quiet(d)).toBe(false);
  });
  it("is quiet for a change the search cannot see, and counts a kept walk it breaks", () => {
    const cut = asIf(g, { proposal: "bp-1", kept: [0] });
    if (!cut.ok) throw new Error(cut.error.message);
    const walked: Game = { ...base, tests: [{ id: "w1", name: "lie twice", picks: ["lie", "lie"], expect: { screen: "s-23" } }] };
    const after: Game = { ...cut.value, ...(walked.tests === undefined ? {} : { tests: walked.tests }) };
    const d = exploreDelta(x(walked), x(after), { before: failingWalks(walked), after: failingWalks(after) });
    expect(d.walks).toEqual({ broken: ["w1"], fixed: [] });
    expect(quiet(exploreDelta(x(base), x(base)))).toBe(true);
  });
});

describe("the first line heard differently", () => {
  it("names s-22's lie and keeps s-21's answer into s-23 as the control", () => {
    const cut = asIf(g, { proposal: "bp-1", kept: [0] });
    if (!cut.ok) throw new Error(cut.error.message);
    expect(edgesOf(base, cut.value)).toEqual([
      { screenId: "s-22", choiceId: "lie" },
      { screenId: "s-21", choiceId: "lie" },
      { screenId: "s-21", choiceId: "tell" },
    ]);
    const f = firstChanges(base, cut.value);
    expect(f.map((c) => [`${c.screenId}/${c.choiceId}`, c.same, c.before?.at, c.after?.at])).toEqual([
      ["s-22/lie", false, "s-23/l1", "s-460/l1"],
      ["s-21/lie", true, undefined, undefined],
      ["s-21/tell", true, undefined, undefined],
    ]);
    expect(f[0]).toMatchObject({ picks: ["lie"], before: { text: "A machine that never saw him." }, after: { text: "A machine he said nothing to." } });
  });
});

describe("a revision as a cut", () => {
  it("lays either side of one row over the game as it is", () => {
    const cut = asIf(g, { proposal: "bp-1", kept: [0] });
    if (!cut.ok) throw new Error(cut.error.message);
    const now = { ...cut.value, updatedAt: "2026-12-09T11:00:00.000Z" };
    const rows: Revision[] = [{ n: 1, at: now.updatedAt, from: AT, ...changesOf(g, now), findings: { before: 0, after: 0 } }];
    const c = cutOf(rows, now, 1);
    if (c === undefined) throw new Error("no cut");
    expect(c.screens.map((s) => [s.id, s.before !== undefined, s.after !== undefined])).toEqual([
      ["s-22", true, true],
      ["s-460", false, true],
    ]);
    const before = applyCut(now, c, "before");
    expect(before.screens).toEqual(g.screens);
    expect(before.updatedAt).not.toBe(now.updatedAt);
    expect(applyCut(now, c, "after").screens).toEqual(now.screens);
  });
});
