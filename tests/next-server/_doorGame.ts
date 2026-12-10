// A SMALL HEART + WORLD GAME for the play door's tests (pipeline/game-door.mts, lib/games/walk.ts): one live talk beat, a
// live ask beat, two endings, a heart secret that reveals on comfort, the world on so a scene is written ahead. Pure data,
// written to a temp GAMES_STORE_DIR by the test that uses it.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Game, Screen } from "@gt/domain/game";
import { heartFlagName } from "@gt/domain/gameHeart";
import { MECHANIC_TEMPLATES } from "@gt/domain/gameMechanics";

const AT = "2026-12-09T10:00:00.000Z";
const DATING = MECHANIC_TEMPLATES.find((t) => t.id === "dating")?.mechanics;
const screen = (id: string, extra: Partial<Screen> = {}): Screen => ({ id, title: `Scene ${id}`, happens: `On ${id}.`, locationId: "bar", roleIds: ["mara"], lines: [{ id: "l1", roleId: "mara", text: "Hm.", takes: [] }], choices: [], ...extra });

export const DOOR_SLUG = "late-bar";

export function doorGame(): Game {
  return {
    slug: DOOR_SLUG,
    title: "Late Bar",
    concepts: [{ id: "c", title: "C", premise: "p", look: "l", roles: [{ name: "Mara", card: "m" }], picked: true }],
    start: "s-1",
    ...(DATING === undefined ? {} : { mechanics: DATING }),
    world: { tone: "Late-night city.", limits: ["nothing sexual"] },
    flags: ["interest", "comfort", "curiosity"].map((v) => ({ name: heartFlagName("mara", v), type: "int" as const, initial: 1, min: 0, max: 6, about: "mara", heart: v })),
    roles: [
      {
        id: "mara",
        name: "Mara",
        card: "Mara, 34, sound engineer.",
        heart: {
          wants: "Someone who listens.",
          values: ["patience"],
          dislikes: ["bragging"],
          secrets: [
            { text: "She quit a tour to come home.", secret: true, revealWhen: { flag: heartFlagName("mara", "comfort"), op: "gt", value: 2 } },
            { text: "She still has the tour laminate.", secret: true },
          ],
        },
      },
    ],
    locations: [{ id: "bar", name: "The bar", card: "Low light." }],
    screens: [
      screen("s-1", { landmark: { beat: 1, withinScenes: 0 }, live: { roleId: "mara", goal: "Find out why she is here alone.", turnsMax: 2, facts: [] }, choices: [{ id: "on", label: "Ask her out", to: "s-2" }] }),
      screen("s-2", {
        landmark: { beat: 2, withinScenes: 2 },
        live: { roleId: "mara", goal: "Ask her to meet you again.", turnsMax: 2, facts: [] },
        ask: { roleId: "mara", yes: { flag: heartFlagName("mara", "interest"), op: "gt", value: 4 } },
        choices: [{ id: "yes", label: "Yes", to: "s-3" }, { id: "no", label: "No", to: "s-4" }],
      }),
      screen("s-3", { ending: { kind: "good", name: "Thursday, 8 pm, the jazz cellar" } }),
      screen("s-4", { ending: { kind: "bad", name: "\"Not tonight.\"" } }),
    ],
    createdAt: AT,
    updatedAt: AT,
  };
}

/** Writes the game under `<root>/games/<slug>/game.json` (root is the temp dir whose `games` is GAMES_STORE_DIR). */
export function seedDoorGame(root: string, g: Game = doorGame()): void {
  mkdirSync(path.join(root, "games", g.slug), { recursive: true });
  writeFileSync(path.join(root, "games", g.slug, "game.json"), JSON.stringify(g));
}
