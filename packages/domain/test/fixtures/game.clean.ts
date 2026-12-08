import { NARRATOR, type Choice, type Game, type Screen } from "../../src/game.ts";

// A CLEAN GAME for the validator's tests: a DAG with a merge (s-2 and s-3 both reach s-4), two flags each written
// before any guard reads them, a screen of gated choices with an unconditional route, and three authored endings. validateGame(CLEAN) is []; every defect test bends one
// thing of it.

export const choice = (id: string, to: string, extra: Partial<Choice> = {}): Choice => ({ id, label: `Go ${id}`, to, ...extra });

export const screen = (id: string, choices: readonly Choice[], extra: Partial<Screen> = {}): Screen => ({
  id,
  title: `Screen ${id}`,
  happens: `What happens on ${id}.`,
  locationId: "hall",
  roleIds: ["ada"],
  lines: [
    { id: `${id.replace("s-", "l")}a`, roleId: "ada", text: "We go on.", takes: [] },
    { id: `${id.replace("s-", "l")}b`, roleId: NARRATOR, text: "The night holds.", takes: [] },
  ],
  choices,
  ...extra,
});

export const CLEAN: Game = {
  slug: "clean-game",
  title: "A clean game",
  concepts: [],
  start: "s-1",
  flags: [
    { name: "trust", type: "bool", initial: false },
    { name: "coins", type: "int", initial: 0 },
  ],
  roles: [{ id: "ada", name: "Ada", card: "A tall woman in a grey coat." }],
  locations: [
    { id: "hall", name: "The hall", card: "A long stone hall." },
    { id: "yard", name: "The yard", card: "A wet cobbled yard." },
  ],
  screens: [
    screen("s-1", [
      choice("c1", "s-2", { sets: [{ flag: "trust", op: "set", value: true }] }),
      choice("c2", "s-3", { sets: [{ flag: "trust", op: "set", value: false }] }),
    ]),
    screen("s-2", [choice("c3", "s-4", { sets: [{ flag: "coins", op: "add", value: 2 }] }), choice("c4", "s-5")], { locationId: "yard" }),
    screen("s-3", [choice("c5", "s-4")]),
    screen("s-4", [
      choice("c7", "s-5", { when: { flag: "trust", op: "eq", value: true } }),
      choice("c8", "s-6", { when: { flag: "trust", op: "eq", value: false } }),
      choice("c9", "s-7", { when: { flag: "coins", op: "gt", value: 1 } }),
      // The way out that no condition closes; never taken, since trust opens c7 or c8.
    ], { next: [{ id: "r4", to: "s-6" }] }),
    screen("s-5", [], { ending: { kind: "good", name: "Home" } }),
    screen("s-6", [], { ending: { kind: "bad", name: "Lost" } }),
    screen("s-7", [], { ending: { kind: "neutral", name: "Paid off" } }),
  ],
  createdAt: "2026-11-22T10:00:00.000Z",
  updatedAt: "2026-11-22T10:00:00.000Z",
};

/** CLEAN with screen `id` replaced by `f(screen)`. */
export function bend(id: string, f: (s: Screen) => Screen, g: Game = CLEAN): Game {
  return { ...g, screens: g.screens.map((s) => (s.id === id ? f(s) : s)) };
}

/** CLEAN with screens appended. */
export const plus = (...more: readonly Screen[]): Game => ({ ...CLEAN, screens: [...CLEAN.screens, ...more] });

/** A generated layered graph of `n` screens: each leads to the next three, the last three are endings; two flags. */
export function generated(n: number): Game {
  const screens: Screen[] = [];
  for (let i = 1; i <= n; i++) {
    const to = [i + 1, i + 2, i + 3].filter((j) => j <= n);
    const choices = to.map((j, k) =>
      choice(`c${i}-${k}`, `s-${j}`, {
        ...(k === 0 ? { sets: [{ flag: "coins", op: "add", value: 1 }] } : {}),
        ...(k === 1 && i > 3 ? { when: { any: [{ flag: "coins", op: "gt", value: 2 }, { flag: "trust", op: "eq", value: true }] } } : {}),
        ...(k === 2 ? { sets: [{ flag: "trust", op: "set", value: i % 2 === 0 }] } : {}),
      }),
    );
    screens.push(screen(`s-${i}`, i > n - 3 ? [] : choices, i > n - 3 ? { ending: { kind: "neutral", name: `End ${i}` } } : {}));
  }
  return { ...CLEAN, slug: "generated", screens };
}
