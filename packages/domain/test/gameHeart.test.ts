import { describe, expect, it } from "vitest";

import { askVerdict, capMoves, feelingOf, heartFlagsOf, movesToSets, warmthOf, type HeartMove } from "../src/gameHeart.ts";
import { choose, startWalk, type Walk } from "../src/gamePlay.ts";
import { DATE, VALUES, heartFlag } from "./fixtures/game.date.ts";

// HER OWN REASONS (spark dating-sim WP-A): a talk's moves as the engine admits them, warmth as a share of her values, and
// the moves riding the step a choice takes.

const mv = (value: string, delta: number, why = `${value} ${delta}`): HeartMove => ({ value, delta, why });

describe("capMoves", () => {
  it("drops a value the game does not keep", () => {
    expect(capMoves([mv("lust", 2), mv("interest", 1)], VALUES)).toEqual([mv("interest", 1)]);
  });
  it("sums per value, holds each sum to +-2, keeps the first why, orders as the values", () => {
    expect(capMoves([mv("comfort", 1, "first"), mv("interest", 2, "a"), mv("comfort", 1, "second"), mv("interest", 2, "b"), mv("comfort", 1, "third")], VALUES)).toEqual([
      mv("interest", 2, "a"),
      mv("comfort", 2, "first"),
    ]);
    expect(capMoves([mv("interest", -5)], VALUES)).toEqual([mv("interest", -2, "interest -5")]);
  });
  it("opposite moves cancel and leave nothing", () => {
    expect(capMoves([mv("interest", 2), mv("interest", -2), mv("comfort", 0)], VALUES)).toEqual([]);
  });
  it("rounds a delta to an int, drops one that is no number, and takes another step", () => {
    expect(capMoves([mv("interest", 1.6), mv("comfort", 0.4)], VALUES)).toEqual([mv("interest", 2, "interest 1.6")]);
    expect(capMoves([mv("interest", Number.NaN)], VALUES)).toEqual([]);
    expect(capMoves([mv("interest", 3)], VALUES, 1)).toEqual([mv("interest", 1, "interest 3")]);
  });
  it("as sets: an add per value on her heart flag", () => {
    expect(movesToSets(capMoves([mv("comfort", 1)], VALUES), "ada")).toEqual([{ flag: "heart-ada-comfort", op: "add", value: 1 }]);
  });
});

describe("warmthOf and feelingOf", () => {
  it("is 0 with no heart flags", () => {
    expect(warmthOf([], "ada", {})).toBe(0);
    expect(warmthOf(DATE.flags, "bob", { "heart-ada-interest": 6 })).toBe(0);
  });
  it("the mean share of her values, each held to 0..1", () => {
    expect(warmthOf(DATE.flags, "ada", { "heart-ada-interest": 6, "heart-ada-comfort": 3 })).toBe(0.75);
    expect(warmthOf(DATE.flags, "ada", { "heart-ada-interest": 9, "heart-ada-comfort": -2 })).toBe(0.5);
    expect(warmthOf(DATE.flags, "ada", {})).toBe(0);
  });
  it("a flag with no max counts against 1; only int heart flags of the role count", () => {
    const { max: _max, ...noMax } = heartFlag("interest");
    const flags = [noMax, heartFlag("comfort", { type: "bool", initial: false }), { name: "trust", type: "int", initial: 0, about: "ada" } as const];
    expect(heartFlagsOf(flags, "ada").map((f) => f.name)).toEqual(["heart-ada-interest"]);
    expect(warmthOf(flags, "ada", { "heart-ada-interest": 1, trust: 0 })).toBe(1);
  });
  it("one word for it", () => {
    expect([0, 0.3, 0.5, 0.7, 0.9].map(feelingOf)).toEqual(["cold", "guarded", "curious", "warming", "won over"]);
  });
  it("the ask's verdict is its condition over the flags", () => {
    const ask = DATE.screens.find((s) => s.ask !== undefined)?.ask;
    if (ask === undefined) throw new Error("DATE has an ask");
    expect(askVerdict(ask, { "heart-ada-interest": 4, "heart-ada-comfort": 3 })).toBe(true);
    expect(askVerdict(ask, { "heart-ada-interest": 4, "heart-ada-comfort": 2 })).toBe(false);
  });
});

describe("choose with moves", () => {
  const start = startWalk(DATE) as Walk;
  const sets = movesToSets([mv("interest", 2), mv("comfort", -1)], "ada");
  it("adds them on top of the step's flags and keeps them on via.moves", () => {
    const w = choose(DATE, start, "c1", undefined, sets);
    expect(w[1]).toEqual({ screen: "s-2", flags: { "heart-ada-interest": 2, "heart-ada-comfort": 0 }, via: { choice: "c1", label: "Go c1", moves: sets } });
  });
  it("holds them to the flags' bounds", () => {
    let w = start;
    for (const c of ["c1", "c2", "c3", "yes"]) w = choose(DATE, w, c, undefined, movesToSets([mv("interest", 2)], "ada"));
    expect(w.map((st) => st.flags["heart-ada-interest"])).toEqual([0, 2, 4, 6, 6]);
  });
  it("undefined or no moves give the old step", () => {
    const plain = choose(DATE, start, "c1");
    expect(choose(DATE, start, "c1", undefined, [])).toEqual(plain);
    expect(plain[1]).toEqual({ screen: "s-2", flags: { "heart-ada-interest": 0, "heart-ada-comfort": 0 }, via: { choice: "c1", label: "Go c1" } });
  });
  it("a closed choice ignores them: the same walk", () => {
    expect(choose(DATE, start, "c9", undefined, sets)).toBe(start);
  });
});
