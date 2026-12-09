import type { Game } from "./game.ts";
import type { Exploration, Witness } from "./gameExplore.ts";
import { playTest } from "./gameWalk.ts";

// WHAT A CHANGE DOES TO THE SEARCH (tiger games-making S1, after P19), pure: two explorations of one game - as it is, and as if
// a change were kept - compared. Endings gained and lost, screens where a player is newly left with no way on (with the walk
// that leaves them there, so it plays), screens and choices that newly no play-through reaches or opens, and the kept walks
// that newly fail. A delta of an incomplete search says so: its "never" lists are unknown, not empty.

export type SearchDelta = {
  readonly states: readonly [number, number];
  /** Both searches followed every position. */
  readonly complete: boolean;
  readonly endings: { readonly gained: readonly Witness[]; readonly lost: readonly string[] };
  readonly stuck: { readonly added: readonly Witness[]; readonly removed: readonly string[] };
  readonly unreached: { readonly added: readonly string[]; readonly removed: readonly string[] };
  readonly neverOffered: { readonly added: readonly string[]; readonly removed: readonly string[] };
  /** Kept walks (Game.tests) by id. */
  readonly walks: { readonly broken: readonly string[]; readonly fixed: readonly string[] };
};

const minus = (a: readonly string[], b: readonly string[]): readonly string[] => {
  const held = new Set(b);
  return a.filter((x) => !held.has(x));
};

/** The ids of the game's kept walks that fail. */
export const failingWalks = (g: Pick<Game, "flags" | "screens" | "start" | "tests" | "mechanics">): readonly string[] => (g.tests ?? []).filter((t) => !playTest(g, t).pass).map((t) => t.id);

/** `b` against `a`: what the change gained and lost. */
export function exploreDelta(a: Exploration, b: Exploration, walks: { readonly before: readonly string[]; readonly after: readonly string[] } = { before: [], after: [] }): SearchDelta {
  const endA = a.endings.map((w) => w.screenId);
  const endB = new Set(b.endings.map((w) => w.screenId));
  const stuckA = new Set(a.stuck.map((w) => w.screenId));
  const stuckB = b.stuck.map((w) => w.screenId);
  return {
    states: [a.states, b.states],
    complete: a.complete && b.complete,
    endings: { gained: b.endings.filter((w) => !endA.includes(w.screenId)), lost: endA.filter((id) => !endB.has(id)) },
    stuck: { added: b.stuck.filter((w) => !stuckA.has(w.screenId)), removed: minus([...stuckA], stuckB) },
    unreached: { added: minus(b.unreached, a.unreached), removed: minus(a.unreached, b.unreached) },
    neverOffered: { added: minus(b.neverOffered, a.neverOffered), removed: minus(a.neverOffered, b.neverOffered) },
    walks: { broken: minus(walks.after, walks.before), fixed: minus(walks.before, walks.after) },
  };
}

/** Nothing the search can see moved. */
export const quiet = (d: SearchDelta): boolean =>
  d.endings.gained.length + d.endings.lost.length + d.stuck.added.length + d.stuck.removed.length + d.unreached.added.length + d.unreached.removed.length + d.neverOffered.added.length + d.neverOffered.removed.length + d.walks.broken.length + d.walks.fixed.length === 0;
