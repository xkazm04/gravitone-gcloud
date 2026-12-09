import type { Flag, Game, Screen } from "../../src/game.ts";
import { heartFlagName } from "../../src/gameHeart.ts";
import { CLEAN, choice, screen } from "./game.clean.ts";

// A CLEAN DATING GAME (spark dating-sim WP-A): heart, world and live on, one courted role with a heart card, her two heart
// flags, four landmarks (beats 1-4, two live scenes each) and the ask on the last, its `yes` and `no` to two endings.
// validateGame(DATE) is []; the heart and world tests bend one thing of it.

export const VALUES = [
  { id: "interest", name: "Interest", max: 6 },
  { id: "comfort", name: "Comfort", max: 6 },
] as const;

export const heartFlag = (value: string, extra: Partial<Flag> = {}): Flag => ({ name: heartFlagName("ada", value), type: "int", initial: 0, min: 0, max: 6, about: "ada", heart: value, ...extra });

const beat = (id: string, n: number, to: string, extra: Partial<Screen> = {}): Screen => screen(id, [choice(`c${n}`, to)], { landmark: { beat: n, withinScenes: 2 }, ...extra });

export const DATE: Game = {
  ...CLEAN,
  slug: "date-game",
  flags: [heartFlag("interest"), heartFlag("comfort")],
  roles: [{ id: "ada", name: "Ada", card: "A tall woman in a grey coat.", heart: { wants: "A night that surprises her.", values: ["candour"], dislikes: ["bragging"], secrets: [] } }],
  mechanics: { live: { turnsMax: 4 }, heart: { values: VALUES }, world: { paintsPerRun: 6 } },
  world: { tone: "Warm, wry, rain on the windows.", limits: ["Nothing sexual."] },
  screens: [
    beat("s-1", 1, "s-2"),
    beat("s-2", 2, "s-3"),
    beat("s-3", 3, "s-4"),
    screen("s-4", [choice("yes", "s-5"), choice("no", "s-6")], {
      landmark: { beat: 4, withinScenes: 2 },
      ask: { roleId: "ada", yes: { all: [{ flag: "heart-ada-interest", op: "gt", value: 3 }, { flag: "heart-ada-comfort", op: "gt", value: 2 }] } },
    }),
    screen("s-5", [], { ending: { kind: "good", name: "A date" } }),
    screen("s-6", [], { ending: { kind: "bad", name: "Not tonight" } }),
  ],
};

/** DATE with screen `id` replaced by `f(screen)`. */
export const bendDate = (id: string, f: (s: Screen) => Screen, g: Game = DATE): Game => ({ ...g, screens: g.screens.map((s) => (s.id === id ? f(s) : s)) });
