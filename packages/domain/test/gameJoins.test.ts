import { describe, expect, it } from "vitest";

import { NARRATOR, type Game, type Line } from "../src/game.ts";
import { joinsOf, liveNotes, quoteHeld, wayOf, type JoinNote } from "../src/gameJoins.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// THE JOINS (tiger S4): a screen differently worded choices lead into, whose lines never vary, is a join; the same label twice
// is not, nor a screen whose lines read a condition. A note holds while the target's and the way's words stand, and drops
// when either moves. Modelled on The Lantern Quarter before its story fix: s-21 and s-22 each lie into s-23.

const said = (id: string, text: string, extra: Partial<Line> = {}): Line => ({ id, roleId: NARRATOR, text, takes: [], ...extra });
const G: Game = {
  ...CLEAN,
  flags: [],
  start: "s-21",
  screens: [
    screen("s-21", [choice("lie", "s-23", { label: "Lie: you never saw him fall" }), choice("half", "s-24", { label: "Half-truth: he fell" }), choice("on", "s-22")], { title: "Under His Lamp", lines: [said("l1", "What did he give you?"), said("l2", "He gave me nothing, Inspector.")] }),
    screen("s-22", [choice("lie", "s-23", { label: "Lie: he said nothing to you" }), choice("half", "s-24", { label: "Half-truth: he said a name" })], { title: "The Green-Tiled Room", lines: [said("l1", "What did he hand you?")] }),
    screen("s-23", [choice("go", "s-25")], { title: "The Monocle Reads You", lines: [said("l1", "A machine that never saw him doesn't stop for eleven seconds."), said("l2", "Go home.")] }),
    screen("s-24", [choice("go", "s-25"), choice("again", "s-25")], { lines: [said("l1", "He fell, you ran. Fine.")] }),
    screen("s-25", [], { ending: { kind: "good", name: "Home" }, lines: [] }),
  ],
};

const note = (screenId: string, way: string, g: Game = G): JoinNote => {
  const at = wayOf(joinsOf(g), screenId, way);
  if (at === undefined) throw new Error(`no way ${way}`);
  return { screenId, way, verdict: "misses", quote: "never saw him", reason: "answers the first lie only", targetHash: at.join.hash, wayHash: at.way.hash, by: "agent", at: "2026-12-09T10:00:00.000Z" };
};

describe("joinsOf", () => {
  it("names each screen differently worded choices enter, with its first lines and every way in", () => {
    const j = joinsOf(G);
    expect(j.map((x) => x.screenId)).toEqual(["s-23", "s-24", "s-25"]);
    const s23 = j[0];
    expect(s23?.first.map((l) => l.text)).toEqual(["A machine that never saw him doesn't stop for eleven seconds.", "Go home."]);
    expect(s23?.ways.map((w) => [w.way, w.title, w.label, w.last?.text])).toEqual([
      ["s-21/lie", "Under His Lamp", "Lie: you never saw him fall", "He gave me nothing, Inspector."],
      ["s-22/lie", "The Green-Tiled Room", "Lie: he said nothing to you", "What did he hand you?"],
    ]);
  });
  it("the same label twice is no join, nor a screen whose lines read a condition", () => {
    // s-25 is entered by two "Go go" labels from different screens and one "Go again": a join; with one label it is not.
    const same: Game = { ...G, screens: G.screens.map((s) => (s.id === "s-24" ? { ...s, choices: [choice("go", "s-25")] } : s)) };
    expect(joinsOf(same).some((j) => j.screenId === "s-25")).toBe(false);
    const gated: Game = { ...G, screens: G.screens.map((s) => (s.id === "s-23" ? { ...s, lines: [...s.lines, said("l3", "Liar.", { when: { flag: "x", op: "eq", value: true } })] } : s)) };
    expect(joinsOf(gated).some((j) => j.screenId === "s-23")).toBe(false);
  });
  it("a checked choice's fail is a way in of its own, marked", () => {
    const g: Game = { ...G, screens: G.screens.map((s) => (s.id === "s-22" ? { ...s, choices: [choice("climb", "s-25", { label: "Climb", check: { target: 8, fail: { to: "s-23" } } }), ...s.choices] } : s)) };
    expect(joinsOf(g).find((j) => j.screenId === "s-23")?.ways.map((w) => [w.way, w.label])).toContainEqual(["s-22/climb:fail", "Climb (fail)"]);
  });
});

describe("notes", () => {
  it("hold while the words stand", () => {
    expect(liveNotes(G, [note("s-23", "s-22/lie")])).toEqual({ live: [note("s-23", "s-22/lie")], dropped: 0 });
  });
  it("drop when the target's words change, or the way's label, or the last line it comes from", () => {
    const n = note("s-23", "s-22/lie");
    const target: Game = { ...G, screens: G.screens.map((s) => (s.id === "s-23" ? { ...s, lines: [said("l1", "You stopped. Eleven seconds."), ...s.lines.slice(1)] } : s)) };
    expect(liveNotes(target, [n]).dropped).toBe(1);
    const label: Game = { ...G, screens: G.screens.map((s) => (s.id === "s-22" ? { ...s, choices: s.choices.map((c) => (c.id === "lie" ? { ...c, label: "Lie: he never spoke" } : c)) } : s)) };
    expect(liveNotes(label, [n]).dropped).toBe(1);
    const last: Game = { ...G, screens: G.screens.map((s) => (s.id === "s-22" ? { ...s, lines: [said("l1", "Speak.")] } : s)) };
    expect(liveNotes(last, [n]).dropped).toBe(1);
    // A change elsewhere leaves it standing.
    const elsewhere: Game = { ...G, screens: G.screens.map((s) => (s.id === "s-24" ? { ...s, lines: [said("l1", "Fine.")] } : s)) };
    expect(liveNotes(elsewhere, [n]).dropped).toBe(0);
  });
  it("drop when the way is gone: a split sends it to a screen of its own", () => {
    const split: Game = { ...G, screens: [...G.screens.map((s) => (s.id === "s-22" ? { ...s, choices: s.choices.map((c) => (c.id === "lie" ? { ...c, to: "s-26" } : c)) } : s)), screen("s-26", [choice("go", "s-25")])] };
    expect(liveNotes(split, [note("s-23", "s-22/lie"), note("s-23", "s-21/lie")])).toEqual({ live: [], dropped: 2 });
  });
  it("a quote must be the game's own words", () => {
    const at = wayOf(joinsOf(G), "s-23", "s-22/lie");
    if (at === undefined) throw new Error("no way");
    expect(quoteHeld(G, "s-23", at.way, "never  SAW him")).toBe(true);
    expect(quoteHeld(G, "s-23", at.way, "he said nothing")).toBe(true);
    expect(quoteHeld(G, "s-23", at.way, "a line nobody wrote")).toBe(false);
    expect(quoteHeld(G, "s-23", at.way, "  ")).toBe(false);
  });
});
