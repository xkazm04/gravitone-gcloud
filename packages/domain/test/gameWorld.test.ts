import { describe, expect, it } from "vitest";

import type { Screen } from "../src/game.ts";
import { exploreGame } from "../src/gameExplore.ts";
import type { Step, Walk } from "../src/gamePlay.ts";
import { reconcile } from "../src/gameReconcile.ts";
import type { GameSave } from "../src/gameSave.ts";
import { mustLand, nextLandmark, retryFrom, scenesSince, withRun } from "../src/gameWorld.ts";
import { choice, screen } from "./fixtures/game.clean.ts";
import { DATE } from "./fixtures/game.date.ts";

// THE LIVE WORLD'S DIRECTOR (spark dating-sim WP-A): the next beat, the live scenes since the last one, the word that the
// next scene must be the beat, and where a "no" goes back to. Then a run's `l-` screens through the reconcile and the search.

const at = (...screens: string[]): Walk => screens.map((screen): Step => ({ screen, flags: {} }));
const marks = (...beats: readonly (readonly [string, number, number])[]): Pick<Screen, "id" | "landmark">[] => [
  { id: "s-0" },
  ...beats.map(([id, beat, withinScenes]) => ({ id, landmark: { beat, withinScenes } })),
];

describe("the director", () => {
  const four = marks(["s-3", 3, 2], ["s-1", 1, 2], ["s-4", 4, 1], ["s-2", 2, 0]);
  it("with no landmarks: no next beat, never must land, retry from the start", () => {
    const none = marks();
    const w = at("s-0", "l-1", "l-2");
    expect(nextLandmark(none, w)).toBeUndefined();
    expect(scenesSince(none, w)).toBe(2);
    expect(mustLand(none, w)).toBe(false);
    expect(retryFrom(none, w)).toBe("s-0");
    expect(retryFrom(none, [])).toBeUndefined();
  });
  it("none reached: the lowest beat; then the beat after the highest reached, even past a skipped one", () => {
    expect(nextLandmark(four, at("s-0"))).toEqual({ screenId: "s-1", beat: 1, withinScenes: 2 });
    expect(nextLandmark(four, at("s-1", "l-1"))?.screenId).toBe("s-2");
    expect(nextLandmark(four, at("s-1", "s-3", "l-1"))?.screenId).toBe("s-4");
    expect(nextLandmark(four, at("s-1", "s-4", "s-2"))).toBeUndefined();
  });
  it("counts only live scenes, and only since the last landmark", () => {
    expect(scenesSince(four, at("s-1", "l-1", "s-0", "l-2"))).toBe(2);
    expect(scenesSince(four, at("l-1", "s-1", "l-2", "s-3", "l-3"))).toBe(1);
    expect(scenesSince(four, at("s-1"))).toBe(0);
  });
  it("must land once the next beat's scenes ran out; a beat of 0 scenes at once; never past the last", () => {
    expect(mustLand(four, at("s-1", "l-1"))).toBe(true); // s-2 allows 0
    expect(mustLand(four, at("s-1", "s-2", "l-1"))).toBe(false);
    expect(mustLand(four, at("s-1", "s-2", "l-1", "l-2"))).toBe(true);
    expect(mustLand(four, at("s-1", "s-2", "s-3", "s-4", "l-1", "l-2", "l-3"))).toBe(false);
  });
  it("retries from the last landmark on the walk, else the start", () => {
    expect(retryFrom(four, at("s-1", "l-1", "s-2", "l-2", "l-3"))).toBe("s-2");
    expect(retryFrom(four, at("s-0", "l-1"))).toBe("s-0");
  });
});

/** A small seeded generator (mulberry32), so a failing run names its seed. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("a walk that obeys mustLand", () => {
  const game = marks(["b-1", 1, 2], ["b-2", 2, 2], ["b-3", 3, 2], ["b-4", 4, 2]);
  it.each([0, 0.2, 0.6])("never has more than withinScenes live steps between beats and reaches the last (early landing %s)", (early) => {
    for (let seed = 1; seed <= 300; seed++) {
      const r = rng(seed);
      let w = at("b-1");
      let n = 0;
      for (let k = 0; k < 100 && nextLandmark(game, w) !== undefined; k++) {
        const next = nextLandmark(game, w);
        const land = mustLand(game, w) || r() < early;
        w = [...w, { screen: land && next !== undefined ? next.screenId : `l-${(n += 1)}`, flags: {} }];
      }
      const runs = w.map((st) => st.screen).join(" ").split(/ ?b-\d ?/).filter((x) => x !== "");
      expect(Math.max(0, ...runs.map((x) => x.split(" ").length)), `seed ${seed}`).toBeLessThanOrEqual(2);
      expect(w.filter((st) => st.screen.startsWith("b-")).map((st) => st.screen), `seed ${seed}`).toEqual(["b-1", "b-2", "b-3", "b-4"]);
    }
  });
});

describe("a live run's screens", () => {
  const run = { screens: [screen("l-1", [choice("c1", "s-2")]), screen("l-2", [choice("c2", "s-3")])] };
  const walk: Walk = [
    { screen: "s-1", flags: { "heart-ada-interest": 0, "heart-ada-comfort": 0 } },
    { screen: "l-1", flags: { "heart-ada-interest": 2, "heart-ada-comfort": 0 }, via: { choice: "c1", label: "Go c1", moves: [{ flag: "heart-ada-interest", op: "add", value: 2 }] } },
    { screen: "s-2", flags: { "heart-ada-interest": 2, "heart-ada-comfort": 0 }, via: { choice: "c1", label: "Go c1" } },
  ];
  const save: GameSave = { v: 1, slug: DATE.slug, rev: DATE.updatedAt, slot: "1", at: DATE.updatedAt, playMs: 0, screenId: "s-2", run: "r-abc123", play: { walk, future: [] } };
  it("the reconcile keeps a walk on them when the run is handed in", () => {
    const r = reconcile(save, withRun(DATE, run));
    expect(r.changes).toEqual([]);
    expect(r.play.walk).toEqual(walk);
  });
  it("without the run, the walk is cut at the first one, as at any screen that is gone", () => {
    expect(reconcile(save, DATE)).toMatchObject({ play: { walk: walk.slice(0, 1), future: [] }, changes: [{ kind: "walk-cut", screen: "l-1", at: "s-1", steps: 2 }] });
  });
  it("the search follows the ask both ways and leaves a run's screens out", () => {
    const authored = exploreGame(DATE, { maxStates: 1000 });
    expect(authored).toMatchObject({ complete: true, stuck: [], unreached: [], neverOffered: [] });
    expect(authored.endings.map((e) => [e.screenId, e.picks])).toEqual([
      ["s-5", ["c1", "c2", "c3", "yes"]],
      ["s-6", ["c1", "c2", "c3", "no"]],
    ]);
    expect(exploreGame(withRun(DATE, run), { maxStates: 1000 })).toEqual(authored);
  });
});
