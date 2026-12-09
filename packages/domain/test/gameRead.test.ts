// A ROUTE READ STRAIGHT THROUGH (tiger S2, pool P12): the search's walk to an ending told as the player reads it - the lines
// spoken on each visit in order with the last screen's last line, the choices taken with a failed roll's branch, a screen seen
// twice told twice by its own step - and standing where the player's replay of the same walk stands.
import { describe, expect, it } from "vitest";

import type { Game, Screen } from "../src/game.ts";
import { exploreGame, playPicks } from "../src/gameExplore.ts";
import { hereOf } from "../src/gamePlay.ts";
import { readRoute } from "../src/gameRead.ts";

const AT = "2026-12-09T10:00:00.000Z";
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: "x", locationId: "room", roleIds: [], lines: [], choices: [], ...extra });
const say = (id: string, text: string, extra: object = {}) => ({ id, roleId: "ada", text, takes: [], ...extra });

/** A climb rolled at s-1: made, the yard (s-2); failed, the hall twice over (s-4, back to s-4 by a loop) and the cellar (s-3). */
const game: Game = {
  slug: "climb",
  title: "Climb",
  concepts: [],
  start: "s-1",
  flags: [{ name: "hurt", type: "bool", initial: false }],
  roles: [{ id: "ada", name: "Ada", card: "A climber.", portraits: [] }],
  locations: [{ id: "room", name: "Room", card: "A room." }],
  mechanics: { checks: { dice: "2d6", odds: "words", bands: [{ upTo: 0.5, word: "risky" }, { upTo: 1, word: "likely" }] } },
  screens: [
    screen("s-1", { lines: [say("l-1", "The wall.")], choices: [{ id: "climb", label: "Climb", to: "s-2", check: { target: 7, fail: { to: "s-4", sets: [{ flag: "hurt", op: "set", value: true }] } } }] }),
    screen("s-2", { lines: [say("l-2", "Over.")], ending: { kind: "good", name: "Over" } }),
    screen("s-4", {
      lines: [say("l-4", "The hall."), say("l-5", "My ankle.", { when: { flag: "hurt", op: "eq", value: true } })],
      choices: [{ id: "round", label: "Round again", to: "s-4", once: true }, { id: "down", label: "Down", to: "s-3" }],
    }),
    screen("s-3", { lines: [say("l-3", "The cellar."), say("l-6", "Dark.")], ending: { kind: "bad", name: "Cellar" } }),
  ],
  createdAt: AT,
  updatedAt: AT,
};

const said = (r: ReturnType<typeof readRoute>): readonly string[] => (r?.entries ?? []).map((e) => (e.kind === "line" ? `${e.step}:${e.screen}/${e.lineId}` : `${e.step}>${e.label}${e.roll?.ok === false ? "!" : ""}`));

describe("a route read straight through", () => {
  it("reads the fail branch of a failed roll, a repeated screen once per visit, and the last screen's last line", () => {
    const r = readRoute(game, { picks: ["climb", "round", "down"], to: "end", fails: [0] });
    expect(r?.screenId).toBe("s-3");
    expect(said(r)).toEqual(["0:s-1/l-1", "0>Climb!", "1:s-4/l-4", "1:s-4/l-5", "1>Round again", "2:s-4/l-4", "2:s-4/l-5", "2>Down", "3:s-3/l-3", "3:s-3/l-6"]);
  });
  it("reads the made branch without the fails, and stands where the player's replay stands", () => {
    expect(said(readRoute(game, { picks: ["climb"], to: "end" }))).toEqual(["0:s-1/l-1", "0>Climb", "1:s-2/l-2"]);
    const walk = { picks: ["climb", "down"], to: "end", fails: [0] } as const;
    expect(readRoute(game, walk)?.screenId).toBe(hereOf(playPicks(game, walk.picks, walk.to, walk.fails)?.walk ?? [])?.screen);
  });
  it("reads every ending the search finds to its ending, and stops before a pick the game no longer opens", () => {
    const x = exploreGame(game, { maxStates: 10_000 });
    for (const w of x.endings) expect(readRoute(game, { ...w, to: "end" })?.screenId).toBe(w.screenId);
    expect(readRoute(game, { picks: ["climb", "fly"], to: "end", fails: [0] })).toMatchObject({ screenId: "s-4", closed: { pick: "fly", index: 1 } });
  });
});
