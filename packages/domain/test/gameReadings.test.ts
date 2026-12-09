import { describe, expect, it } from "vitest";

import type { Game, Screen } from "../src/game.ts";
import { playPicks } from "../src/gameExplore.ts";
import { hereOf } from "../src/gamePlay.ts";
import { readingFindings, readingKey } from "../src/gameReadings.ts";
import { searchGameReadings } from "../src/gameSearch.ts";
import { CLEAN, choice, screen } from "./fixtures/game.clean.ts";

// WHAT THE SEARCH READS OF A CHOICE (tiger C3): a planted re-do, a planted echo, and a choice that closes an ending each
// produce exactly their reading; the either/or, an add at its bound, a flag a line reads and a false-choice produce none.

const MAX = { maxStates: 10_000 };
const FLAGS: Game["flags"] = [
  { name: "opened", type: "bool", initial: false },
  { name: "suspicion", type: "int", initial: 0 },
  { name: "side", type: "bool", initial: false },
  { name: "n", type: "int", initial: 0, min: 0, max: 2 },
];
const game = (screens: readonly Screen[]): Game => ({ ...CLEAN, flags: FLAGS, screens });
const end = (id: string, kind: "good" | "bad" = "good"): Screen => screen(id, [], { ending: { kind, name: id } });
const opened = { flag: "opened", op: "eq", value: true } as const;

// The letter on the desk: steam it, and the desk comes back with the letter still open and steam still offered.
const LETTER = game([
  screen("s-1", [choice("steam", "s-2", { sets: [{ flag: "opened", op: "set", value: true }] }), choice("sealed", "s-3")]),
  screen("s-2", [], { next: [{ id: "back", to: "s-1" }] }),
  screen("s-3", [choice("read", "s-4", { when: opened }), choice("give", "s-5")]),
  end("s-4"),
  end("s-5", "bad"),
]);

describe("re-done", () => {
  it("a choice open where all it sets holds: the first such position, by a walk that plays there with the flag set", () => {
    const r = searchGameReadings(LETTER, MAX).readings;
    expect(r.redone).toEqual([{ screenId: "s-1", choiceId: "steam", witness: { screenId: "s-1", picks: ["steam"] }, positions: 1, open: 2 }]);
    const w = playPicks(LETTER, ["steam"], "end");
    expect(hereOf(w?.walk ?? [])).toMatchObject({ screen: "s-1", flags: { opened: true } });
  });
  it("an either/or is the player's answer, not a repeat; it is one when the other side writes nothing", () => {
    const yesNo = (no: Screen["choices"][number]): Game =>
      game([screen("s-1", [choice("yes", "s-2", { sets: [{ flag: "side", op: "set", value: true }] }), no, choice("go", "s-3", { when: { flag: "side", op: "eq", value: true } })]), screen("s-2", [], { next: [{ id: "back", to: "s-1" }] }), end("s-3")]);
    expect(searchGameReadings(yesNo(choice("no", "s-2", { sets: [{ flag: "side", op: "set", value: false }] })), MAX).readings.redone).toEqual([]);
    expect(searchGameReadings(yesNo(choice("no", "s-2")), MAX).readings.redone.map((x) => x.choiceId)).toEqual(["yes"]);
  });
  it("a screen with one choice open is no repeat the player chooses: the only way on", () => {
    const g = game([screen("s-1", [choice("steam", "s-2", { sets: [{ flag: "opened", op: "set", value: true }] })]), screen("s-2", [], { next: [{ id: "back", to: "s-1", when: { flag: "n", op: "eq", value: 0 } }, { id: "out", to: "s-3" }] }), end("s-3")]);
    expect(searchGameReadings(g, MAX).readings.redone).toEqual([]);
  });
  it("an add is never re-done, held at its bound or not", () => {
    const g = game([screen("s-1", [choice("more", "s-1", { sets: [{ flag: "n", op: "add", value: 1 }] }), choice("out", "s-2", { when: { flag: "n", op: "eq", value: 2 } })]), end("s-2")]);
    expect(searchGameReadings(g, MAX).readings.redone).toEqual([]);
  });
});

describe("echo", () => {
  const chapel = (extra: { readonly s2?: Partial<Screen>; readonly plan?: Partial<Screen["choices"][number]> } = {}): Game =>
    game([
      screen("s-1", [choice("chapel", "s-2"), choice("plan", "s-2", { sets: [{ flag: "suspicion", op: "add", value: 1 }], ...extra.plan })]),
      screen("s-2", [choice("on", "s-3")], extra.s2),
      end("s-3"),
    ]);
  it("two choices leaving the same remembered position wherever both are open", () => {
    expect(searchGameReadings(chapel(), MAX).readings.echoes).toEqual([{ screenId: "s-1", choiceId: "chapel", sibling: "plan", witness: { screenId: "s-1", picks: [] }, positions: 1 }]);
  });
  it("no echo when a later condition reads what one of them writes, a line's included", () => {
    expect(searchGameReadings(chapel({ s2: { choices: [choice("on", "s-3", { when: { flag: "suspicion", op: "eq", value: 0 } }), choice("caught", "s-3")] } }), MAX).readings.echoes.filter((e) => e.screenId === "s-1")).toEqual([]);
    expect(searchGameReadings(chapel({ s2: { lines: [{ id: "l2", roleId: "ada", text: "He watches you.", takes: [], when: { flag: "suspicion", op: "gt", value: 0 } }] } }), MAX).readings.echoes).toEqual([]);
  });
  it("two choices that are one (the validator's false-choice) are not an echo too", () => {
    expect(searchGameReadings(chapel({ plan: { sets: [] } }), MAX).readings.echoes).toEqual([]);
  });
});

describe("decides", () => {
  it("a choice that closes an ending decides, and so does the one beside it; two ways to one ending decide nothing", () => {
    // Sealed closes the letter's ending; on s-3 read and give are open together only with the letter open.
    expect(searchGameReadings(LETTER, MAX).readings).toMatchObject({ decides: ["s-1/steam", "s-1/sealed", "s-3/read", "s-3/give"], weighed: 4 });
    expect(searchGameReadings(game([screen("s-1", [choice("a", "s-2"), choice("b", "s-2")]), end("s-2")]), MAX).readings).toMatchObject({ decides: [], weighed: 2 });
  });
  it("an unfinished search leaves decides out: unknown, not none", () => {
    const r = searchGameReadings(LETTER, { maxStates: 2 });
    expect(r.complete).toBe(false);
    expect(r.readings.decides).toBeUndefined();
    expect(r.readings.weighed).toBeUndefined();
  });
});

describe("as warnings", () => {
  it("re-done and echo become warnings in the work's words; one settled as written is left out", () => {
    const g = game([...LETTER.screens.slice(0, 1), screen("s-2", [choice("x", "s-6"), choice("y", "s-6", { sets: [{ flag: "suspicion", op: "add", value: 1 }] })], { next: [{ id: "back", to: "s-1" }] }), screen("s-6", [], { next: [{ id: "r6", to: "s-1" }] }), ...LETTER.screens.slice(2)]);
    const r = searchGameReadings(g, MAX).readings;
    const sets = (s: string, c: string) => g.screens.find((x) => x.id === s)?.choices.find((x) => x.id === c)?.sets ?? [];
    expect(readingFindings(r, new Set(), sets).map((f) => [f.kind, f.screenId, f.at, f.message])).toEqual([
      ["re-done", "s-1", "steam", "Choice `steam` on s-1 is open where opened = true already holds, at 1 of 2 positions."],
      ["echo", "s-2", "x|y", "Choices `x` and `y` on s-2 leave the same remembered state wherever both are open."],
    ]);
    const [steam] = r.redone;
    expect(steam === undefined ? "" : readingKey(steam)).toBe("re-done:s-1/steam");
    expect(readingFindings(r, new Set(["re-done:s-1/steam", "echo:s-2/x|y"])).length).toBe(0);
  });
});
