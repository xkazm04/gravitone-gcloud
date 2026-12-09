import type { Game } from "@gt/domain/game";
import { MECHANIC_IDS, type GameMechanics, type MechanicId } from "@gt/domain/gameMechanics";

// A GAME'S MECHANICS AS THE STUDIO AND THE AGENT SPEAK OF THEM (spark game-mechanics WP-5). Pure, no store and no zod: the
// room's Rules desk draws a press before the store answers it with the same `patched`, and the agent's `check` counts the
// levers with the same `leverCounts` the room's Checks department shows.
//
// A mechanic switched off is its key ABSENT (@gt/domain/gameMechanics): a patch's `null` deletes the key, and a patch that
// leaves no mechanic on leaves `Game.mechanics` absent too, never `{}`.

/** Per mechanic: its whole params (switched on with them, or retuned), or null (switched off). A key not named is kept. */
export type MechanicsPatch = { readonly [K in MechanicId]?: NonNullable<GameMechanics[K]> | null };

/** The mechanics after a patch; undefined when none is left on. */
export function patched(held: GameMechanics | undefined, patch: MechanicsPatch): GameMechanics | undefined {
  const out: Record<string, unknown> = { ...held };
  for (const id of MECHANIC_IDS) {
    const v = patch[id];
    if (v === null) delete out[id];
    else if (v !== undefined) out[id] = v;
  }
  return settled(out as GameMechanics);
}

/** A mechanics object with no key on is no mechanics at all. */
export const settled = (m: GameMechanics | undefined): GameMechanics | undefined => (m === undefined || Object.keys(m).length === 0 ? undefined : m);

/** The game with these mechanics; absent when none. */
export function withMechanics(g: Game, m: GameMechanics | undefined): Game {
  const { mechanics: _held, ...rest } = g;
  const next = settled(m);
  return next === undefined ? rest : { ...rest, mechanics: next };
}

/** The engine's levers a game pulls (ten-ideas 2): choices shown locked with a note (`closed` absent or "lock"), timed screens, one-time choices, dice checks,
 *  live screens and lines that play only under a condition. */
export type LeverCounts = { readonly locked: number; readonly timed: number; readonly once: number; readonly checks: number; readonly live: number; readonly conditionalLines: number };

export function leverCounts(g: Pick<Game, "screens">): LeverCounts {
  let locked = 0;
  let timed = 0;
  let once = 0;
  let checks = 0;
  let live = 0;
  let conditionalLines = 0;
  for (const s of g.screens) {
    if (s.timer !== undefined) timed += 1;
    if (s.live !== undefined) live += 1;
    for (const c of s.choices) {
      if (c.closed !== "hide" && c.closedNote !== undefined) locked += 1;
      if (c.once === true) once += 1;
      if (c.check !== undefined) checks += 1;
    }
    for (const l of s.lines) if (l.when !== undefined) conditionalLines += 1;
  }
  return { locked, timed, once, checks, live, conditionalLines };
}
