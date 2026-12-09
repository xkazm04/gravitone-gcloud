import type { Choice, Game, Line, Screen } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";

// ONE SMALL STORY FOR THE PLAYER'S TESTS: a pier, a gate with a timed choice, a hall whose words depend on what was done, and
// two endings. Every field the player draws is in it once.

export const AT = "2026-12-08T10:00:00.000Z";
export const SHA = (c: string): string => c.repeat(64);
const line = (id: string, text: string, extra: Partial<Line> = {}): Line => ({ id, roleId: "narrator", text, takes: [], ...extra });
const choice = (id: string, label: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label, to, ...extra });
const screen = (id: string, title: string, c: string, extra: Partial<Screen>): Screen => ({
  id,
  title,
  happens: title,
  locationId: "pier",
  roleIds: [],
  lines: [],
  choices: [],
  image: { variants: [{ id: "v1", blobSha: SHA(c), prompt: "p", refs: [], at: AT }], picked: "v1" },
  ...extra,
});

export const GAME: Game = {
  slug: "ferry",
  title: "Ferry",
  concepts: [],
  start: "s-101",
  flags: [{ name: "brave", type: "bool", initial: false }],
  roles: [{ id: "mara", name: "Mara", card: "A pilot." }],
  locations: [{ id: "pier", name: "The Pier", card: "Wet planks." }],
  tracks: [],
  screens: [
    screen("s-101", "The Pier", "a", { roleIds: ["mara"], lines: [line("l1", "The boat is late."), line("l2", "It always is.", { roleId: "mara" })], choices: [choice("wait", "Wait", "s-102"), choice("run", "Run for it", "s-102", { sets: [{ flag: "brave", op: "set", value: true }] })] }),
    screen("s-102", "The Gate", "b", { lines: [line("l1", "The gate is closing.")], choices: [choice("slip", "Slip through", "s-103"), choice("stay", "Stay", "s-902")], timer: { seconds: 5, choiceId: "stay" } }),
    screen("s-103", "The Hall", "c", { lines: [line("bold", "You were quick.", { when: { flag: "brave", op: "eq", value: true } }), line("shy", "You were nearly too late.", { when: { flag: "brave", op: "eq", value: false } })], choices: [choice("out", "Out to the water", "s-901")] }),
    screen("s-901", "Open Water", "d", { lines: [line("l1", "The far shore.")], ending: { kind: "good", name: "Across" } }),
    screen("s-902", "The Shut Gate", "e", { lines: [line("l1", "Another night here.")], ending: { kind: "bad", name: "Left Behind" } }),
  ],
  createdAt: AT,
  updatedAt: AT,
};

/** The fixture is a game the door takes, or the tests prove nothing about a real one. */
export const fixtureReads = (): string => {
  const r = parseGame(GAME);
  return r.ok ? "ok" : r.error.message;
};
