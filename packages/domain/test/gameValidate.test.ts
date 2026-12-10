import { describe, expect, it } from "vitest";

import { FINDING_KINDS, SEARCH_KINDS, WARNING_KINDS, validateGame, type FindingKind, type SearchKind } from "../src/gameValidate.ts";
import { parseGame } from "../src/game.schema.ts";
import type { Game } from "../src/game.ts";
import { DEFAULT_BANDS } from "../src/gameMechanics.ts";
import { CLEAN, bend, choice, generated, plus, screen } from "./fixtures/game.clean.ts";
import { DATE, VALUES, bendDate, heartFlag } from "./fixtures/game.date.ts";

// THE GAME VALIDATOR (spark games WP1, registry branching-narrative-graph-validation): one bent fixture per
// FindingKind, each yielding exactly its kind, and a clean DAG with a merge that yields nothing.

const kinds = (g: Game): FindingKind[] => [...new Set(validateGame(g).map((f) => f.kind))];

// The mechanics' kinds (spark game-mechanics): CLEAN with one mechanic on, bent.
const CHECKS = { checks: { dice: "2d6", odds: "words", bands: DEFAULT_BANDS } } as const;
const withFlag = (coins: Game["flags"][number], g: Game = CLEAN): Game => ({ ...g, flags: g.flags.map((f) => (f.name === "coins" ? coins : f)) });
const checkOn = (check: NonNullable<Game["screens"][number]["choices"][number]["check"]>): Game =>
  bend("s-2", (s) => ({ ...s, choices: s.choices.map((c) => (c.id === "c3" ? { ...c, check } : c)) }), { ...CLEAN, mechanics: CHECKS });
const liveOn = (roleId: string, extra: Partial<Game["screens"][number]> = {}, on = true): Game =>
  bend("s-3", (s) => ({ ...s, live: { roleId, goal: "Learn where the key is.", turnsMax: 3, facts: [{ text: "The key is under the stair." }] }, ...extra }), {
    ...CLEAN,
    ...(on ? { mechanics: { live: { turnsMax: 4 } } } : {}),
  });
const TRUST = { ...CLEAN, mechanics: { trust: { notices: true } } };

// The search's kinds are not validateGame's: ./gameReadings.test.ts plants theirs.
const RULED = FINDING_KINDS.filter((k): k is Exclude<FindingKind, SearchKind> => !(SEARCH_KINDS as readonly string[]).includes(k));
const DEFECTS: Readonly<Record<Exclude<FindingKind, SearchKind>, Game>> = {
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
  "bad-bounds": withFlag({ name: "coins", type: "int", initial: 0, min: 3, max: 1 }),
  "about-unknown-role": withFlag({ name: "coins", type: "int", initial: 0, min: 0, max: 5, about: "bob" }, TRUST),
  "about-needs-bounds": withFlag({ name: "coins", type: "int", initial: 0, about: "ada" }, TRUST),
  "check-bad-stat": checkOn({ stat: "trust", target: 7, fail: { to: "s-5" } }),
  "check-fail-dangling": checkOn({ target: 7, fail: { to: "s-99" } }),
  "live-unknown-role": liveOn("bob"),
  "live-no-choices": liveOn("ada", { choices: [], next: [{ id: "r3", to: "s-4" }] }),
  "heart-flag-missing": { ...DATE, mechanics: { ...DATE.mechanics, heart: { values: [...VALUES, { id: "curiosity", name: "Curiosity", max: 6 }] } } },
  "heart-flag-bad": { ...DATE, flags: [heartFlag("interest", { max: 5 }), heartFlag("comfort")] },
  "heart-flag-shown": { ...DATE, flags: [heartFlag("interest", { show: { label: "Interest", as: "lamps" } }), heartFlag("comfort")] },
  "ask-bad": bendDate("s-4", (s) => ({ ...s, choices: [choice("yes", "s-5"), choice("maybe", "s-6")] })),
  "ask-unreachable": bendDate("s-4", (s) => ({ ...s, ask: { roleId: "ada", yes: { flag: "heart-ada-interest", op: "gt", value: 6 } } })),
  "secret-in-open-text": bendDate("s-1", (s) => ({ ...s, happens: "Room 614 is dark." }), {
    ...DATE,
    roles: DATE.roles.map((r) => (r.heart === undefined ? r : { ...r, heart: { ...r.heart, secrets: [{ text: "She lives in room 614.", secret: true as const }] } })),
  }),
  "world-bad": (({ world: _w, ...g }) => g)(DATE),
  "mechanic-off": liveOn("ada", {}, false),
};

describe("the mechanics' rules beyond one bent fixture", () => {
  const all = (g: Game): FindingKind[] => validateGame(g).map((f) => f.kind);
  it("bounds: on a bool, an initial outside, a set outside, lamps on an enum, trust on a bool", () => {
    expect(all({ ...CLEAN, flags: [{ name: "trust", type: "bool", initial: false, max: 1 }, CLEAN.flags[1] ?? CLEAN.flags[0]!] })).toEqual(["bad-bounds"]);
    expect(all(withFlag({ name: "coins", type: "int", initial: 9, min: 0, max: 5 }))).toEqual(["bad-bounds"]);
    expect(all(bend("s-3", (s) => ({ ...s, choices: [{ ...s.choices[0]!, sets: [{ flag: "coins", op: "set", value: 7 }] }] }), withFlag({ name: "coins", type: "int", initial: 0, min: 0, max: 5 })))).toEqual(["bad-bounds"]);
    const tag = (f: Partial<Game["flags"][number]>): Game => ({ ...CLEAN, mechanics: { counters: { notices: true }, trust: { notices: true } }, flags: [{ ...(CLEAN.flags[0] ?? { name: "trust", type: "bool", initial: false }), ...f }, ...CLEAN.flags.slice(1)] });
    expect(all(tag({ show: { label: "Trusted", as: "lamps" } }))).toEqual(["bad-bounds"]);
    expect(all(tag({ show: { label: "Trusted", as: "word" } }))).toEqual([]);
    expect(all(tag({ about: "ada" }))).toEqual(["bad-bounds"]);
  });
  it("mechanic-off: a check, a shown flag, a trust flag, each while its mechanic is off; a warning", () => {
    const { mechanics: _m, ...off } = checkOn({ target: 7, fail: { to: "s-5" } });
    expect(all(off)).toEqual(["mechanic-off"]);
    expect(all(withFlag({ name: "coins", type: "int", initial: 0, show: { label: "Coins", as: "count" } }))).toEqual(["mechanic-off"]);
    expect(all(withFlag({ name: "coins", type: "int", initial: 0, min: 0, max: 5, about: "ada", show: { label: "Ada", as: "lamps" } }))).toEqual(["mechanic-off"]);
    expect(all(withFlag({ name: "coins", type: "int", initial: 0, min: 0, max: 5, about: "ada", show: { label: "Ada", as: "lamps" } }, TRUST))).toEqual([]);
    expect([...WARNING_KINDS]).toEqual(["mechanic-off", "re-done", "echo"]);
  });
  it("an undeclared stat is a bad stat; a stat read keeps its flag off write-unread", () => {
    expect(all(checkOn({ stat: "luck", target: 7, fail: { to: "s-5" } }))).toEqual(["check-bad-stat"]);
    const scored = bend("s-3", (s) => ({ ...s, sets: [{ flag: "mood", op: "set", value: 1 }], choices: [choice("c5", "s-4", { sets: [{ flag: "mood", op: "add", value: 1 }] })] }), {
      ...checkOn({ stat: "mood", target: 7, fail: { to: "s-5" } }),
      flags: [...CLEAN.flags, { name: "mood", type: "int", initial: 0 }],
    });
    expect(all(scored)).toEqual([]);
  });
  it("a check's fail is an edge while checks are on: a screen reached only by it is no orphan", () => {
    const on = checkOn({ target: 7, fail: { to: "s-8" } });
    const g: Game = { ...on, screens: [...on.screens, screen("s-8", [choice("c80", "s-5")])] };
    expect(all(g)).toEqual([]);
    const { mechanics: _m, ...off } = g;
    expect(all(off)).toEqual(["mechanic-off", "orphan"]);
  });
  it("a live fact's condition is a read", () => {
    const g = liveOn("ada");
    const told = bend("s-3", (s) => ({ ...s, live: { roleId: "ada", goal: "Learn.", turnsMax: 3, facts: [{ text: "A secret.", secret: true, revealWhen: { flag: "mood", op: "gt", value: 0 } }] } }), {
      ...g,
      flags: [...CLEAN.flags, { name: "mood", type: "int", initial: 0 }],
      screens: g.screens.map((s) => (s.id === "s-1" ? { ...s, sets: [{ flag: "mood", op: "set", value: 1 }] } : s)),
    });
    expect(all(told)).toEqual([]);
  });
});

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
