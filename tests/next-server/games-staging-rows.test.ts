// THE STAGING DESK'S ROWS AND KEYS (spark game-engine WP-E), pure: whose value is in force, a press drawn before its answer and
// dropped once the read shows it, the order the desk walks, a walk opened at its end, and the keys joined to the app's table.
import { describe, expect, it } from "vitest";

import type { Game, Screen } from "@gt/domain/game";
import { playPicks } from "@gt/domain/gameExplore";
import { hereOf } from "@gt/domain/gamePlay";
import { gameBeats } from "@gt/domain/gameRoom";
import { KEYMAP } from "@gt/ui/keymap/bindings";
import { staging, STAGING } from "@gt/ui/keymap/stagingBindings";

import { originOf } from "../../app/(studio)/games/[slug]/_player/origin.ts";
import { poseOf } from "../../app/(studio)/games/[slug]/_room/model.ts";
import { deskOrder, lineRows, overlaid, screenRows, unsettled, type Pending } from "../../app/(studio)/games/[slug]/_room/stagingRows.ts";

const AT = "2026-12-08T10:00:00.000Z";
const LATER = "2026-12-08T10:00:01.000Z";
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: "x", locationId: "dock", roleIds: [], lines: [], choices: [], ...extra });
const s1 = screen("s-1", { lines: [{ id: "l-1", roleId: "ada", text: "Cold.", pose: "angry", takes: [] }, { id: "l-2", roleId: "narrator", text: "It was.", takes: [] }], choices: [{ id: "a", label: "On", to: "s-2" }] });
const game: Game = {
  slug: "ferry",
  title: "Ferry",
  concepts: [],
  start: "s-1",
  flags: [],
  roles: [{ id: "ada", name: "Ada", card: "A pilot.", portraits: [{ pose: "neutral", blobSha: "c".repeat(64), at: AT }] }],
  locations: [{ id: "dock", name: "Dock", card: "Wet.", weather: "rain" }],
  screens: [s1, screen("s-2", { next: [{ id: "r", to: "s-3" }] }), screen("s-3", { ending: { kind: "good", name: "Dawn" } })],
  createdAt: AT,
  updatedAt: AT,
};
const rowOf = (g: Game, label: string, owned = new Set<string>()) => screenRows(g, g.screens[0] ?? s1, owned).find((r) => r.label === label);

describe("the rows", () => {
  it("say whose value is in force", () => {
    expect(rowOf(game, "weather")).toMatchObject({ from: "location", value: "rain", none: "location's: rain", owned: false });
    expect(rowOf(game, "way in")).toMatchObject({ from: "none", value: "cut" });
    const g = { ...game, screens: [{ ...s1, staging: { weather: "snow" as const } }, ...game.screens.slice(1)] };
    expect(rowOf(g, "weather", new Set(["screen/s-1/weather"]))).toMatchObject({ from: "own", value: "snow", owned: true });
  });
  it("give the narrator no pose, and name the portrait an undrawn one falls back to", () => {
    const [ada, narrator] = s1.lines;
    if (ada === undefined || narrator === undefined) throw new Error("the fixture lost its lines");
    expect(lineRows(game, s1, narrator, new Set()).map((r) => r.label)).toEqual(["effect"]);
    expect(poseOf(game, ada)).toEqual({ pose: "angry", plays: "neutral", missing: "not drawn · neutral plays" });
  });
});

describe("a press before its answer", () => {
  const p: Pending = { n: 1, spot: { on: "screen", id: "s-1", field: "weather" }, value: "snow" };
  it("is drawn over the read and marked as the owner's", () => {
    const o = overlaid(game, [], [p]);
    expect(o.game.screens[0]?.staging).toEqual({ weather: "snow" });
    expect([...o.owned]).toEqual(["screen/s-1/weather"]);
    expect([...overlaid(game, ["screen/s-1/weather"], [{ n: 2, spot: p.spot }]).owned]).toEqual([]);
  });
  it("stays until a read at least as new as its write", () => {
    expect(unsettled([p], LATER)).toHaveLength(1);
    expect(unsettled([{ ...p, until: LATER }], AT)).toHaveLength(1);
    expect(unsettled([{ ...p, until: LATER }], LATER)).toHaveLength(0);
  });
});

describe("the walk", () => {
  it("runs act by act in the story's order", () => {
    expect(deskOrder(["a", "b", "c", "d"], (x) => (x === "b" ? 2 : 1))).toEqual(["a", "c", "d", "b"]);
  });
  it("is played from its picks to its end through the routes, or to the screen it names", () => {
    const end = playPicks(game, ["a"], "end");
    expect(end && hereOf(end.walk)?.screen).toBe("s-3");
    const o = originOf(game, "s-3", { picks: ["a"], to: "s-2" });
    expect(o?.walked).toBe(true);
    expect(o && hereOf(o.play.walk)?.screen).toBe("s-2");
    const stays = originOf(game, "s-2", { picks: ["a"] });
    expect(stays && hereOf(stays.play.walk)?.screen).toBe("s-2");
  });
  it("replays a witness through a failed roll to the screen the search found it on", () => {
    const dice: Game = {
      ...game,
      mechanics: { checks: { dice: "2d6", odds: "words", bands: [{ upTo: 0.5, word: "risky" }, { upTo: 1, word: "likely" }] } },
      screens: [screen("s-1", { choices: [{ id: "a", label: "Leap", to: "s-2", check: { target: 7, fail: { to: "s-3" } } }] }), screen("s-2", { ending: { kind: "good", name: "Over" } }), screen("s-3", { ending: { kind: "bad", name: "Fell" } })],
    };
    const failed = originOf(dice, "s-3", { picks: ["a"], to: "end", fails: [0] });
    expect(failed && hereOf(failed.play.walk)?.screen).toBe("s-3");
    const made = originOf(dice, "s-2", { picks: ["a"], to: "end" });
    expect(made && hereOf(made.play.walk)?.screen).toBe("s-2");
  });
  it("counts a route as a step of the story", () => {
    const beats = gameBeats(game);
    expect(beats.longest).toBe(3);
    expect(beats.from.get("s-3")).toEqual(["s-2"]);
  });
});

describe("the desk's keys", () => {
  it("join the app's table once each, and open the desk from the room and the page", () => {
    for (const b of staging) expect(KEYMAP.rows.filter((r) => r.binding.mode === b.mode && r.binding.verb === b.verb), `${b.mode} ${b.verb}`).toHaveLength(1);
    const keys = staging.filter((b) => b.mode === STAGING).flatMap((b) => b.keys);
    expect(new Set(keys).size).toBe(keys.length);
    for (const mode of ["games", "gamepage"]) expect(KEYMAP.rows.filter((r) => r.binding.mode === mode && r.binding.keys.includes("T")), mode).toHaveLength(1);
  });
});
