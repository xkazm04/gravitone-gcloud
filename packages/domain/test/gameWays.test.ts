import { describe, expect, it } from "vitest";

import type { Choice, Game, Screen } from "../src/game.ts";
import { applyWayEdit, waysInto, type Edited, type WayEdit } from "../src/gameWays.ts";
import { exprOf, freshRow, freshSet, pickedOf, pickProblem, rowProblem, setProblem } from "../src/gameWhenPick.ts";

// THE OWNER'S EDITS OF A WAY ON (tiger C4) and the finite condition picker they take their conditions from.

const AT = "2026-12-09T10:00:00.000Z";
const OPENED = { flag: "opened", op: "eq", value: true } as const;
const way = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: ["ada"], lines: [{ id: "l1", roleId: "ada", text: "Cold.", takes: [] }], choices, ...extra });

const G: Game = {
  slug: "ferry",
  title: "Ferry",
  concepts: [],
  start: "s-1",
  flags: [
    { name: "opened", type: "bool", initial: false },
    { name: "suspicion", type: "int", initial: 0, min: 0, max: 5 },
    { name: "mood", type: "enum", values: ["calm", "angry"], initial: "calm" },
  ],
  roles: [{ id: "ada", name: "Ada", card: "A pilot." }],
  locations: [{ id: "dock", name: "Dock", card: "Wet." }],
  screens: [screen("s-1", [way("a", "s-3"), way("b", "s-3", { when: { not: OPENED } })]), screen("s-2", [way("c", "s-3")]), screen("s-3", [])],
  retired: ["s-4"],
  createdAt: AT,
  updatedAt: AT,
};

const must = (e: WayEdit): Edited => {
  const r = applyWayEdit(G, e);
  if (!r.ok) throw new Error(r.error.message);
  return r.value;
};
const no = (e: WayEdit): string => {
  const r = applyWayEdit(G, e);
  return r.ok ? "applied" : `${r.error.code}: ${r.error.message}`;
};
const at = (g: Game, id: string): Screen | undefined => g.screens.find((s) => s.id === id);

describe("a way's fields", () => {
  it("sets each named field, marks exactly those, and clears with null", () => {
    const e = must({ act: "set", screenId: "s-1", wayId: "a", patch: { label: "Run", to: "s-2", when: OPENED, sets: [{ flag: "suspicion", op: "add", value: 1 }], once: true, closed: "hide", closedNote: "Not yet" } });
    expect(at(e.game, "s-1")?.choices[0]).toEqual({ id: "a", label: "Run", to: "s-2", when: OPENED, sets: [{ flag: "suspicion", op: "add", value: 1 }], once: true, closed: "hide", closedNote: "Not yet" });
    expect(e.mark).toEqual(["label", "to", "when", "sets", "once", "closed", "closedNote"].map((f) => `way/s-1/a/${f}`));
    const cleared = applyWayEdit(e.game, { act: "set", screenId: "s-1", wayId: "a", patch: { when: null, sets: [], once: false, closed: null, closedNote: "" } });
    expect(cleared.ok && at(cleared.value.game, "s-1")?.choices[0]).toEqual({ id: "a", label: "Run", to: "s-2" });
  });

  it("refuses an unknown screen, way or target, an empty edit, a condition off the picker and a deeper one already there", () => {
    expect(no({ act: "set", screenId: "s-9", wayId: "a", patch: { label: "x" } })).toMatch(/^not-found/);
    expect(no({ act: "set", screenId: "s-1", wayId: "z", patch: { label: "x" } })).toMatch(/^not-found/);
    expect(no({ act: "set", screenId: "s-1", wayId: "a", patch: { to: "s-9" } })).toMatch(/^not-found: ferry has no screen s-9/);
    expect(no({ act: "set", screenId: "s-1", wayId: "a", patch: {} })).toMatch(/^invalid/);
    expect(no({ act: "set", screenId: "s-1", wayId: "a", patch: { when: { flag: "suspicion", op: "gt", value: 9 } } })).toBe("refused: 9 is outside suspicion's bounds");
    expect(no({ act: "set", screenId: "s-1", wayId: "a", patch: { when: { flag: "ghost", op: "eq", value: true } } })).toMatch(/not a declared flag/);
    expect(no({ act: "set", screenId: "s-1", wayId: "a", patch: { sets: [{ flag: "mood", op: "set", value: "sad" }] } })).toMatch(/one of its values/);
    expect(no({ act: "set", screenId: "s-1", wayId: "b", patch: { when: OPENED } })).toMatch(/stays the agent's/);
    // A deeper condition's other fields are still the owner's.
    expect(no({ act: "set", screenId: "s-1", wayId: "b", patch: { label: "Hide" } })).toBe("applied");
  });
});

describe("ways added and dropped, a line's condition, a line added", () => {
  it("adds a way under the next free id, marking what it holds and lifting an old drop", () => {
    const e = must({ act: "add", screenId: "s-1", way: { label: "Keep it", to: "s-3", when: OPENED } });
    expect(e.made).toBe("way-1");
    expect(at(e.game, "s-1")?.choices.at(-1)).toEqual({ id: "way-1", label: "Keep it", to: "s-3", when: OPENED });
    expect(e.mark).toEqual(["way/s-1/way-1/label", "way/s-1/way-1/to", "way/s-1/way-1/when"]);
    expect(e.lift).toEqual(["way/s-1/way-1/dropped"]);
    expect(no({ act: "add", screenId: "s-1", way: { id: "a", label: "Again", to: "s-3" } })).toMatch(/^conflict/);
  });

  it("drops a way: it marks the drop and lifts the way's other marks; a way the clock takes is the agent's", () => {
    const e = must({ act: "drop", screenId: "s-1", wayId: "a" });
    expect(at(e.game, "s-1")?.choices.map((c) => c.id)).toEqual(["b"]);
    expect(e.mark).toEqual(["way/s-1/a/dropped"]);
    expect(e.lift).toHaveLength(7);
    const timed = { ...G, screens: G.screens.map((s) => (s.id === "s-1" ? { ...s, timer: { seconds: 5, choiceId: "a" } } : s)) };
    expect(applyWayEdit(timed, { act: "drop", screenId: "s-1", wayId: "a" }).ok).toBe(false);
  });

  it("conditions a line and adds one under the next free id, every field of the new line the owner's", () => {
    const w = must({ act: "lineWhen", screenId: "s-1", lineId: "l1", when: OPENED });
    expect(at(w.game, "s-1")?.lines[0]?.when).toEqual(OPENED);
    expect(w.mark).toEqual(["line/s-1/l1/when"]);
    const a = must({ act: "addLine", screenId: "s-1", line: { roleId: "ada", text: " Twice now. ", direction: "low", when: OPENED } });
    expect(a.made).toBe("l2");
    expect(at(a.game, "s-1")?.lines.at(-1)).toEqual({ id: "l2", roleId: "ada", text: "Twice now.", direction: "low", when: OPENED, takes: [] });
    expect(a.mark).toEqual(["line/s-1/l2/text", "line/s-1/l2/direction", "line/s-1/l2/when"]);
    expect(no({ act: "addLine", screenId: "s-1", line: { roleId: "bob", text: "Hi" } })).toMatch(/no role bob/);
  });
});

describe("a join split", () => {
  it("copies the target under the next free screen id past the retired ones and retargets that one way", () => {
    expect(waysInto(G, "s-3")).toBe(3);
    const e = must({ act: "split", screenId: "s-1", wayId: "b" });
    expect(e.made).toBe("s-5");
    expect(at(e.game, "s-5")).toEqual({ ...at(G, "s-3"), id: "s-5" });
    expect(at(e.game, "s-1")?.choices.map((c) => c.to)).toEqual(["s-3", "s-5"]);
    expect(e.game.screens.map((s) => s.id)).toEqual(["s-1", "s-2", "s-3", "s-5"]);
    expect(at(e.game, "s-2")?.choices[0]?.to).toBe("s-3");
    expect(e.mark).toEqual(["way/s-1/b/to"]);
  });

  it("refuses a way that is the only one into its screen", () => {
    const lone = { ...G, screens: [screen("s-1", [way("a", "s-2")]), screen("s-2", [])] };
    const r = applyWayEdit(lone, { act: "split", screenId: "s-1", wayId: "a" });
    expect(r.ok ? "applied" : r.error.message).toMatch(/only way into s-2/);
  });
});

describe("the condition picker", () => {
  it("reads a comparison, all or any of comparisons, and nothing deeper", () => {
    expect(pickedOf(undefined)).toEqual({ join: "all", rows: [] });
    expect(pickedOf(OPENED)).toEqual({ join: "all", rows: [OPENED] });
    expect(pickedOf({ any: [OPENED, OPENED] })).toEqual({ join: "any", rows: [OPENED, OPENED] });
    expect(pickedOf({ not: OPENED })).toBeNull();
    expect(pickedOf({ all: [OPENED, { any: [OPENED] }] })).toBeNull();
    expect(exprOf({ join: "any", rows: [] })).toBeUndefined();
    expect(exprOf({ join: "any", rows: [OPENED] })).toEqual(OPENED);
    expect(exprOf({ join: "any", rows: [OPENED, OPENED] })).toEqual({ any: [OPENED, OPENED] });
  });

  it("says each flag's own short list: yes or no, a number within bounds, one of the values", () => {
    expect(rowProblem(G.flags, { flag: "suspicion", op: "eq", value: 5 })).toBeUndefined();
    expect(rowProblem(G.flags, { flag: "suspicion", op: "lt", value: -1 })).toMatch(/bounds/);
    expect(rowProblem(G.flags, { flag: "suspicion", op: "ne", value: 1 })).toMatch(/above, below or equal/);
    expect(rowProblem(G.flags, { flag: "mood", op: "ne", value: "angry" })).toBeUndefined();
    expect(rowProblem(G.flags, { flag: "mood", op: "gt", value: "angry" })).toMatch(/is or is not/);
    expect(rowProblem(G.flags, { flag: "opened", op: "eq", value: 1 })).toMatch(/yes or no/);
    expect(pickProblem(G.flags, { not: OPENED })).toMatch(/agent's/);
    expect(setProblem(G.flags, { flag: "suspicion", op: "set", value: 6 })).toMatch(/bounds/);
    expect(setProblem(G.flags, { flag: "suspicion", op: "add", value: 6 })).toBeUndefined();
    expect(setProblem(G.flags, { flag: "opened", op: "add", value: 1 })).toMatch(/yes or no/);
  });

  it("starts a fresh row and write at what the game does not begin with", () => {
    const [opened, suspicion, mood] = G.flags as [Game["flags"][number], Game["flags"][number], Game["flags"][number]];
    expect(freshRow(opened)).toEqual(OPENED);
    expect(freshRow(suspicion)).toEqual({ flag: "suspicion", op: "gt", value: 0 });
    expect(freshRow(mood)).toEqual({ flag: "mood", op: "eq", value: "angry" });
    expect(freshSet(suspicion)).toEqual({ flag: "suspicion", op: "add", value: 1 });
    for (const f of G.flags) expect(rowProblem(G.flags, freshRow(f))).toBeUndefined();
  });
});
