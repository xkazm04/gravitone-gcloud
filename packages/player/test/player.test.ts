import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Game } from "@gt/domain/game";
import { err, type Result } from "@gt/domain/errors";

import { standing } from "../src/game.ts";
import { Player } from "../src/player.ts";
import type { Sound } from "../src/state/state.ts";
import { testStore, type SaveStore } from "../src/state/store.ts";
import { PACE } from "../src/story.ts";
import { fixtureReads, GAME, SHA } from "./fixtureGame.ts";

// THE PLAYER WITH NO PAGE IN IT (src/player.ts, src/story.ts): a clock the test moves and a store of its own.

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") }));
afterEach(() => void vi.useRealTimers());

const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
const at = (p: Player): string => {
  const s = standing(p.snapshot().game, p.snapshot().play);
  return s === undefined ? "nowhere" : `${s.screen.id}/${s.line?.id ?? "rest"}`;
};
async function mounted(store: SaveStore = testStore(), game: Game = GAME, sound?: Sound): Promise<Player> {
  const p = new Player({ game, store });
  await p.start(sound);
  return p;
}
async function begun(store?: SaveStore, game?: Game, sound?: Sound): Promise<Player> {
  const p = await mounted(store, game, sound);
  p.takeItem("title", "new");
  return p;
}
/** Every line read, and the choices up long enough to be meant. */
async function read(p: Player): Promise<void> {
  for (let i = 0; i < 20 && !at(p).endsWith("/rest"); i++) p.press();
  await pass(PACE.choice);
}
const slots = (p: Player): readonly string[] => p.snapshot().saves.map((s) => s.slot).sort();
const pref = (p: Player, id: string, to: number): void => p.setPref(id, to);

describe("telling the story", () => {
  it("is told over a game the door takes", () => expect(fixtureReads()).toBe("ok"));

  it("completes the line on one press and moves on with the next", async () => {
    const p = await begun();
    expect([at(p), p.snapshot().full]).toEqual(["s-101/l1", false]);
    p.press();
    expect([at(p), p.snapshot().full]).toEqual(["s-101/l1", true]);
    p.press();
    expect(at(p)).toBe("s-101/l2");
  });

  it("does not choose by the press that was meant for the last line", async () => {
    const p = await begun();
    for (let i = 0; i < 4; i++) p.press();
    expect(at(p)).toBe("s-101/rest");
    p.choose("wait");
    expect(at(p)).toBe("s-101/rest");
    await pass(PACE.choice);
    p.choose("wait");
    expect(at(p)).toBe("s-102/l1");
  });

  it("steps back a line and forward along the same way", async () => {
    const p = await begun();
    await read(p);
    p.chooseAt(2);
    p.back();
    p.back();
    expect(at(p)).toBe("s-101/l2");
    p.forward();
    p.forward();
    expect([at(p), p.snapshot().play?.walk.at(-1)?.flags["brave"]]).toEqual(["s-102/l1", true]);
  });

  it("skips what was read and stops on the first line that was not, unless the player skips all", async () => {
    const store = testStore();
    const first = await begun(store);
    await read(first);
    first.choose("wait");
    await first.settled();
    const p = await begun(store);
    p.skip();
    await pass(1000);
    expect([at(p), p.snapshot().skipping]).toEqual(["s-101/rest", false]);
    p.choose("run");
    p.skip();
    await pass(1000);
    await pass(PACE.choice);
    p.choose("slip");
    expect(at(p)).toBe("s-103/bold");
    // The hall is new: back on the pier's side of it, skip brings the new line up and waits there.
    const q = await begun(testStore());
    q.skip();
    await pass(1000);
    expect([at(q), q.snapshot().skipping]).toEqual(["s-101/l2", false]);
    pref(q, "skipUnseen", 1);
    q.back();
    q.skip();
    await pass(1000);
    expect(at(q)).toBe("s-101/rest");
  });

  it("goes on by itself after the reading time, and stops at choices", async () => {
    const p = await mounted();
    pref(p, "auto", 2);
    p.takeItem("title", "new");
    await pass(1500);
    expect(at(p)).toBe("s-101/l1");
    await pass(1500);
    expect(at(p)).toBe("s-101/l2");
    await pass(20_000);
    expect(at(p)).toBe("s-101/rest");
  });

  it("waits for a spoken line's end and half a second more before it goes on", async () => {
    const take = { id: "t1", blobSha: SHA("9"), voiceId: "v", chars: 6, at: GAME.createdAt };
    const spoken: Game = { ...GAME, screens: GAME.screens.map((s) => (s.id === "s-101" ? { ...s, lines: s.lines.map((l) => ({ ...l, takes: [take] })) } : s)) };
    const nothing = (): void => undefined;
    const sound: Sound = {
      music: nothing, sfx: nothing, quiet: nothing, setPrefs: nothing, unlock: nothing,
      warm: async () => undefined,
      state: () => "running",
      voice: () => new Promise((done) => setTimeout(() => done("ended"), 10_000)),
    };
    const p = await mounted(testStore(), spoken, sound);
    pref(p, "auto", 2);
    p.takeItem("title", "new");
    await pass(10_000 + PACE.tail - 50);
    expect(at(p)).toBe("s-101/l1");
    await pass(100);
    expect(at(p)).toBe("s-101/l2");
  });
});

describe("a timed choice", () => {
  async function atGate(): Promise<Player> {
    const p = await begun();
    await read(p);
    p.choose("wait");
    p.press();
    p.press();
    expect([at(p), p.snapshot().timed]).toEqual(["s-102/rest", 5]);
    return p;
  }

  it("takes its own when the time is out", async () => {
    const p = await atGate();
    await pass(4900);
    expect(at(p)).toBe("s-102/rest");
    await pass(200);
    expect(at(p)).toBe("s-902/l1");
  });

  it("stands still under a menu and in a hidden tab, and goes on with what was left", async () => {
    const p = await atGate();
    await pass(3000);
    p.open("menu");
    await pass(60_000);
    p.close();
    p.show(false);
    await pass(60_000);
    expect(at(p)).toBe("s-102/rest");
    p.show(true);
    await pass(1900);
    expect(at(p)).toBe("s-102/rest");
    await pass(200);
    expect(at(p)).toBe("s-902/l1");
  });

  it("has no limit for a player who asked for none", async () => {
    const p = await atGate();
    p.open("menu");
    p.open("prefs");
    pref(p, "noTimeLimit", 0);
    p.close();
    p.close();
    await pass(600_000);
    expect([at(p), p.snapshot().timed]).toEqual(["s-102/rest", undefined]);
  });
});

describe("keeping", () => {
  it("comes back to the same line after a reload", async () => {
    const store = testStore();
    const p = await begun(store);
    p.press();
    p.press();
    await p.settled();
    const q = await mounted(store);
    expect(q.page).toBe("title");
    q.takeItem("title", "continue");
    expect([at(q), q.snapshot().told]).toEqual(["s-101/l2", undefined]);
  });

  it("starts the next autosave at every choice", async () => {
    const p = await begun();
    await read(p);
    await p.settled();
    expect(slots(p)).toEqual(["auto-1"]);
    p.choose("wait");
    await pass(1);
    await p.settled();
    expect(slots(p)).toEqual(["auto-1", "auto-2"]);
  });

  it("asks before it writes over a slot, and before a new game leaves what is in no save", async () => {
    const p = await begun();
    p.press();
    p.press();
    p.open("menu");
    p.open("save");
    p.takeItem("save", "1");
    await pass(1);
    expect([slots(p).includes("1"), p.snapshot().ask]).toEqual([true, undefined]);
    p.takeItem("save", "1");
    expect(p.snapshot().ask?.yes).toBe("Replace");
    p.answer(false);
    p.toTitle();
    p.takeItem("title", "new");
    expect([p.snapshot().ask, at(p)]).toEqual([undefined, "s-101/l1"]);
    p.press();
    p.press();
    p.toTitle();
    p.takeItem("title", "new");
    expect(p.snapshot().ask?.text).toContain("The Pier");
    p.answer(false);
    expect([p.page, at(p)]).toEqual(["title", "s-101/l2"]);
    p.open("load");
    p.takeItem("load", "1");
    expect(p.snapshot().ask?.yes).toBe("Load");
    p.answer(true);
    expect([p.page, at(p)]).toEqual(["play", "s-101/l2"]);
  });

  it("loads a save from before scenes were deleted and flags changed, and says so about the story", async () => {
    const store = testStore();
    const p = await begun(store);
    await read(p);
    p.choose("run");
    await read(p);
    p.choose("slip");
    expect(at(p)).toBe("s-103/bold");
    await p.quickSave();
    await p.settled();
    const edited: Game = {
      ...GAME,
      updatedAt: "2026-12-09T10:00:00.000Z",
      flags: [{ name: "calm", type: "bool", initial: true }],
      screens: GAME.screens.filter((s) => s.id !== "s-103").map((s) => ({ ...s, choices: s.choices.filter((c) => c.to !== "s-103").map(({ sets: _, ...c }) => c) })),
    };
    const q = await mounted(store, edited);
    q.open("load");
    q.takeItem("load", "quick-1");
    const told = (q.snapshot().told ?? []).join(" ");
    expect(at(q).startsWith("s-102/")).toBe(true);
    expect(told).toContain("no longer part of the story. You stand at “The Gate”");
    expect(told).toContain("counts differently now");
    expect(told).not.toMatch(/s-10|brave|calm/);
    await pass(60_000);
    expect(at(q).startsWith("s-102/")).toBe(true);
    q.heard();
    expect(q.snapshot().told).toBeUndefined();
  });

  it("plays on over a store that refuses, and shows the store's own words", async () => {
    const no = async (): Promise<Result<true>> => err("unavailable", "QuotaExceededError: the disk is full");
    const p = await begun({ ...testStore(), putSaves: no, mergeProfile: no });
    await read(p);
    p.choose("wait");
    await pass(1);
    await p.settled();
    expect([at(p), p.snapshot().trouble, slots(p)]).toEqual(["s-102/l1", "QuotaExceededError: the disk is full", []]);
    p.dismiss();
    await p.quickSave();
    expect([p.snapshot().trouble, p.snapshot().kept]).toEqual(["QuotaExceededError: the disk is full", 0]);
  });

  it("plays a seen scene again and keeps nothing of it", async () => {
    const p = await begun();
    await read(p);
    p.choose("wait");
    await p.settled();
    const saves = p.snapshot().saves;
    p.toTitle();
    p.open("gallery");
    p.takeItem("gallery", "s-101");
    expect([at(p), p.snapshot().replay]).toEqual(["s-101/l1", true]);
    for (let i = 0; i < 4; i++) p.press();
    await p.settled();
    expect([p.page, p.snapshot().replay, at(p), p.snapshot().saves]).toEqual(["gallery", false, "s-102/l1", saves]);
  });

  it("begins at the start again from an ending", async () => {
    const p = await begun();
    await read(p);
    p.choose("wait");
    await read(p);
    p.choose("stay");
    await read(p);
    expect(p.snapshot().profile.endings).toEqual(["s-902"]);
    p.newGame();
    expect([at(p), p.snapshot().play?.walk.length]).toEqual(["s-101/l1", 1]);
  });
});
