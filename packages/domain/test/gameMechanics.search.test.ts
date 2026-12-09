import { describe, expect, it } from "vitest";

import type { Assign, Choice, Game, Screen } from "../src/game.ts";
import { exploreGame, playPicks } from "../src/gameExplore.ts";
import { DEFAULT_BANDS } from "../src/gameMechanics.ts";
import { flagsOnShortestPath, hereOf } from "../src/gamePlay.ts";
import { reachTo } from "../src/gameReach.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// THE SEARCH UNDER THE MECHANICS (spark game-mechanics WP-1): both outcomes of a check are followed, so a fail that
// strands is found, and bounds make a counter on a loop finite.

const MAX = { maxStates: 10_000 };
const CHECKS = { checks: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS } } as const;
const end = (id: string): Screen => screen(id, [], { ending: { kind: "good", name: id } });
const checked = (to: string, fail: string, extra: Partial<Choice> = {}): Choice => choice("try", to, { check: { target: 7, fail: { to: fail } }, ...extra });
const game = (screens: readonly Screen[], mechanics: Game["mechanics"] = CHECKS, flags: Game["flags"] = []): Game => ({ ...CLEAN, flags, screens, ...(mechanics === undefined ? {} : { mechanics }) });

describe("both outcomes of a check are searched", () => {
  const g = game([screen("s-1", [checked("s-2", "s-3")]), end("s-2"), screen("s-3", [choice("on", "s-4")]), end("s-4")]);
  it("each outcome's ending is reached, the fail's witness naming the failed pick", () => {
    expect(exploreGame(g, MAX)).toMatchObject({
      complete: true,
      stuck: [],
      unreached: [],
      endings: [
        { screenId: "s-2", picks: ["try"] },
        { screenId: "s-4", picks: ["try", "on"], fails: [0] },
      ],
    });
    expect(exploreGame(g, MAX).endings[0]).not.toHaveProperty("fails");
  });
  it("with checks off the fail is never taken", () => {
    const { mechanics: _m, ...off } = g;
    expect(exploreGame(off, MAX)).toMatchObject({ complete: true, unreached: ["s-3", "s-4"], endings: [{ screenId: "s-2", picks: ["try"] }] });
  });
});

describe("a fail that strands", () => {
  const g = game([screen("s-1", [checked("s-2", "s-3")]), end("s-2"), screen("s-3", [])]);
  it("is a stuck screen, and its witness replays through the fail", () => {
    const x = exploreGame(g, MAX);
    expect(x.stuck).toEqual([{ screenId: "s-3", picks: ["try"], fails: [0] }]);
    const w = x.stuck[0];
    const played = w === undefined ? undefined : playPicks(g, w.picks, "end", w.fails);
    expect(played?.walk.map((s) => s.screen)).toEqual(["s-1", "s-3"]);
    expect(hereOf(played?.walk ?? [])?.via).toEqual({ choice: "try", label: "Go try", roll: { ok: false } });
    expect(playPicks(g, ["try"], "end")?.walk.map((s) => s.screen)).toEqual(["s-1", "s-2"]);
  });
  it("whatever the stat: the search never trusts a roll", () => {
    const sure = game([screen("s-1", [checked("s-2", "s-3", { check: { stat: "n", target: 2, fail: { to: "s-3" } } })]), end("s-2"), screen("s-3", [])], CHECKS, [{ name: "n", type: "int", initial: 12 }]);
    expect(exploreGame(sure, MAX).stuck.map((w) => w.screenId)).toEqual(["s-3"]);
  });
});

describe("bounds make a counter on a loop finite", () => {
  const more: readonly Assign[] = [{ flag: "n", op: "add", value: 1 }];
  const loop = (flag: Game["flags"][number]): Game =>
    game([screen("s-1", [choice("more", "s-1", { sets: more }), choice("out", "s-2", { when: { flag: "n", op: "gt", value: 2 } })]), end("s-2")], undefined, [flag]);
  it("unbounded, it runs to maxStates", () => {
    expect(exploreGame(loop({ name: "n", type: "int", initial: 0 }), { maxStates: 500 })).toMatchObject({ complete: false, states: 500 });
  });
  it("with a max it completes, one state per value", () => {
    expect(exploreGame(loop({ name: "n", type: "int", initial: 0, min: 0, max: 5 }), { maxStates: 500 })).toMatchObject({
      complete: true,
      states: 7,
      stuck: [],
      endings: [{ screenId: "s-2", picks: ["more", "more", "more", "out"] }],
    });
  });
});

describe("the way to a screen through a fail", () => {
  const g = game([screen("s-1", [checked("s-2", "s-3"), choice("stay", "s-2")]), end("s-2"), screen("s-3", [choice("on", "s-4")]), end("s-4")]);
  it("reachTo and the shortest path take the fail and say so on the step", () => {
    for (const r of [reachTo(g, "s-4"), flagsOnShortestPath(g, "s-4")]) {
      expect(r?.path.map((s) => s.screen)).toEqual(["s-1", "s-3", "s-4"]);
      expect(r?.path[1]?.via).toEqual({ choice: "try", label: "Go try", roll: { ok: false } });
    }
  });
  it("with checks off there is no such way", () => {
    const { mechanics: _m, ...off } = g;
    expect(reachTo(off, "s-4")).toBeNull();
  });
});
