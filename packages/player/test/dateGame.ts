import type { Choice, Flag, Game, Line, Screen } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { DEFAULT_HEART_VALUES, heartFlagName } from "@gt/domain/gameHeart";
import type { LiveScreen } from "@gt/domain/gameWorld";

// ONE SMALL DATE FOR THE DATE SCENE'S TESTS (spark dating-sim WP-D): Mara in a restoration studio, three heart values of six
// starting at two, three beats - first sight, first words (a live talk, or a walk away), the ask - and both endings. Her
// yes holds when interest is over three. A live scene (`l-1`) stands beside it as a run would hand it over.

export const AT = "2026-12-09T10:00:00.000Z";
export const SHA = (c: string): string => c.repeat(64);
const line = (id: string, text: string, extra: Partial<Line> = {}): Line => ({ id, roleId: "mara", text, takes: [], ...extra });
const choice = (id: string, label: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label, to, ...extra });
const screen = (id: string, title: string, extra: Partial<Screen>): Screen => ({ id, title, happens: title, locationId: "studio", roleIds: ["mara"], lines: [], choices: [], ...extra });
const heart = (value: string): Flag => ({ name: heartFlagName("mara", value), type: "int", initial: 2, min: 0, max: 6, about: "mara", heart: value });

export const DATE_GAME: Game = {
  slug: "mara",
  title: "After Closing",
  concepts: [],
  start: "s-1",
  flags: DEFAULT_HEART_VALUES.map((v) => heart(v.id)),
  roles: [{ id: "mara", name: "Mara", card: "A restorer, forty, sharp and tired.", heart: { wants: "Someone who asks the right question.", values: ["curiosity"], dislikes: ["price talk"], secrets: [] } }],
  locations: [{ id: "studio", name: "Restoration studio", card: "After closing.", plateSha: SHA("e") }],
  tracks: [],
  mechanics: { live: { turnsMax: 3 }, heart: { values: DEFAULT_HEART_VALUES }, world: { paintsPerRun: 6 } },
  world: { tone: "Warm, wry, lamplight.", limits: ["Nothing sexual."] },
  screens: [
    screen("s-1", "First sight", { landmark: { beat: 1, withinScenes: 2 }, lines: [line("a", "The insurance man knocks.", { pose: "sly" })], choices: [choice("in", "Step in", "s-2")] }),
    screen("s-2", "First words", {
      landmark: { beat: 2, withinScenes: 2 },
      live: { roleId: "mara", goal: "Does she let you stay?", turnsMax: 3, facts: [] },
      choices: [choice("stay", "Stay a while", "s-3"), choice("leave", "Walk away", "s-9")],
    }),
    screen("s-3", "The ask", {
      landmark: { beat: 3, withinScenes: 2 },
      live: { roleId: "mara", goal: "Ask her out.", turnsMax: 2, facts: [] },
      ask: { roleId: "mara", yes: { flag: heartFlagName("mara", "interest"), op: "gt", value: 3 } },
      choices: [choice("yes", "She says yes", "s-8"), choice("no", "She says no", "s-9")],
    }),
    screen("s-8", "Saturday", { lines: [line("y", "Bring coffee.")], ending: { kind: "good", name: "Saturday · eight · the side door" } }),
    screen("s-9", "Closing time", { lines: [line("n", "She isn't for sale.", { pose: "tired" })], ending: { kind: "bad", name: "She went back to the painting." } }),
  ],
  createdAt: AT,
  updatedAt: AT,
};

/** A live scene between first sight and first words, as a run hands it over. */
export const LIVE_1: LiveScreen = screen("l-1", "The second hand", { lines: [line("m", "Somebody painted it out.", { pose: "glad" })], choices: [choice("on", "Lean closer", "l-2"), choice("words", "Ask her name", "s-2")] });

export const dateReads = (): string => {
  const r = parseGame(DATE_GAME);
  return r.ok ? "ok" : r.error.message;
};
