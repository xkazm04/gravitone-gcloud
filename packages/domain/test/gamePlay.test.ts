import { describe, expect, it } from "vitest";

import type { Game } from "../src/game.ts";
import { applySets, back, changedFlags, choose, flagsOnShortestPath, hereOf, holds, initialFlags, offered, startWalk, type Walk } from "../src/gamePlay.ts";
import { CLEAN, bend, choice, screen } from "./fixtures/game.clean.ts";

// A PLAY-THROUGH (spark games S2 WP6b): the walk carries the declared flags from their initial values, a screen offers
// the choices whose `when` holds under the state on arrival, a choice applies its `sets` in order, and back restores
// the state before exactly. CLEAN: s-1 sets trust, s-2 adds 2 coins on c3, s-4 gates on trust and coins.

const walkTo = (g: Game, ids: readonly string[]): Walk => ids.reduce<Walk>((w, id) => choose(g, w, id), startWalk(g) ?? []);

describe("flags", () => {
  it("start at their declared initial values", () => {
    expect(initialFlags(CLEAN)).toEqual({ trust: false, coins: 0 });
  });

  it("eq / ne / gt / lt read the state; a flag the state lacks never holds", () => {
    const st = { trust: true, coins: 3, mood: "calm" };
    expect(holds({ flag: "trust", op: "eq", value: true }, st)).toBe(true);
    expect(holds({ flag: "trust", op: "ne", value: true }, st)).toBe(false);
    expect(holds({ flag: "coins", op: "gt", value: 2 }, st)).toBe(true);
    expect(holds({ flag: "coins", op: "gt", value: 3 }, st)).toBe(false);
    expect(holds({ flag: "coins", op: "lt", value: 4 }, st)).toBe(true);
    expect(holds({ flag: "mood", op: "gt", value: 1 }, st)).toBe(false);
    expect(holds({ flag: "ghost", op: "ne", value: true }, st)).toBe(false);
  });

  it("set replaces, add sums on numbers only, in order, without touching the input", () => {
    const st = { trust: false, coins: 1, mood: "calm" };
    const next = applySets(st, [
      { flag: "coins", op: "add", value: 2 },
      { flag: "coins", op: "add", value: -1 },
      { flag: "trust", op: "set", value: true },
      { flag: "mood", op: "add", value: 1 },
    ]);
    expect(next).toEqual({ trust: true, coins: 2, mood: "calm" });
    expect(st).toEqual({ trust: false, coins: 1, mood: "calm" });
    expect(applySets(st, undefined)).toBe(st);
  });
});

describe("a walk", () => {
  it("starts on the start screen, and a game with no start has no walk", () => {
    expect(startWalk(CLEAN)).toEqual([{ screen: "s-1", flags: { trust: false, coins: 0 } }]);
    const { start: _s, ...bare } = CLEAN;
    expect(startWalk(bare)).toBeUndefined();
  });

  it("offers by live state: trust set on s-1 opens c7 on s-4, coins 2 opens c9", () => {
    const viaTrust = walkTo(CLEAN, ["c1", "c3"]);
    expect(hereOf(viaTrust)?.screen).toBe("s-4");
    expect(hereOf(viaTrust)?.flags).toEqual({ trust: true, coins: 2 });
    const s4 = CLEAN.screens.find((s) => s.id === "s-4");
    expect(offered(s4 ?? screen("s-0", []), hereOf(viaTrust)?.flags ?? {}).map((c) => c.id)).toEqual(["c7", "c9"]);
    const viaDoubt = walkTo(CLEAN, ["c2", "c5"]);
    expect(offered(s4 ?? screen("s-0", []), hereOf(viaDoubt)?.flags ?? {}).map((c) => c.id)).toEqual(["c8"]);
  });

  it("refuses a choice the screen does not offer, returning the same walk", () => {
    const w = walkTo(CLEAN, ["c2", "c5"]);
    expect(choose(CLEAN, w, "c7")).toBe(w);
    expect(choose(CLEAN, w, "nope")).toBe(w);
  });

  it("refuses a choice to a screen the game lacks", () => {
    const g = bend("s-1", (s) => ({ ...s, choices: [choice("c1", "s-99")] }));
    const w = startWalk(g) ?? [];
    expect(choose(g, w, "c1")).toBe(w);
  });

  it("records the choice that led to each step, and the flags it changed", () => {
    const w = walkTo(CLEAN, ["c1", "c3"]);
    expect(w.map((s) => s.via?.choice)).toEqual([undefined, "c1", "c3"]);
    expect([...changedFlags(w)]).toEqual(["coins"]);
    expect([...changedFlags(w.slice(0, 1))]).toEqual([]);
  });

  it("goes back to the state before exactly, and never past the start", () => {
    const w = walkTo(CLEAN, ["c1", "c3"]);
    const b = back(w);
    expect(hereOf(b)).toEqual({ screen: "s-2", flags: { trust: true, coins: 0 }, via: { choice: "c1", label: "Go c1" } });
    const s = startWalk(CLEAN) ?? [];
    expect(back(s)).toBe(s);
  });
});

describe("the shortest path to a screen", () => {
  it("is the start itself, at the initial flags", () => {
    expect(flagsOnShortestPath(CLEAN, "s-1")).toEqual({ path: [{ screen: "s-1", flags: { trust: false, coins: 0 } }], flags: { trust: false, coins: 0 } });
  });

  it("walks the fewest choices, ties to the earlier choice, and carries the writes", () => {
    const r = flagsOnShortestPath(CLEAN, "s-5");
    expect(r?.path.map((s) => s.screen)).toEqual(["s-1", "s-2", "s-5"]);
    expect(r?.path.map((s) => s.via?.choice)).toEqual([undefined, "c1", "c4"]);
    expect(r?.flags).toEqual({ trust: true, coins: 0 });
  });

  it("reaches a gated screen by the road that opens the gate, not the first road to the screen before it", () => {
    // s-4 is reached first through s-2 with trust set; s-6 needs trust unset, so only the road through s-3 opens it.
    const r = flagsOnShortestPath(CLEAN, "s-6");
    expect(r?.path.map((s) => s.screen)).toEqual(["s-1", "s-3", "s-4", "s-6"]);
    expect(r?.flags).toEqual({ trust: false, coins: 0 });
    expect(flagsOnShortestPath(CLEAN, "s-7")?.flags).toEqual({ trust: true, coins: 2 });
  });

  it("is null for a screen behind a gate no play-through opens, a screen the game lacks, and a game with no start", () => {
    const shut = bend("s-4", (s) => ({ ...s, choices: s.choices.map((c) => (c.id === "c9" ? { ...c, when: { flag: "coins", op: "gt" as const, value: 5 } } : c)) }));
    expect(flagsOnShortestPath(shut, "s-7")).toBeNull();
    expect(flagsOnShortestPath(CLEAN, "s-99")).toBeNull();
    const { start: _s, ...bare } = CLEAN;
    expect(flagsOnShortestPath(bare, "s-1")).toBeNull();
  });

  it("is a walk the player can take: choose along its choices lands on the same state", () => {
    const r = flagsOnShortestPath(CLEAN, "s-7");
    const choices = (r?.path ?? []).flatMap((s) => (s.via === undefined ? [] : [s.via.choice]));
    expect(walkTo(CLEAN, choices)).toEqual(r?.path);
  });
});
