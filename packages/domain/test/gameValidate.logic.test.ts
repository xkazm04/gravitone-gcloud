import { describe, expect, it } from "vitest";

import type { Game, Screen } from "../src/game.ts";
import { parseGame } from "../src/game.schema.ts";
import type { Track } from "../src/gameStaging.ts";
import { validateGame } from "../src/gameValidate.ts";
import { CLEAN, bend, choice, plus, screen } from "./fixtures/game.clean.ts";

// THE VALIDATOR OVER E1's STORY LOGIC (spark game-engine WP-A): conditions on lines and routes are reads, what a screen
// sets on arrival is a write that reaches the screen itself, a route is an edge. One fixture per kind: gameValidate.test.ts.

const found = (g: Game): readonly (string | undefined)[][] => validateGame(g).map((f) => [f.kind, f.screenId, f.at]);
const seen: Game = { ...CLEAN, flags: [...CLEAN.flags, { name: "seen", type: "bool", initial: false }] };
const isSeen = { flag: "seen", op: "eq", value: true } as const;
const see = [{ flag: "seen", op: "set", value: true }] as const;
const spoken = (s: Screen): Screen => ({ ...s, lines: s.lines.map((l, i) => (i === 0 ? { ...l, when: isSeen } : l)) });

describe("routes are edges", () => {
  it("a screen whose only way on is a route is no dead end, and what it leads to is reached and can finish", () => {
    const g = bend("s-3", (s) => ({ ...s, choices: [], next: [{ id: "r3", to: "s-8" }] }), plus(screen("s-8", [choice("c80", "s-5")])));
    expect(found(g)).toEqual([]);
  });
  it("names a route to a screen that is not there, and a loop of routes that never finishes", () => {
    const g = bend("s-3", (s) => ({ ...s, next: [{ id: "r3", to: "s-99" }, { id: "r3b", to: "s-8" }] }), plus(screen("s-8", [], { next: [{ id: "r8", to: "s-8" }] })));
    expect(found(g)).toEqual([["missing-target", "s-3", "r3"], ["leads-nowhere", "s-8", undefined]]);
  });
  it("an ending leads nowhere, so a screen behind one is an orphan", () => {
    const g = bend("s-5", (s) => ({ ...s, choices: [choice("c50", "s-8")] }), plus(screen("s-8", [choice("c80", "s-6")])));
    expect(found(g)).toEqual([["ending-has-choices", "s-5", undefined], ["orphan", "s-8", undefined]]);
  });
});

describe("reads and writes", () => {
  it("what a screen sets on arrival reaches its own lines, choices and routes", () => {
    const g = bend("s-3", (s) => ({ ...spoken(s), sets: see, choices: [choice("c5", "s-4", { when: isSeen })], next: [{ id: "r3", to: "s-5", when: isSeen }, { id: "r3b", to: "s-6" }] }), seen);
    expect(found(g)).toEqual([]);
  });
  it("a line's and a route's condition no write reaches are read before write", () => {
    const written = bend("s-4", (s) => ({ ...s, choices: s.choices.map((c) => ({ ...c, sets: see })) }), seen);
    expect(found(bend("s-2", spoken, written))).toEqual([["flag-read-before-write", "s-2", "seen"]]);
    expect(found(bend("s-2", (s) => ({ ...s, next: [{ id: "r2", to: "s-5", when: isSeen }] }), written))).toEqual([["flag-read-before-write", "s-2", "seen"]]);
  });
  it("a route's write reaches the screen it leads to, not the one it leaves", () => {
    const routed = bend("s-3", (s) => ({ ...s, choices: [], next: [{ id: "r3", to: "s-4", sets: see }] }), seen);
    expect(found(bend("s-4", spoken, routed))).toEqual([]);
    expect(found(bend("s-3", spoken, routed))).toEqual([["flag-read-before-write", "s-3", "seen"]]);
  });
  it("holds every place to the declaration and says which", () => {
    const g = bend("s-3", (s) => ({ ...s, sets: [{ flag: "trust", op: "add", value: 1 }], lines: s.lines.map((l) => ({ ...l, when: { flag: "ghost", op: "eq", value: 1 } as const })) }));
    expect(validateGame(g).map((f) => f.message)).toEqual(["s-3 reads `ghost`, which is not declared.", "s-3 reads `ghost`, which is not declared.", "s-3 applies `add` to the bool `trust` on arrival."]);
  });
  it("a saved walk that asks for a flag does not read it", () => {
    const g = bend("s-3", (s) => ({ ...s, sets: see, choices: [choice("c5", "s-4", { sets: see })] }), { ...seen, tests: [{ id: "t", name: "T", picks: [], expect: { flags: [isSeen] } }] });
    expect(found(g)).toEqual([["write-unread", undefined, "seen"]]);
  });
});

describe("the ways out", () => {
  it("two choices to one place under different conditions are no false choice; the same condition, spelled in another order, is", () => {
    const rich = { flag: "coins", op: "gt", value: 1 } as const;
    const two = (b: Screen["choices"][number]): Game => bend("s-4", (s) => ({ ...s, choices: [...s.choices, choice("c18", "s-7", { when: { not: rich } }), b] }));
    expect(found(two(choice("c19", "s-5")))).toEqual([]);
    expect(found(two(choice("c19", "s-7", { when: { not: { value: 1, op: "gt", flag: "coins" } } })))).toEqual([["false-choice", "s-4", "c19"]]);
  });
  it("only `once` choices may strand; one route without a condition may not", () => {
    const once = (s: Screen): Screen => ({ ...s, choices: [choice("c5", "s-4", { once: true })] });
    expect(found(bend("s-3", once))).toEqual([["may-strand", "s-3", undefined]]);
    expect(found(bend("s-3", (s) => ({ ...once(s), next: [{ id: "r3", to: "s-6" }] })))).toEqual([]);
  });
  it("names two lines of one id once, and lets a line and a choice share one", () => {
    const l = { id: "c5", roleId: "ada", text: "Yes.", takes: [] };
    expect(found(bend("s-3", (s) => ({ ...s, lines: [l] })))).toEqual([]);
    expect(found(bend("s-3", (s) => ({ ...s, lines: [l, l, l] })))).toEqual([["duplicate-id", "s-3", "c5"]]);
  });
  it("a timer takes an open choice of its own screen", () => {
    const timed = (choiceId: string): Game => bend("s-4", (s) => ({ ...s, choices: [...s.choices, choice("wait", "s-6")], timer: { seconds: 10, choiceId } }));
    expect(found(timed("wait"))).toEqual([]);
    expect(found(timed("c7"))).toEqual([["timer-choice-gated", "s-4", "c7"]]);
    expect(found(timed("c1"))).toEqual([["timer-choice-gated", "s-4", "c1"]]);
  });
});

describe("sound, poses and the new text", () => {
  const track = (id: string, kind: Track["kind"]): Track => ({ id, name: id, kind, blobSha: "b".repeat(64), seconds: 10 });
  const sound: Game = { ...CLEAN, tracks: [track("rain", "music"), track("door", "sfx")] };
  it("takes a track of the right kind, and `none` for a screen's silence", () => {
    const g = bend("s-3", (s) => ({ ...s, staging: { music: "none", sfx: "door" }, lines: s.lines.map((l) => ({ ...l, sfx: "door" })) }), { ...sound, locations: sound.locations.map((l) => ({ ...l, music: "rain" })) });
    expect(found(g)).toEqual([]);
  });
  it("names a missing track and one of the other kind, wherever it is played", () => {
    const g = bend("s-3", (s) => ({ ...s, staging: { music: "door", sfx: "rain" }, lines: s.lines.slice(0, 1).map((l) => ({ ...l, sfx: "bell" })) }), { ...sound, locations: sound.locations.map((l) => (l.id === "yard" ? { ...l, music: "door" } : l)) });
    expect(found(g)).toEqual([["unknown-track", undefined, "yard"], ["unknown-track", "s-3", "door"], ["unknown-track", "s-3", "rain"], ["unknown-track", "s-3", "l3a"]]);
  });
  it("asks for no pose of a role with no portraits", () => {
    expect(found(bend("s-3", (s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, pose: "sly" as const })) })))).toEqual([]);
  });
  it("holds a closed note, the routes and the names of tracks and walks to their budgets", () => {
    const long = "x".repeat(81);
    const g = bend("s-3", (s) => ({ ...s, choices: [choice("c5", "s-4", { closedNote: long })], next: Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, to: "s-6" })) }), {
      ...CLEAN,
      tracks: [{ ...track("rain", "music"), name: long }],
      tests: [{ id: "t", name: long, picks: [], expect: {} }],
    });
    expect(found(g)).toEqual([["over-budget", undefined, "rain"], ["over-budget", undefined, "t"], ["over-budget", "s-3", undefined], ["over-budget", "s-3", "c5"]]);
  });
});

describe("a removed screen's id", () => {
  it("is refused at the door, and left alone in a proposal kept before the removal", () => {
    const r = parseGame({ ...CLEAN, retired: ["s-3"] });
    expect(r.ok ? "" : r.error.message).toBe("game: screens: s-3 was removed from the game, and a removed screen's id is not used again");
    const option = [screen("s-8", [])];
    expect(parseGame({ ...CLEAN, retired: ["s-8"], proposals: [{ id: "bp", from: "s-1", options: [option, option, option], kept: [0] }] }).ok).toBe(true);
  });
});
