import { describe, expect, it } from "vitest";

import type { Game, Screen } from "@gt/domain/game";
import { hereOf, offered } from "@gt/domain/gamePlay";
import { choose, startPlay } from "@gt/domain/gameRun";

import { heard, liveFor, START, turnsLeft, type LiveSeam } from "../src/live/seam.ts";

// A LIVE SCREEN IN THE PLAYER (src/live): whether it plays live, and what each answer does to the talk. The seam is a stub;
// nothing here reaches a model.

const AT = "2026-12-09T10:00:00.000Z";
const room: Screen = {
  id: "s-1",
  title: "Interview Room",
  happens: "Hale sits across the table.",
  locationId: "station",
  roleIds: ["hale"],
  lines: [],
  choices: [
    { id: "suspicious", label: "Hale grows suspicious", to: "s-2", sets: [{ flag: "hale_suspicion", op: "add", value: 2 }] },
    { id: "trusts", label: "Hale opens up", to: "s-2" },
  ],
  live: { roleId: "hale", goal: "Where was Hale?", turnsMax: 2, facts: [{ text: "Hale was a constable." }] },
};
const { live: _live, ...bare } = room;
const GAME: Game = {
  slug: "lantern",
  title: "Lantern",
  concepts: [],
  start: "s-1",
  flags: [{ name: "hale_suspicion", type: "int", initial: 0, min: 0, max: 6 }],
  roles: [{ id: "hale", name: "Hale", card: "Tired." }],
  locations: [{ id: "station", name: "Station", card: "Grey." }],
  screens: [room, { ...bare, id: "s-2", choices: [], ending: { kind: "neutral", name: "End" } }],
  mechanics: { live: { turnsMax: 2 } },
  createdAt: AT,
  updatedAt: AT,
};
const seam: LiveSeam = async () => ({ say: "Hm." });
const ids = room.choices.map((c) => c.id);

describe("live in the player", () => {
  it("no seam, nothing live: the web build shows the plain screen", () => {
    expect(liveFor(GAME, room, undefined)).toBeUndefined();
    expect(liveFor(GAME, room, seam)).toBe(room.live);
    expect(liveFor({}, room, seam)).toBeUndefined();
    expect(liveFor({ mechanics: {} }, room, seam)).toBeUndefined();
    expect(liveFor(GAME, bare, seam)).toBeUndefined();
  });

  it("an answer goes on the talk and counts a turn", () => {
    const t = heard(START, "Where were you?", { say: "Home.", pose: "tired" }, 2, ids);
    expect(t.history).toEqual([{ who: "player", text: "Where were you?" }, { who: "role", text: "Home." }]);
    expect(t.last).toEqual({ say: "Home.", pose: "tired" });
    expect(t.end).toBeUndefined();
    expect(turnsLeft(t, 2)).toBe(1);
  });

  it("an outcome naming one of the screen's choices ends the talk on it, and choosing it applies its sets", () => {
    const t = heard(START, "The docks?", { say: "Why ask that?", outcome: "suspicious" }, 2, ids);
    expect(t.end).toEqual({ kind: "outcome", choiceId: "suspicious" });
    const play = startPlay(GAME);
    if (play === undefined) throw new Error("no start");
    expect(offered(room, hereOf(play.walk)?.flags ?? {}).map((c) => c.id)).toContain("suspicious");
    const after = choose(GAME, play, "suspicious");
    expect(hereOf(after.walk)?.flags["hale_suspicion"]).toBe(2);
  });

  it("an outcome naming no choice of the screen is dropped and the talk goes on", () => {
    const t = heard(START, "Hi", { say: "Evening.", outcome: "arrest" }, 2, ids);
    expect(t.end).toBeUndefined();
    expect(t.last).toEqual({ say: "Evening." });
  });

  it("the last turn's answer ends the talk: the choices appear", () => {
    const one = heard(START, "a", { say: "1" }, 2, ids);
    const two = heard(one, "b", { say: "2" }, 2, ids);
    expect(two.end).toEqual({ kind: "out" });
    expect(turnsLeft(two, 2)).toBe(0);
  });

  it("no answer ends the talk at once", () => {
    expect(heard(START, "a", null, 2, ids).end).toEqual({ kind: "none" });
  });
});
