import { describe, expect, it } from "vitest";

import type { Choice, Game, Screen } from "../src/game.ts";
import { gameDiff, revisionWords } from "../src/gameDiff.ts";
import { capRows, foldPair, revertIn } from "../src/gameRevert.ts";
import { changesOf, sidesOf, undoRow, type Revision } from "../src/gameRevision.ts";

// A GAME'S REVISIONS (tiger games-making C2): a row is the before-image of what one write changed; undone it gives back the
// game as it was; reverted onto a later game it refuses only the screens a later row touched; folded by the cap it still
// gives back the oldest state. The story fix of The Lantern Quarter in miniature: s-22's lie retargeted to a new s-460,
// s-49's steam choice and its line held behind `letter_opened`.

const AT = "2026-12-09T10:00:00.000Z";
const go = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });
const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({ id, title: id, happens: `On ${id}.`, locationId: "dock", roleIds: [], lines: [{ id: "l1", roleId: "odile", text: "Cold.", takes: [] }], choices, ...extra });
const opened = { flag: "letter_opened", op: "eq", value: false } as const;

const before: Game = {
  slug: "lq",
  title: "LQ",
  concepts: [],
  flags: [{ name: "letter_opened", type: "bool", initial: false }],
  roles: [{ id: "odile", name: "Odile", card: "a nurse" }],
  locations: [{ id: "dock", name: "Dock", card: "a dock" }],
  start: "s-22",
  screens: [screen("s-22", [go("lie", "s-23"), go("truth", "s-49")]), screen("s-23", []), screen("s-49", [go("steam", "s-23", { sets: [{ flag: "letter_opened", op: "set", value: true }] })]), screen("s-90", [])],
  createdAt: AT,
  updatedAt: AT,
};
const fixed: Game = {
  ...before,
  screens: [
    screen("s-22", [go("lie", "s-460"), go("truth", "s-49")]),
    screen("s-23", []),
    screen("s-49", [go("steam", "s-23", { when: opened, sets: [{ flag: "letter_opened", op: "set", value: true }] })], { lines: [{ id: "l1", roleId: "odile", text: "Cold.", takes: [], when: opened }] }),
    screen("s-90", []),
    screen("s-460", [go("out", "s-23")]),
  ],
};
const row = (n: number, was: Game, next: Game, extra: Partial<Revision> = {}): Revision => ({ n, at: next.updatedAt, from: was.updatedAt, ...changesOf(was, next), findings: { before: 0, after: 0 }, ...extra });
const stamp = (g: Game, at: string): Game => ({ ...g, updatedAt: at });

describe("a row", () => {
  it("keeps only what moved, and says it in a few words", () => {
    const r = row(2, before, fixed);
    expect(r.screens.map((w) => w.id)).toEqual(["s-22", "s-49", "s-460"]);
    expect(revisionWords(r)).toBe("+s-460, s-22 choices, s-49 lines/choices");
    expect(JSON.stringify(r).length).toBeLessThan(JSON.stringify(fixed).length);
  });
  it("counts screens past four, and names the keys", () => {
    const five: Game = { ...before, screens: [...before.screens, screen("s-91", [])] };
    const many = { ...five, mechanics: { counters: { notices: true } }, flags: [...five.flags, { name: "nerve", type: "int", initial: 0 }], screens: five.screens.map((s) => ({ ...s, happens: "Later." })) } as Game;
    expect(revisionWords(row(2, five, many))).toBe("5 screens + flags + mechanics");
    expect(revisionWords(row(2, before, five))).toBe("+s-91");
  });
  it("undone, gives back the game as it was", () => {
    expect(undoRow(fixed, row(2, before, fixed))).toEqual(before);
  });
  it("gives back a removed screen at its place and a list item by item", () => {
    const cut: Game = { ...before, screens: before.screens.filter((s) => s.id !== "s-23"), flags: [] };
    const r = row(2, before, cut);
    expect(r.keys).toEqual([{ k: "flags", items: [{ id: "letter_opened", was: before.flags[0] }], order: ["letter_opened"], by: "name" }]);
    expect(undoRow(cut, r)).toEqual(before);
  });
  it("is nothing for a write that changed nothing a row keeps", () => {
    expect(changesOf(before, stamp(before, "2026-12-09T11:00:00.000Z"))).toEqual({ screens: [], keys: [] });
  });
});

describe("gameDiff", () => {
  it("says the story fix in story words", () => {
    const d = gameDiff(before, fixed);
    expect(d.keys).toEqual([]);
    const by = Object.fromEntries(d.screens.map((s) => [s.id, s]));
    expect(by["s-22"]?.marks).toEqual([{ kind: "retarget", text: "“Go lie” now leads to s-460, was s-23" }]);
    expect(by["s-49"]?.marks).toEqual([
      { kind: "condition", text: "line l1 only if the letter is not opened, was always" },
      { kind: "condition", text: "“Go steam” only if the letter is not opened, was always" },
    ]);
    expect(by["s-460"]).toMatchObject({ change: "added", marks: [{ kind: "added", text: "1 lines; “Go out” → s-23" }] });
  });
  it("says writes, added and removed choices and a removed screen", () => {
    const next: Game = { ...before, screens: [screen("s-22", [go("lie", "s-23", { sets: [{ flag: "letter_opened", op: "set", value: true }] }), go("new", "s-90")]), screen("s-23", []), screen("s-49", [])] };
    const d = gameDiff(before, next);
    expect(d.screens.map((s) => [s.id, s.change, s.marks.map((k) => k.kind)])).toEqual([
      ["s-22", "changed", ["writes", "choice", "choice"]],
      ["s-49", "changed", ["choice"]],
      ["s-90", "removed", ["removed"]],
    ]);
    expect(d.screens[0]?.marks[0]?.text).toBe("“Go lie” sets the letter is opened, was nothing");
  });
});

describe("a revert", () => {
  const t1 = "2026-12-09T11:00:00.000Z";
  const t2 = "2026-12-09T12:00:00.000Z";
  it("puts the row back and leaves a later row's screens alone", () => {
    const f = stamp(fixed, t1);
    const later: Game = stamp({ ...f, screens: f.screens.map((s) => (s.id === "s-460" ? { ...s, happens: "Eleven seconds." } : s.id === "s-22" ? { ...s, title: "Green room" } : s)) }, t2);
    const rows = [row(1, before, f), row(2, f, later)];
    const r = revertIn(later, rows, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.refused).toEqual(["s-460 (#2)"]);
    const g = r.value.game;
    expect(g.screens.find((s) => s.id === "s-22")).toEqual({ ...before.screens[0], title: "Green room" });
    expect(g.screens.find((s) => s.id === "s-49")).toEqual(before.screens[2]);
    expect(g.screens.some((s) => s.id === "s-460")).toBe(true);
  });
  it("refuses whole when a later row touched everything, and on the game's first row", () => {
    const f = stamp(fixed, t1);
    const g = stamp({ ...f, screens: f.screens.map((s) => ({ ...s, choices: [] })) }, t2);
    const rows = [row(1, before, f), row(2, f, g)];
    const r = revertIn(g, rows, 1);
    expect(r.ok ? "" : r.error.code).toBe("conflict");
    const first = revertIn(before, [{ n: 1, at: AT, from: AT, screens: [], keys: [], findings: { before: 0, after: 0 }, created: true }], 1);
    expect(first.ok ? "" : first.error.code).toBe("refused");
  });
  it("brings a retired screen back under a fresh id, and every restored reference follows", () => {
    const f = stamp(fixed, t1);
    const reverted = stamp({ ...(undoRow(f, row(1, before, f)) as Game), retired: ["s-460"] }, t2);
    const rows = [row(1, before, f), row(2, f, reverted)];
    const r = revertIn(reverted, rows, 2);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.renamed).toEqual({ "s-460": "s-461" });
    expect(r.value.game.screens.find((s) => s.id === "s-22")?.choices[0]?.to).toBe("s-461");
    expect(r.value.game.screens.find((s) => s.id === "s-461")?.choices).toEqual(fixed.screens[4]?.choices);
  });
});

describe("the cap", () => {
  it("folds the oldest rows into one snapshot that still gives back the oldest game", () => {
    const games = [before, ...Array.from({ length: 6 }, (_, i) => stamp({ ...before, screens: before.screens.map((s, j) => (j === i % 4 ? { ...s, title: `t${i}` } : s)) }, `2026-12-09T1${i}:00:00.000Z`))];
    games.push(stamp(fixed, "2026-12-09T17:00:00.000Z"));
    const rows = games.slice(1).map((g, i) => row(i + 1, games[i] as Game, g));
    const capped = capRows(rows, 5, 3);
    expect(capped.map((r) => r.n)).toEqual([1, 6, 7]);
    expect(capped[0]?.folded).toBe(5);
    const now = games.at(-1) as Game;
    const at = (g: Game | undefined): Game | undefined => (g === undefined ? undefined : stamp(g, AT));
    expect(at(sidesOf(capped, now, 1)?.before)).toEqual(before);
    expect(at(sidesOf(rows, now, 1)?.before)).toEqual(before);
    expect(at(undoRow(games[2] as Game, foldPair(rows[0] as Revision, rows[1] as Revision)))).toEqual(before);
  });
});
