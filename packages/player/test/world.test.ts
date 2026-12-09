import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { heartFlagName } from "@gt/domain/gameHeart";
import { hereOf } from "@gt/domain/gamePlay";
import { reconcile } from "@gt/domain/gameReconcile";
import { choose, startPlay, type Play } from "@gt/domain/gameRun";
import { parseGameSave } from "@gt/domain/gameSave.schema";

import { retryPlay } from "../src/date/heart.ts";
import { Player } from "../src/player.ts";
import { testStore } from "../src/state/store.ts";
import { PACE } from "../src/story.ts";
import { aheadKey, divert, targetOf } from "../src/world/divert.ts";
import { paints, paintStep, PAINT_EVERY_MS, PAINT_FOR_MS, stillOf } from "../src/world/paint.ts";
import { DATE_GAME as G, LIVE_1, SHA } from "./dateGame.ts";

// THE LIVE WORLD IN THE PLAYER (src/world, src/player.ts): where a way on lands once a scene was written ahead, a run's
// scenes joining the played game, a save that names its run, and late paint's asking. Seams are written here.

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-09T10:00:00.000Z") }));
afterEach(() => void vi.useRealTimers());

const WITH = { ...G, screens: [...G.screens, LIVE_1] };
const RUN = { id: "r-abc123", screens: [LIVE_1] };
const begin = (): Play => {
  const p = startPlay(G);
  if (p === undefined) throw new Error("no start");
  return p;
};
const screens = (p: Play): readonly string[] => p.walk.map((s) => s.screen);

describe("where a way on lands", () => {
  it("lands on the scene written ahead instead of the written way, with what led there", () => {
    const from = begin();
    const p = divert(WITH, from, choose(WITH, from, "in"), "l-1", "in");
    expect(screens(p)).toEqual(["s-1", "l-1"]);
    expect(hereOf(p.walk)?.via).toEqual({ choice: "in", label: "Step in" });
    expect(p.future).toEqual([]);
  });

  it("lands where the engine took it with nothing written ahead, onto an ending, or from a live scene", () => {
    const from = begin();
    const went = choose(WITH, from, "in");
    expect(divert(WITH, from, went, undefined, "in")).toBe(went);
    const atWords = choose(WITH, from, "in");
    const away = choose(WITH, atWords, "leave");
    expect(divert(WITH, atWords, away, "l-1", "leave")).toBe(away);
    const onLive = divert(WITH, from, went, "l-1", "in");
    const words = choose(WITH, onLive, "words");
    expect(divert(WITH, onLive, words, "s-3", "words")).toBe(words);
  });

  it("lands a way that names a scene not written yet on the next landmark, never stranded", () => {
    const onLive = divert(WITH, begin(), choose(WITH, begin(), "in"), "l-1", "in");
    const stuck = choose(WITH, onLive, "on");
    expect(stuck).toBe(onLive);
    const moves = [{ flag: heartFlagName("mara", "interest"), op: "add" as const, value: 1 }];
    const p = divert(WITH, onLive, stuck, undefined, "on", moves);
    expect(screens(p)).toEqual(["s-1", "l-1", "s-2"]);
    expect(hereOf(p.walk)?.flags[heartFlagName("mara", "interest")]).toBe(3);
    expect(hereOf(p.walk)?.via).toEqual({ choice: "on", label: "Lean closer", moves });
  });

  it("keys a write-ahead by the step and names its target", () => {
    expect(aheadKey(begin().walk)).toBe("1 s-1");
    expect(targetOf(LIVE_1)).toBe("l-1");
    expect(targetOf({ landmark: "s-2" })).toBe("s-2");
  });
});

describe("a run beside the written game", () => {
  it("joins the played game, keeps the walk, and is named by the saves", async () => {
    const store = testStore();
    const p = new Player({ game: G, store });
    await p.start();
    p.takeItem("title", "new");
    p.setRun(RUN);
    expect(p.runId).toBe("r-abc123");
    expect(p.snapshot().game.screens.map((s) => s.id)).toContain("l-1");
    p.setRun(RUN);
    expect(p.snapshot().game.screens.filter((s) => s.id === "l-1")).toHaveLength(1);
    p.setLanding((from, next, choiceId, moves) => divert(p.snapshot().game, from, next, aheadKey(from.walk) === "1 s-1" ? "l-1" : undefined, choiceId, moves));
    for (let i = 0; i < 4; i++) p.press();
    await vi.advanceTimersByTimeAsync(PACE.choice);
    p.choose("in");
    expect(screens(p.snapshot().play ?? begin())).toEqual(["s-1", "l-1"]);
    await p.settled();
    const auto = p.snapshot().saves.find((s) => s.screenId === "l-1");
    expect(auto?.run).toBe("r-abc123");
    const door = parseGameSave(structuredClone(auto));
    expect(door.ok).toBe(true);
    if (!door.ok) return;
    expect(reconcile(door.value, WITH).changes).toEqual([]);
    expect(reconcile(door.value, G).changes[0]).toMatchObject({ kind: "walk-cut", screen: "l-1" });
  });

  it("reads a save's run back before it is brought, and a new game leaves the run", async () => {
    const store = testStore();
    const first = new Player({ game: G, store });
    await first.start();
    first.setRun(RUN);
    first.place(divert(WITH, begin(), choose(WITH, begin(), "in"), "l-1", "in"));
    await first.quickSave();
    const runs = vi.fn(async (id: string) => (id === RUN.id ? RUN : undefined));
    const again = new Player({ game: G, store, runs });
    await again.start();
    again.takeItem("load", "quick-1");
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toHaveBeenCalledWith("r-abc123");
    expect(hereOf(again.snapshot().play?.walk ?? [])?.screen).toBe("l-1");
    again.newGame();
    expect(again.runId).toBeUndefined();
    expect(again.snapshot().game.screens.some((s) => s.id === "l-1")).toBe(false);
  });

  it("goes back to the beat as a fresh walk, its moves riding the way out", async () => {
    const p = new Player({ game: G, store: testStore() });
    await p.start();
    const end = choose(G, choose(G, choose(G, begin(), "in"), "stay"), "no");
    p.place(end);
    const back = retryPlay(G.screens, end.walk);
    if (back === undefined) throw new Error("nowhere to go back to");
    p.retry(back.play);
    expect(screens(p.snapshot().play ?? begin())).toEqual(["s-1", "s-2"]);
    await vi.advanceTimersByTimeAsync(PACE.choice);
    p.choose("stay", [{ flag: heartFlagName("mara", "interest"), op: "add", value: 2 }]);
    expect(hereOf(p.snapshot().play?.walk ?? [])?.flags[heartFlagName("mara", "interest")]).toBe(4);
  });
});

describe("late paint", () => {
  it("asks again while the picture is drawn, for three minutes at most", () => {
    expect(paintStep({ pending: true }, 0, 1_000)).toBe("again");
    expect(paintStep({ pending: true }, 0, PAINT_FOR_MS - PAINT_EVERY_MS + 1)).toBe("stop");
    expect(paintStep({ blobSha: SHA("f") }, 0, 1_000)).toEqual({ sha: SHA("f") });
    expect(paintStep(null, 0, 1_000)).toBe("stop");
  });

  it("paints a live scene of a run only, standing in its place's plate until the picture lands", () => {
    expect([paints("l-1", "r-abc123"), paints("s-1", "r-abc123"), paints("l-1", undefined)]).toEqual([true, false, false]);
    expect(stillOf(LIVE_1, G.locations, undefined)).toBe(SHA("e"));
    expect(stillOf(LIVE_1, G.locations, { screenId: "l-1", sha: SHA("f"), pending: false })).toBe(SHA("f"));
    expect(stillOf(LIVE_1, G.locations, { screenId: "l-9", sha: SHA("f"), pending: false })).toBe(SHA("e"));
    expect(stillOf({ id: "s-1", locationId: "studio" }, G.locations, undefined)).toBeUndefined();
  });
});
