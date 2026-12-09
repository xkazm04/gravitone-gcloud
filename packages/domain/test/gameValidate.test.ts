import { describe, expect, it } from "vitest";

import { FINDING_KINDS, validateGame, type FindingKind } from "../src/gameValidate.ts";
import { parseGame } from "../src/game.schema.ts";
import type { Game } from "../src/game.ts";
import { CLEAN, bend, choice, generated, plus, screen } from "./fixtures/game.clean.ts";

// THE GAME VALIDATOR (spark games WP1, registry branching-narrative-graph-validation): one bent fixture per
// FindingKind, each yielding exactly its kind, and a clean DAG with a merge that yields nothing.

const kinds = (g: Game): FindingKind[] => [...new Set(validateGame(g).map((f) => f.kind))];

// The mechanics' kinds are named by the contract (WP-0) before their rules exist (WP-1): each leaves this list with its
// bent fixture below.
const PENDING = ["bad-bounds", "about-unknown-role", "about-needs-bounds", "check-bad-stat", "check-fail-dangling", "live-unknown-role", "live-no-choices", "mechanic-off"] as const;
type Ruled = Exclude<FindingKind, (typeof PENDING)[number]>;
const RULED = FINDING_KINDS.filter((k): k is Ruled => !(PENDING as readonly string[]).includes(k));

const DEFECTS: Readonly<Record<Ruled, Game>> = {
  orphan: plus(screen("s-8", [choice("c80", "s-5")])),
  "ending-unreachable": plus(screen("s-9", [], { ending: { kind: "good", name: "Never" } })),
  "leads-nowhere": bend("s-4", (s) => ({ ...s, choices: [...s.choices, choice("c10", "s-10")] }), plus(screen("s-10", [choice("c100", "s-10")]))),
  "dead-end": bend("s-4", (s) => ({ ...s, choices: [...s.choices, choice("c11", "s-11")] }), plus(screen("s-11", []))),
  "missing-target": bend("s-3", (s) => ({ ...s, choices: [...s.choices, choice("c12", "s-99")] })),
  "flag-undeclared": bend("s-2", (s) => ({
    ...s,
    choices: [choice("c3", "s-4", { sets: [{ flag: "coins", op: "add", value: 2 }, { flag: "luck", op: "set", value: true }] }), choice("c4", "s-5", { when: { flag: "luck", op: "eq", value: true } })],
  })),
  "flag-read-before-write": bend(
    "s-4",
    (s) => ({ ...s, choices: s.choices.map((c) => (c.id === "c7" ? { ...c, sets: [{ flag: "seen", op: "set", value: true }] } : c)) }),
    bend("s-2", (s) => ({ ...s, choices: s.choices.map((c) => (c.id === "c4" ? { ...c, when: { flag: "seen", op: "eq", value: true } } : c)) }), {
      ...CLEAN,
      flags: [...CLEAN.flags, { name: "seen", type: "bool", initial: false }],
    }),
  ),
  "flag-out-of-domain": bend("s-1", (s) => ({ ...s, choices: s.choices.map((c) => (c.id === "c1" ? { ...c, sets: [{ flag: "trust", op: "set", value: "yes" }] } : c)) })),
  "flag-singleton": bend("s-2", (s) => ({ ...s, choices: s.choices.map((c) => (c.id === "c4" ? { ...c, sets: [{ flag: "mood", op: "set", value: 3 }] } : c)) }), {
    ...CLEAN,
    flags: [...CLEAN.flags, { name: "mood", type: "int", initial: 0 }],
  }),
  "false-choice": bend("s-2", (s) => ({ ...s, choices: [...s.choices, choice("c13", "s-4", { sets: [{ flag: "coins", op: "add", value: 2 }] })] })),
  "over-budget": bend("s-1", (s) => ({ ...s, happens: "x".repeat(601) })),
  "unknown-role": bend("s-3", (s) => ({ ...s, lines: [{ id: "l3x", roleId: "bob", text: "Who am I?", takes: [] }] })),
  "unknown-location": bend("s-2", (s) => ({ ...s, locationId: "cellar" })),
  "may-strand": bend("s-4", ({ next: _n, ...s }) => s),
  "ending-has-choices": bend("s-5", (s) => ({ ...s, choices: [choice("c50", "s-6")] })),
  "write-unread": bend("s-3", (s) => ({ ...s, sets: [{ flag: "mood", op: "set", value: 1 }], choices: [choice("c5", "s-4", { sets: [{ flag: "mood", op: "add", value: 1 }] })] }), {
    ...CLEAN,
    flags: [...CLEAN.flags, { name: "mood", type: "int", initial: 0 }],
  }),
  "duplicate-id": bend("s-3", (s) => ({ ...s, next: [{ id: "c5", to: "s-4" }] })),
  "timer-choice-gated": bend("s-3", (s) => ({ ...s, choices: [choice("c5", "s-4"), choice("c17", "s-6", { once: true })], timer: { seconds: 10, choiceId: "c17" } })),
  "unknown-track": bend("s-3", (s) => ({ ...s, staging: { music: "fog" } })),
  "unknown-pose": bend("s-3", (s) => ({ ...s, lines: [{ id: "l3a", roleId: "ada", text: "No.", takes: [], pose: "angry" }] }), {
    ...CLEAN,
    roles: [{ id: "ada", name: "Ada", card: "A tall woman in a grey coat.", portraits: [{ pose: "neutral", blobSha: "a".repeat(64), at: CLEAN.createdAt }] }],
  }),
  "look-dangling-pick": { ...CLEAN, look: { art: [{ id: "art-a", name: "Ink", origin: "agent", look: "Pen and ink." }], pickedArt: "art-b" } },
};

describe("validateGame on the clean game", () => {
  it("finds nothing in a DAG with a merge, two flags and three endings", () => {
    expect(validateGame(CLEAN)).toEqual([]);
  });
  it("the clean fixture passes the door, so the tests bend a real game", () => {
    expect(parseGame(CLEAN).ok).toBe(true);
  });
});

describe("one defect per finding kind", () => {
  it("covers every FindingKind", () => {
    expect(Object.keys(DEFECTS).sort()).toEqual([...RULED].sort());
  });
  it.each(RULED.map((k) => [k]))("%s: the bent game yields exactly that kind", (k) => {
    expect(kinds(DEFECTS[k])).toEqual([k]);
  });
});

describe("the findings say where and what", () => {
  it("names the screen and the flag of a read no path writes", () => {
    const [f] = validateGame(DEFECTS["flag-read-before-write"]);
    expect(f).toEqual({ kind: "flag-read-before-write", screenId: "s-2", at: "seen", message: "s-2 reads `seen`, which no path to it writes." });
  });
  it("names the choice and its missing target", () => {
    expect(validateGame(DEFECTS["missing-target"])).toEqual([
      { kind: "missing-target", screenId: "s-3", at: "c12", message: "Choice `c12` on s-3 goes to s-99, which does not exist." },
    ]);
  });
  it("puts leads-nowhere on the reachable loop, not on the screen that also reaches endings", () => {
    expect(validateGame(DEFECTS["leads-nowhere"]).map((f) => f.screenId)).toEqual(["s-10"]);
  });
  it("puts a dead end on the terminal only", () => {
    expect(validateGame(DEFECTS["dead-end"]).map((f) => [f.kind, f.screenId])).toEqual([["dead-end", "s-11"]]);
  });
  it("a write reached on ANY path to the read is enough (the merge: s-3 never writes coins, s-2 does)", () => {
    expect(kinds(CLEAN)).not.toContain("flag-read-before-write");
  });
  it("a write only on a loop back to the reader still reaches it", () => {
    const g = bend("s-3", (s) => ({ ...s, choices: [choice("c5", "s-4"), choice("c14", "s-3", { when: { flag: "seen", op: "eq", value: true }, sets: [{ flag: "seen", op: "set", value: true }] })] }), {
      ...CLEAN,
      flags: [...CLEAN.flags, { name: "seen", type: "bool", initial: false }],
    });
    expect(kinds(g)).toEqual([]);
  });
  it("an int read with gt is fine, an enum value outside its set is not, nor `add` on a bool", () => {
    const g: Game = bend("s-3", (s) => ({ ...s, choices: [choice("c5", "s-4", { sets: [{ flag: "mood", op: "set", value: "furious" }, { flag: "trust", op: "add", value: 1 }] }), choice("c15", "s-6", { sets: [{ flag: "mood", op: "set", value: "calm" }] })] }), {
      ...CLEAN,
      flags: [...CLEAN.flags, { name: "mood", type: "enum", values: ["calm", "angry"], initial: "calm" }],
    });
    expect(validateGame(g).map((f) => [f.kind, f.at])).toEqual([
      ["write-unread", "mood"],
      ["flag-out-of-domain", "mood"],
      ["flag-out-of-domain", "trust"],
    ]);
  });
  it("a declaration whose initial value is outside its type is a graph-wide finding", () => {
    const g: Game = { ...CLEAN, flags: [{ name: "trust", type: "bool", initial: 1 }, CLEAN.flags[1]!] };
    expect(validateGame(g)).toEqual([{ kind: "flag-out-of-domain", at: "trust", message: "`trust` starts at 1, outside its bool domain." }]);
  });
  it("false-choice compares writes as a set, not a list", () => {
    const sets = [{ flag: "coins", op: "add", value: 1 }, { flag: "trust", op: "set", value: true }] as const;
    const g = bend("s-3", (s) => ({ ...s, choices: [choice("c5", "s-4", { sets }), choice("c16", "s-4", { sets: [sets[1], sets[0]] })] }));
    expect(kinds(g)).toEqual(["false-choice"]);
  });
});

describe("altitude and order", () => {
  it("a game with no start gets no reachability findings", () => {
    const { start: _drop, ...noStart } = DEFECTS.orphan;
    expect(kinds(noStart)).toEqual([]);
  });
  it("a start naming no screen is one graph-wide missing-target and nothing else", () => {
    expect(validateGame({ ...CLEAN, start: "s-404" })).toEqual([{ kind: "missing-target", at: "start", message: "The game starts at s-404, which does not exist." }]);
  });
  it("orders graph-wide first, then by screen order, then by kind order", () => {
    const g: Game = {
      ...bend("s-2", (s) => ({ ...s, locationId: "cellar", happens: "x".repeat(700) }), bend("s-1", (s) => ({ ...s, lines: [{ id: "l1z", roleId: "bob", text: "Hi.", takes: [] }] }))),
      title: "t".repeat(61),
    };
    expect(validateGame(g).map((f) => `${f.screenId ?? "-"}:${f.kind}`)).toEqual(["-:over-budget", "s-1:unknown-role", "s-2:over-budget", "s-2:unknown-location"]);
  });
});

describe("performance", () => {
  it("validates a 2000-screen generated graph in under 50 ms", () => {
    const g = generated(2000);
    expect(validateGame(g)).toEqual([]);
    let best = Infinity;
    for (let k = 0; k < 5; k++) {
      const t0 = performance.now();
      validateGame(g);
      best = Math.min(best, performance.now() - t0);
    }
    console.info(`[gameValidate] 2000 screens, ${g.screens.reduce((n, s) => n + s.choices.length, 0)} choices: best of 5 = ${best.toFixed(2)} ms`);
    expect(best).toBeLessThan(50);
  });
});

describe("an outline still in progress, and a broken file", () => {
  it("says once that a game with no ending cannot finish, instead of leads-nowhere on every screen", () => {
    const open: Game = { ...CLEAN, screens: CLEAN.screens.map(({ ending: _e, ...s }) => ({ ...s, choices: s.choices.length > 0 ? s.choices : [choice(`x-${s.id}`, CLEAN.start ?? "s-1")] })) };
    const nowhere = validateGame(open).filter((f) => f.kind === "leads-nowhere");
    expect(nowhere).toEqual([{ kind: "leads-nowhere", message: "The game declares no ending yet, so no path can finish." }]);
  });
  it("refuses two screens sharing one id at the door", () => {
    const [first] = CLEAN.screens;
    const r = parseGame({ ...CLEAN, screens: [...CLEAN.screens, first] });
    expect(r.ok).toBe(false);
  });
});
