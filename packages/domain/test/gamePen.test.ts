import { describe, expect, it } from "vitest";

import type { Choice, Game, Line, Screen } from "../src/game.ts";
import { holdOwned, isOwnedKey } from "../src/gameOwned.ts";
import { penKey, penOf, wayKeys } from "../src/gamePen.ts";

// THE OWNER'S PEN ON WORDS AND WAYS (tiger C4): a line's words, direction and condition, and a way's fields, held through any
// write the way staging is; a line or way the write left out put back, and a way the owner dropped kept out.

const AT = "2026-12-09T10:00:00.000Z";
const LETTER = { flag: "letter_opened", op: "eq", value: false } as const;
const line = (id: string, text: string, extra: Partial<Line> = {}): Line => ({ id, roleId: "odile", text, takes: [], ...extra });
const way = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, lines: readonly Line[], choices: readonly Choice[]): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "kitchen", roleIds: ["odile"], lines, choices });

function game(screens: readonly Screen[]): Game {
  return {
    slug: "letter",
    title: "Letter",
    concepts: [],
    flags: [{ name: "letter_opened", type: "bool", initial: false }],
    roles: [{ id: "odile", name: "Odile", card: "A cook." }],
    locations: [{ id: "kitchen", name: "Kitchen", card: "Warm." }],
    screens,
    createdAt: AT,
    updatedAt: AT,
  };
}

const s49 = (lines: readonly Line[], choices: readonly Choice[]): Game => game([screen("s-49", lines, choices), screen("s-50", [], []), screen("s-52", [], [])]);
const held = s49([line("l1", "Kettle's on."), line("l3", "Steam lifts wax.", { when: LETTER }), line("l4", "Somebody lifted it once.", { direction: "not looking up" })], [way("steam", "s-50", { when: LETTER }), way("keep", "s-52")]);
// The agent's rewrite from a read made before the owner's fix: new words on l1, no condition on l3 or steam, no l4, no keep.
const stale = s49([line("l1", "The kettle is on, love."), line("l3", "Steam lifts wax.")], [way("steam", "s-50", { label: "Steam it open" })]);
const marks = ["line/s-49/l3/when", "line/s-49/l4/text", "line/s-49/l4/direction", "way/s-49/steam/when", "way/s-49/keep/label", "way/s-49/keep/to"];

describe("pen keys", () => {
  it("read back one way and never as a staging field", () => {
    for (const k of [...marks, "way/s-1/a/dropped", "way/s-1/a/closedNote", "line/s-1/l-2/text"]) expect(penKey(penOf(k) ?? { on: "line", screenId: "x", id: "x", field: "text" })).toBe(k);
    for (const k of ["line/s-1/l-2/pose", "way/s-1/a/check", "way/s-1/a", "way//a/to", "line/s-1/l/text/x", "screen/s-1/text"]) expect(penOf(k), k).toBeUndefined();
    expect(isOwnedKey("line/s-1/l-2/pose")).toBe(true);
    expect(isOwnedKey("line/s-1/l-2/when")).toBe(true);
    expect(isOwnedKey("way/s-1/a/check")).toBe(false);
    expect(wayKeys("s-1", "a")).toHaveLength(8);
  });
});

describe("holdOwned with the owner's pen", () => {
  it("keeps the owner's condition, words and added way through a rewrite from an older read, and says which", () => {
    const h = holdOwned(held, stale, marks);
    const s = h.game.screens.find((x) => x.id === "s-49");
    // The agent's own new words stand where the owner wrote nothing.
    expect(s?.lines.map((l) => [l.id, l.text, l.when, l.direction])).toEqual([
      ["l1", "The kettle is on, love.", undefined, undefined],
      ["l3", "Steam lifts wax.", LETTER, undefined],
      ["l4", "Somebody lifted it once.", undefined, "not looking up"],
    ]);
    expect(s?.choices).toEqual([way("steam", "s-50", { label: "Steam it open", when: LETTER }), way("keep", "s-52")]);
    expect([...h.back].sort()).toEqual([...marks].sort());
    expect([...h.marks].sort()).toEqual([...marks].sort());
  });

  it("moves nothing and reports nothing when the write already holds the owner's values", () => {
    const h = holdOwned(held, held, marks);
    expect(h.game).toEqual(held);
    expect(h.back).toEqual([]);
  });

  it("holds a cleared field: a condition the owner took off stays off", () => {
    const owner = s49([line("l3", "Steam lifts wax.")], []);
    const agent = s49([line("l3", "Steam lifts wax.", { when: LETTER })], []);
    const h = holdOwned(owner, agent, ["line/s-49/l3/when"]);
    expect(h.game.screens[0]?.lines[0]).toEqual(line("l3", "Steam lifts wax."));
    expect(h.back).toEqual(["line/s-49/l3/when"]);
  });

  it("keeps out a way the owner dropped, until the mark is handed back", () => {
    const owner = s49([], [way("keep", "s-52")]);
    const agent = s49([], [way("steam", "s-50"), way("keep", "s-52")]);
    const h = holdOwned(owner, agent, ["way/s-49/steam/dropped"]);
    expect(h.game.screens[0]?.choices.map((c) => c.id)).toEqual(["keep"]);
    expect(h.back).toEqual(["way/s-49/steam/dropped"]);
    expect(holdOwned(owner, agent, []).game.screens[0]?.choices.map((c) => c.id)).toEqual(["steam", "keep"]);
  });

  it("lets a mark go with its screen, and a dropped mark go once the way is back by the owner's own act", () => {
    const gone = game([screen("s-50", [], []), screen("s-52", [], [])]);
    expect(holdOwned(held, gone, marks)).toEqual({ game: gone, marks: [], back: [] });
    const readded = s49([], [way("steam", "s-50")]);
    expect(holdOwned(readded, readded, ["way/s-49/steam/dropped"]).marks).toEqual([]);
  });

  it("puts a line back where it stood: after the nearest line before it that is still there", () => {
    const owner = s49([line("l1", "a"), line("l2", "b"), line("l3", "c")], []);
    const agent = s49([line("l1", "a"), line("l3", "c"), line("l9", "new")], []);
    expect(holdOwned(owner, agent, ["line/s-49/l2/text"]).game.screens[0]?.lines.map((l) => l.id)).toEqual(["l1", "l2", "l3", "l9"]);
    const first = s49([line("l3", "c")], []);
    expect(holdOwned(owner, first, ["line/s-49/l1/text"]).game.screens[0]?.lines.map((l) => l.id)).toEqual(["l1", "l3"]);
  });

  it("reads a condition by its data, not its key order", () => {
    const agent = s49([line("l3", "Steam lifts wax.", { when: { value: false, op: "eq", flag: "letter_opened" } as never })], []);
    const owner = s49([line("l3", "Steam lifts wax.", { when: LETTER })], []);
    expect(holdOwned(owner, agent, ["line/s-49/l3/when"]).back).toEqual([]);
  });
});
