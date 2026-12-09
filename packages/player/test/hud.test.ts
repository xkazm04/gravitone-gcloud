import { describe, expect, it, vi } from "vitest";

import type { Game } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { DEFAULT_BANDS, type GameMechanics } from "@gt/domain/gameMechanics";
import { advance, arrive, back, choose, startPlay, type Play } from "@gt/domain/gameRun";
import { DEFAULT_PREFS, emptyProfile } from "@gt/domain/gameSave";

import { diceOf, facesOf, rollFor, withOdds } from "../src/hud/checks.ts";
import { countersOf, noticesOf, trustOf } from "../src/hud/counters.ts";
import { arrivalOf } from "../src/hud/useArrival.ts";
import { Player } from "../src/player.ts";
import { pageView } from "../src/shell/pages.ts";
import { testStore } from "../src/state/store.ts";
import { PACE } from "../src/story.ts";
import { choicesAt } from "../src/state/moves.ts";
import { GAME } from "./fixtureGame.ts";

// THE HUD OF THE GAME'S MECHANICS (spark game-mechanics WP-2): what is counted and shown, what a move announces, the roll made
// once at the choice and the odds and dice it shows. The fixture ferry gains a shown suspicion, Mara's trust and a checked run.

const ALL: GameMechanics = { counters: { notices: true }, trust: { notices: true }, checks: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS }, flowchart: { marks: true, playFrom: true } };

function withMech(mechanics: GameMechanics | undefined): Game {
  const [pier, ...rest] = GAME.screens;
  if (pier === undefined) throw new Error("the fixture has no pier");
  const run = pier.choices.find((c) => c.id === "run");
  if (run === undefined) throw new Error("the fixture has no run");
  return {
    ...GAME,
    ...(mechanics === undefined ? {} : { mechanics }),
    flags: [
      ...GAME.flags,
      { name: "suspicion", type: "int", initial: 1, min: 0, max: 5, show: { label: "Suspicion", as: "lamps", up: "The harbour watches" } },
      { name: "nerve", type: "int", initial: 2, min: 0, max: 3 },
      { name: "mara_trust", type: "int", initial: 3, min: 0, max: 5, about: "mara", show: { label: "Mara", as: "lamps" } },
    ],
    screens: [
      {
        ...pier,
        choices: pier.choices.map((c) =>
          c.id === "run" ? { ...run, sets: [...(run.sets ?? []), { flag: "suspicion", op: "add", value: 1 }, { flag: "mara_trust", op: "add", value: -1 }], check: { stat: "nerve", target: 9, fail: { to: "s-902" } } } : c,
        ),
      },
      ...rest,
    ],
  };
}
const MECH = withMech(ALL);

function atChoices(g: Game): Play {
  let p = startPlay(g);
  if (p === undefined) throw new Error("no start");
  for (let i = 0; i < 2; i++) p = advance(g, p);
  return p;
}
/** An rng that answers these in turn, so a roll is known: 0.99 is a 6, 0 is a 1. */
const rngOf = (...xs: number[]) => () => xs.shift() ?? 0;

describe("the HUD of a game's mechanics", () => {
  it("the fixture with its mechanics is a game the door takes", () => {
    const r = parseGame(MECH);
    expect(r.ok ? "ok" : r.error.message).toBe("ok");
  });

  it("shows a counter as lit lamps out of all, and draws nothing with counters off", () => {
    const flags = atChoices(MECH).walk[0]?.flags;
    expect(countersOf(MECH, flags)).toEqual([{ flag: "suspicion", label: "Suspicion", as: "lamps", lit: 1, of: 5, value: "1", name: "Suspicion: 1 of 5" }]);
    expect(countersOf(withMech({ trust: { notices: true } }), flags)).toEqual([]);
  });

  it("puts each trust flag under its role's face, and only while trust is on", () => {
    const flags = atChoices(MECH).walk[0]?.flags;
    expect(trustOf(MECH, flags).map((f) => [f.roleId, f.name, f.meter.lit, f.meter.of])).toEqual([["mara", "Mara", 3, 5]]);
    expect(trustOf(withMech({ counters: { notices: true } }), flags)).toEqual([]);
  });

  it("announces what a move changed in the flag's words, else the engine's, and keeps quiet when asked", () => {
    const from = { suspicion: 1, mara_trust: 3 };
    const to = { suspicion: 2, mara_trust: 2 };
    expect(noticesOf(MECH, from, to, DEFAULT_PREFS)).toEqual(["The harbour watches", "Mara falls"]);
    expect(noticesOf(MECH, from, to, { ...DEFAULT_PREFS, notices: false })).toEqual([]);
    expect(noticesOf(withMech({ ...ALL, trust: { notices: false } }), from, to, DEFAULT_PREFS)).toEqual(["The harbour watches"]);
    expect(noticesOf(withMech(undefined), from, to, DEFAULT_PREFS)).toEqual([]);
  });

  it("rolls once at the choice: value and bonus against the target, and none for a plain choice or with checks off", () => {
    const p = atChoices(MECH);
    expect(rollFor(MECH, p, "run", rngOf(0.99, 0))).toEqual({ value: 7, ok: true });
    expect(rollFor(MECH, p, "run", rngOf(0.5, 0))).toEqual({ value: 5, ok: false });
    expect(rollFor(MECH, p, "wait", rngOf(0.99, 0.99))).toBeUndefined();
    expect(rollFor(withMech({ counters: { notices: true } }), p, "run", rngOf(0.99, 0.99))).toBeUndefined();
  });

  it("back over a checked choice and the same pick again replays its roll, never a second throw", () => {
    const p = atChoices(MECH);
    const failed = choose(MECH, p, "run", { value: 3, ok: false });
    const again = back(MECH, failed);
    expect(rollFor(MECH, again, "run", rngOf(0.99, 0.99))).toEqual({ value: 3, ok: false });
  });

  it("shows a checked choice's odds in the note beside its label, a band word (7+ on 2d6: 58%, risky) with words on", () => {
    const c = withOdds(choicesAt(MECH, atChoices(MECH)));
    expect(c.find((x) => x.id === "run")?.note).toBe("risky");
    expect(c.find((x) => x.id === "wait")?.note).toBeUndefined();
  });

  it("throws the dice after a rolled arrival by play, and not on back, a load or a roll the search made", () => {
    const p = choose(MECH, atChoices(MECH), "run", { value: 9, ok: true });
    const base = { game: MECH, prefs: DEFAULT_PREFS, replay: false, play: p, arrived: 4 } as const;
    expect(arrivalOf({ ...base, how: "play" }).dice).toEqual({ key: 4, dice: "2d6", value: 9, ok: true });
    expect(arrivalOf({ ...base, how: "play" }).notices).toEqual(["The harbour watches", "Mara falls"]);
    expect(arrivalOf({ ...base, how: "back" })).toEqual({ arrived: 4, notices: [], live: false });
    expect(diceOf(MECH, { screen: "s-102", flags: {}, via: { choice: "run", label: "Run", roll: { ok: true } } }, 1)).toBeUndefined();
  });

  it("draws a 2d6 sum as two faces that add up to it", () => {
    for (let v = 2; v <= 12; v++) {
      const f = facesOf({ dice: "2d6", value: v });
      expect([f.length, (f[0] ?? 0) + (f[1] ?? 0), Math.max(...f) <= 6, Math.min(...f) >= 1]).toEqual([2, v, true, true]);
    }
    expect(facesOf({ dice: "d20", value: 17 })).toEqual([17]);
  });

  it("adds Trust and Routes to the pause menu only with their mechanics on", () => {
    const input = { game: MECH, media: () => undefined, play: atChoices(MECH), saves: [], unread: [], profile: emptyProfile("ferry"), prefs: DEFAULT_PREFS };
    expect(pageView("menu", input).items.map((x) => x.id)).toEqual(["resume", "save", "load", "history", "trust", "routes", "prefs", "title"]);
    const plain = withMech(undefined);
    expect(pageView("menu", { ...input, game: plain }).items.map((x) => x.id)).toEqual(["resume", "save", "load", "history", "prefs", "title"]);
  });
});

describe("a run started from the route map", () => {
  it("is kept in an autosave of its own, so the run it leaves keeps the one it was in", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T10:00:00.000Z") });
    try {
      const p = new Player({ game: GAME, store: testStore() });
      await p.start();
      p.takeItem("title", "new");
      for (let i = 0; i < 20; i++) p.press();
      await vi.advanceTimersByTimeAsync(PACE.choice);
      await p.settled();
      const before = p.snapshot().saves.map((x) => [x.slot, x.screenId]);
      expect(before).toEqual([["auto-1", "s-101"]]);
      void p.quickSave();
      await p.settled();
      p.playFrom(arrive([{ screen: "s-103", flags: { brave: true } }]));
      p.press();
      p.press();
      await p.settled();
      const kept = new Map(p.snapshot().saves.map((x) => [x.slot, x.screenId]));
      expect([kept.get("auto-1"), kept.get("auto-2")]).toEqual(["s-101", "s-103"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
