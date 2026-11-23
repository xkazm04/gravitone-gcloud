import type { Assign, Choice, Cond, Flag, FlagValue } from "./game.ts";

// A PLAY-THROUGH OF A DECISION STORY (spark games S2 WP6b), pure: the flag state a walk carries, which choices a screen
// offers under it (`when`), and the state a choice leaves (`sets`). The validator (./gameValidate.flags.ts) holds the
// declarations to their types; this module only evaluates them, and it reads a defect the validator names the same
// way every time rather than throwing, so a play-through of a game with findings still walks:
//
//   a cond on a flag the state does not hold   never holds (the guard reads an undeclared name);
//   `gt` / `lt` on a non-number                never holds;
//   `add` on a non-number, or a non-number add  leaves the flag as it was;
//   a choice to a screen the game lacks        is offered and leads nowhere: `choose` refuses it.
//
// A WALK is the screens visited in order, each with the flag state on arrival and the choice that led to it, so going
// back is dropping the last step: the state before it is the state of the step before, exactly.

export type FlagState = Readonly<Record<string, FlagValue>>;

export type Step = {
  readonly screen: string;
  /** The flag state on arrival at the screen. */
  readonly flags: FlagState;
  /** The choice that led here; absent on the start screen. */
  readonly via?: { readonly choice: string; readonly label: string };
};

export type Walk = readonly Step[];

/** What a walk reads of a screen and of a game: a whole Game fits, and so does a player's cut of one. */
export type PlayScreen = { readonly id: string; readonly choices: readonly Choice[] };
export type PlayGame = { readonly flags: readonly Flag[]; readonly screens: readonly PlayScreen[]; readonly start?: string | undefined };

/** Every declared flag at its initial value. */
export function initialFlags(g: Pick<PlayGame, "flags">): FlagState {
  const out: Record<string, FlagValue> = {};
  for (const f of g.flags) out[f.name] = f.initial;
  return out;
}

/** Whether a condition holds under a state. */
export function holds(c: Cond, state: FlagState): boolean {
  if (!Object.hasOwn(state, c.flag)) return false;
  const v = state[c.flag];
  switch (c.op) {
    case "eq":
      return v === c.value;
    case "ne":
      return v !== c.value;
    case "gt":
      return typeof v === "number" && typeof c.value === "number" && v > c.value;
    case "lt":
      return typeof v === "number" && typeof c.value === "number" && v < c.value;
  }
}

/** The state after a choice's writes, applied in order. The input state is never changed. */
export function applySets(state: FlagState, sets: readonly Assign[] | undefined): FlagState {
  if (sets === undefined || sets.length === 0) return state;
  const next: Record<string, FlagValue> = { ...state };
  for (const a of sets) {
    if (a.op === "set") next[a.flag] = a.value;
    else {
      const was = next[a.flag];
      if (typeof was === "number" && typeof a.value === "number") next[a.flag] = was + a.value;
    }
  }
  return next;
}

/** The choices a screen offers under a state, in the screen's order: those with no `when`, or whose `when` holds. */
export function offered(s: Pick<PlayScreen, "choices">, state: FlagState): readonly Choice[] {
  return s.choices.filter((c) => c.when === undefined || holds(c.when, state));
}

/** The walk at the game's start, or undefined for a game with no start screen yet. */
export function startWalk(g: PlayGame): Walk | undefined {
  if (g.start === undefined || !g.screens.some((s) => s.id === g.start)) return undefined;
  return [{ screen: g.start, flags: initialFlags(g) }];
}

/** The screen a walk stands on. */
export const hereOf = (w: Walk): Step | undefined => w[w.length - 1];

/**
 * The walk one choice further: the choice must be one the current screen offers under the current state, and its
 * target a screen the game holds; otherwise the walk is returned as it was (the same array, so a caller can tell).
 */
export function choose(g: Pick<PlayGame, "screens">, w: Walk, choiceId: string): Walk {
  const here = hereOf(w);
  if (here === undefined) return w;
  const s = g.screens.find((x) => x.id === here.screen);
  if (s === undefined) return w;
  const c = offered(s, here.flags).find((x) => x.id === choiceId);
  if (c === undefined || !g.screens.some((x) => x.id === c.to)) return w;
  return [...w, { screen: c.to, flags: applySets(here.flags, c.sets), via: { choice: c.id, label: c.label } }];
}

/** The walk one step back; the start screen stays. */
export const back = (w: Walk): Walk => (w.length > 1 ? w.slice(0, -1) : w);

/** The flags whose value differs from the step before (the writes the last choice made), by name. */
export function changedFlags(w: Walk): ReadonlySet<string> {
  const here = hereOf(w);
  const prev = w[w.length - 2];
  if (here === undefined || prev === undefined) return new Set();
  return new Set(Object.keys(here.flags).filter((k) => here.flags[k] !== prev.flags[k]));
}

/** A shortest walk to a screen and the flag state it arrives with. */
export type ShortestPath = { readonly path: Walk; readonly flags: FlagState };

/** States the search may hold before it gives up (a game with counters on a cycle has no bound of its own). */
export const SHORTEST_PATH_STATES = 50_000;

const stateKey = (st: Step): string => `${st.screen}\u0000${JSON.stringify(Object.entries(st.flags).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))}`;

/**
 * The fewest choices from the start to `screenId` that a player can actually make: a breadth-first search over
 * (screen, flag state), offering at each step only what `offered` offers, so a screen behind a gate is reached the
 * way that opens it - a search over screens alone would arrive first by a road that keeps the gate shut. Ties go to
 * the earlier choice. Null for a game with no start, a screen it lacks, or one no play-through reaches (also when the
 * search passes SHORTEST_PATH_STATES without arriving).
 */
export function flagsOnShortestPath(g: PlayGame, screenId: string): ShortestPath | null {
  const first = startWalk(g)?.[0];
  if (first === undefined || !g.screens.some((s) => s.id === screenId)) return null;
  const byId = new Map(g.screens.map((s) => [s.id, s]));
  const nodes: { readonly step: Step; readonly parent: number }[] = [{ step: first, parent: -1 }];
  const seen = new Set([stateKey(first)]);
  for (let at = 0; at < nodes.length && nodes.length <= SHORTEST_PATH_STATES; at += 1) {
    const here = nodes[at];
    if (here === undefined) break;
    if (here.step.screen === screenId) {
      const path: Step[] = [];
      for (let k = at; k >= 0; k = nodes[k]?.parent ?? -1) {
        const n = nodes[k];
        if (n !== undefined) path.push(n.step);
      }
      path.reverse();
      return { path, flags: here.step.flags };
    }
    const s = byId.get(here.step.screen);
    if (s === undefined) continue;
    for (const c of offered(s, here.step.flags)) {
      if (!byId.has(c.to)) continue;
      const step: Step = { screen: c.to, flags: applySets(here.step.flags, c.sets), via: { choice: c.id, label: c.label } };
      const key = stateKey(step);
      if (seen.has(key)) continue;
      seen.add(key);
      nodes.push({ step, parent: at });
    }
  }
  return null;
}
