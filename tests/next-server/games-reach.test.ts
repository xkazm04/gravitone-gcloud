// WHERE RANDOM PLAYERS GO, ON THE SERVER (tiger S3) - lib/games/reach.ts over a temp kernel and a temp GAMES_STORE_DIR.
// The plays wait in the state search's one-at-a-time queue and are kept per updatedAt; a listening stop resolves to screen
// ids BEFORE askLines, so its receipt is exactly the uncovered receipt of those screens (same token, same characters) and
// the owner's confirm launches it as any other. No vendor is reached: the confirm is dry.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-game-reach-"));
  process.env["GAMES_STORE_DIR"] = path.join(dir, "games");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Choice, Game, Line, Screen } from "@gt/domain/game";
import type { Searched } from "@gt/domain/gameSearch";
import { reachStop, type ReachShare } from "@gt/domain/gameReachShare";
import { closeProcessKernel, processKernel } from "@gt/kernel/process";
import type { Store } from "@gt/kernel/store";

import { searchGame } from "../../lib/games/check.ts";
import { askLines, confirmAsk, readGameNow } from "../../lib/games/jobs.ts";
import { askLinesAtStop, reachBrief, reachGame, reachRead } from "../../lib/games/reach.ts";
import { billedChars } from "../../lib/producers/gameLines.ts";

const AT = "2026-12-09T10:00:00.000Z";
const VOICE = "MaraVoice0123456789x";
const go = (id: string, to: string): Choice => ({ id, label: `Go ${id}`, to });
const said = (id: string, text: string): Line => ({ id, roleId: "mara", text, takes: [] });
const screen = (id: string, choices: readonly Choice[], lines: readonly Line[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: ["mara"], lines, choices, ...extra });

// s-1 forks three ways; s-2 is the one every road but one passes, s-3 and s-4 are side roads.
function game(slug: string, updatedAt = AT): Game {
  return {
    slug,
    title: "Ferry",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Mara", card: "m" }], picked: true }],
    start: "s-1",
    flags: [],
    roles: [{ id: "mara", name: "Mara", card: "Mara Venn, 34", voiceId: VOICE }],
    locations: [{ id: "dock", name: "Dock", card: "Wet." }],
    screens: [
      screen("s-1", [go("a", "s-2"), go("b", "s-2"), go("c", "s-3")], [said("l-1", "The last ferry left an hour ago.")]),
      screen("s-2", [go("d", "s-5"), go("e", "s-4")], [said("l-1", "Then we wait."), said("l-2", "Not here we don't.")]),
      screen("s-3", [go("f", "s-5")], [said("l-1", "Who keeps a fire for nobody?")]),
      screen("s-4", [go("g", "s-5")], [said("l-1", "I do, and I always have, every night of the year.")]),
      screen("s-5", [], [said("l-1", "Dawn.")], { ending: { kind: "good", name: "Dawn" } }),
    ],
    createdAt: AT,
    updatedAt,
  };
}

function seed(g: Game): void {
  mkdirSync(path.join(ROOT, "games", g.slug), { recursive: true });
  writeFileSync(path.join(ROOT, "games", g.slug, "game.json"), JSON.stringify(g));
}

let store: Store;
const must = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

beforeAll(() => {
  store = must(processKernel(path.join(ROOT, "kernel.sqlite"))).store;
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

const turn = (): Promise<void> => new Promise((r) => setImmediate(r));
const EMPTY: ReachShare = { runs: 1, seed: 1, screens: [], endings: [], stuck: 0, cut: 0, seen: 0, heard: 0, chars: 0 };

describe("the plays on the server", () => {
  it("wait behind a running search, join a run in progress, and are kept until the game is written again", async () => {
    const g = game("queue");
    let endSearch: () => void = () => undefined;
    const search = searchGame(g, 10, () => new Promise<Searched>((ok_) => (endSearch = () => ok_({ complete: true, states: 1, endings: [], stuck: [], unreached: [], neverOffered: [], readings: { redone: [], echoes: [] }, promises: [] }))));
    let calls = 0;
    const run = async (): Promise<ReachShare> => {
      calls += 1;
      return EMPTY;
    };
    const a = reachGame(g, { run });
    const b = reachGame(g, { run });
    expect(b).toBe(a);
    await turn();
    await turn();
    expect(calls).toBe(0);
    endSearch();
    await search;
    expect(await a).toBe(EMPTY);
    expect(calls).toBe(1);
    expect(await reachGame(g, { run })).toBe(EMPTY);
    expect(calls).toBe(1);
    await reachGame({ ...g, updatedAt: "2026-12-09T11:00:00.000Z" }, { run });
    expect(calls).toBe(2);
  });

  it("plays the game for real with billed characters, the same answer for the same game", async () => {
    const g = game("real");
    const r = await reachGame(g);
    expect(r.screens[0]?.screenId).toBe("s-1");
    expect(r.endings).toEqual([{ screenId: "s-5", share: 1 }]);
    expect(r.chars).toBe(g.screens.flatMap((s) => s.lines).reduce((n, l) => n + billedChars(l), 0));
    const read = reachRead(g, r);
    expect(read.stops.map((s) => s.of)).toEqual([0.5, 0.75, 0.9]);
    const brief = await reachBrief(g);
    expect(brief.of).toBe("random plays");
    expect(brief.screensCount).toBe(5);
  });
});

describe("a listening stop asks through the unchanged receipt", () => {
  it("resolves to the most-seen screens first and prices exactly their uncovered lines", async () => {
    const g = game("stop");
    seed(g);
    const stop = reachStop(await reachGame(must(readGameNow("stop"))), 0.5);
    expect(stop.screenIds.length).toBeGreaterThan(0);
    expect(stop.screenIds.length).toBeLessThan(g.screens.length);
    const asked = must(await askLinesAtStop("stop", 0.5, { store }));
    const plain = must(askLines("stop", { kind: "uncovered", screenIds: stop.screenIds }, { store }));
    expect(asked.receiptId).toBe(plain.receiptId);
    expect(asked.units).toBe(g.screens.filter((s) => stop.screenIds.includes(s.id)).flatMap((s) => s.lines).reduce((n, l) => n + billedChars(l), 0));
    const all = must(askLines("stop", { kind: "uncovered" }, { store }));
    expect(asked.units).toBeLessThan(all.units);
    const launched = must(confirmAsk(asked.receiptId, "dry", { store }));
    expect(launched.kind).toBe("launched");
  });

  it("the agent asks too, and its receipt is still the owner's to confirm", async () => {
    seed(game("agent"));
    const asked = must(await askLinesAtStop("agent", 0.75, { store, actor: { kind: "agent", id: "claude" } }));
    const r = confirmAsk(asked.receiptId, "dry", { store, actor: { kind: "agent", id: "claude" } });
    expect(r.ok).toBe(false);
  });
});
