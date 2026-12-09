import type { Assign, Choice, Ending, Flag, Route } from "./game.ts";
import { holds, type Expr, type FlagState, type FlagValue } from "./gameExpr.ts";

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
// A SCREEN, in order (spark game-engine E1-1): what led here writes its `sets`, the screen writes its own, then the lines
// whose `when` holds are spoken, then the open choices show. When none is open, the first `next` route whose condition
// holds is the way on, taken on a press (./gameRun.ts), so a loop of routes never runs by itself. An ending has no way on.
// `once` is read off the walk: a choice taken on it is gone, and dropping the step brings it back.
//
// A WALK is the screens visited in order, each with the flag state on arrival and the choice that led to it, so going
// back is dropping the last step: the state before it is the state of the step before, exactly.

export { holds, type FlagState } from "./gameExpr.ts";

export type Step = {
  readonly screen: string;
  /** The flag state on arrival at the screen. */
  readonly flags: FlagState;
  /** What led here; absent on the start screen. `roll` is a checked choice's outcome: the player keeps the value it
   *  rolled, the search only `ok`. A step without one (a save from before checks) replays as success. */
  readonly via?: { readonly choice: string; readonly label: string; readonly roll?: { readonly value?: number; readonly ok: boolean } } | { readonly route: string };
};

export type Walk = readonly Step[];

/** The id of the choice or route that led to a step. */
export const wayOf = (st: Step | undefined): string | undefined => (st?.via === undefined ? undefined : "choice" in st.via ? st.via.choice : st.via.route);

/** What a walk reads of a screen and of a game: a whole Game fits, and so does a player's cut of one. */
export type PlayScreen = {
  readonly id: string;
  readonly choices: readonly Choice[];
  readonly sets?: readonly Assign[];
  readonly next?: readonly Route[];
  readonly ending?: Ending;
};
export type PlayGame = { readonly flags: readonly Flag[]; readonly screens: readonly PlayScreen[]; readonly start?: string | undefined };

/** Every declared flag at its initial value. */
export function initialFlags(g: Pick<PlayGame, "flags">): FlagState {
  const out: Record<string, FlagValue> = {};
  for (const f of g.flags) out[f.name] = f.initial;
  return out;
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

/** `once` choices already taken on a walk, as `<screen>/<choice>`. */
export type Taken = ReadonlySet<string>;
const NONE: Taken = new Set();
export const takenKey = (screenId: string, choiceId: string): string => `${screenId}/${choiceId}`;

/** Every choice a walk took. */
export function takenOn(w: Walk): Taken {
  const out = new Set<string>();
  w.forEach((st, i) => {
    const from = w[i - 1];
    if (from !== undefined && st.via !== undefined && "choice" in st.via) out.add(takenKey(from.screen, st.via.choice));
  });
  return out;
}

const spent = (s: Pick<PlayScreen, "id">, c: Choice, taken: Taken): boolean => c.once === true && taken.has(takenKey(s.id, c.id));

/** The open choices, in the screen's order: not spent, and with no `when` or one that holds. */
export function offered(s: Pick<PlayScreen, "id" | "choices">, state: FlagState, taken: Taken = NONE): readonly Choice[] {
  return s.choices.filter((c) => !spent(s, c, taken) && holds(c.when, state));
}

/** The choices a player sees: the open ones, and the closed ones that show locked. */
export function shown(s: Pick<PlayScreen, "id" | "choices">, state: FlagState, taken: Taken = NONE): readonly { readonly choice: Choice; readonly open: boolean }[] {
  return s.choices.filter((c) => !spent(s, c, taken)).flatMap((choice) => {
    const open = holds(choice.when, state);
    return open || choice.closed !== "hide" ? [{ choice, open }] : [];
  });
}

/** The lines spoken under a state. */
export const spoken = <L extends { readonly when?: Expr }>(lines: readonly L[], state: FlagState): readonly L[] => lines.filter((l) => holds(l.when, state));

/** The way on when no choice is open: the first route whose condition holds; none on an ending. */
export function routeOf(s: PlayScreen, state: FlagState, taken: Taken = NONE): Route | undefined {
  if (s.ending !== undefined || offered(s, state, taken).length > 0) return undefined;
  return s.next?.find((r) => holds(r.when, state));
}

/** The step onto a screen: what led here writes first, then the screen itself. */
export function stepTo(s: PlayScreen, before: FlagState, way?: { readonly sets?: readonly Assign[]; readonly via: NonNullable<Step["via"]> }): Step {
  const flags = applySets(applySets(before, way?.sets), s.sets);
  return way === undefined ? { screen: s.id, flags } : { screen: s.id, flags, via: way.via };
}

/** Every step a player can take from here: one per open choice, else the route; none from an ending. Targets the game lacks
 *  are left out. */
export function stepsFrom(find: (id: string) => PlayScreen | undefined, here: Step, taken: Taken = NONE): readonly Step[] {
  const s = find(here.screen);
  if (s === undefined || s.ending !== undefined) return [];
  const out: Step[] = [];
  for (const c of offered(s, here.flags, taken)) {
    const to = find(c.to);
    if (to !== undefined) out.push(stepTo(to, here.flags, { ...(c.sets === undefined ? {} : { sets: c.sets }), via: { choice: c.id, label: c.label } }));
  }
  const r = routeOf(s, here.flags, taken);
  const to = r === undefined ? undefined : find(r.to);
  if (r !== undefined && to !== undefined) out.push(stepTo(to, here.flags, { ...(r.sets === undefined ? {} : { sets: r.sets }), via: { route: r.id } }));
  return out;
}

/** The walk at the game's start, or undefined for a game with no start screen yet. */
export function startWalk(g: PlayGame): Walk | undefined {
  const s = g.screens.find((x) => x.id === g.start);
  return s === undefined ? undefined : [stepTo(s, initialFlags(g))];
}

/** The screen a walk stands on. */
export const hereOf = (w: Walk): Step | undefined => w[w.length - 1];

const walkBy = (g: Pick<PlayGame, "screens">, w: Walk, by: (via: NonNullable<Step["via"]>) => boolean): Walk => {
  const here = hereOf(w);
  if (here === undefined) return w;
  const st = stepsFrom((id) => g.screens.find((x) => x.id === id), here, takenOn(w)).find((x) => x.via !== undefined && by(x.via));
  return st === undefined ? w : [...w, st];
};

/**
 * The walk one choice further: the choice must be open on the current screen, and its target a screen the game holds;
 * otherwise the walk is returned as it was (the same array, so a caller can tell).
 */
export const choose = (g: Pick<PlayGame, "screens">, w: Walk, choiceId: string): Walk => walkBy(g, w, (v) => "choice" in v && v.choice === choiceId);

/** The walk along the screen's route; the same array when a choice is open or no route's condition holds. */
export const follow = (g: Pick<PlayGame, "screens">, w: Walk): Walk => walkBy(g, w, (v) => "route" in v);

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

const stateKey = (st: Step, taken: Taken): string =>
  `${st.screen}\u0000${JSON.stringify(Object.entries(st.flags).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))}${[...taken].sort().join("|")}`;

/**
 * The fewest steps from the start to `screenId` that a player can actually take: a breadth-first search over (screen,
 * flag state, spent `once` choices), so a screen behind a gate is reached the way that opens it - a search over screens
 * alone would arrive first by a road that keeps the gate shut. Ties go to the earlier choice. Null for a game with no
 * start, a screen it lacks, or one no play-through reaches (also when the search passes SHORTEST_PATH_STATES without
 * arriving).
 */
export function flagsOnShortestPath(g: PlayGame, screenId: string): ShortestPath | null {
  const first = startWalk(g)?.[0];
  if (first === undefined || !g.screens.some((s) => s.id === screenId)) return null;
  const byId = new Map(g.screens.map((s) => [s.id, s]));
  const find = (id: string): PlayScreen | undefined => byId.get(id);
  const once = new Set(g.screens.flatMap((s) => s.choices.filter((c) => c.once === true).map((c) => takenKey(s.id, c.id))));
  const nodes: { readonly step: Step; readonly taken: Taken; readonly parent: number }[] = [{ step: first, taken: NONE, parent: -1 }];
  const seen = new Set([stateKey(first, NONE)]);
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
    for (const step of stepsFrom(find, here.step, here.taken)) {
      const took = step.via !== undefined && "choice" in step.via ? takenKey(here.step.screen, step.via.choice) : undefined;
      const taken = took !== undefined && once.has(took) ? new Set([...here.taken, took]) : here.taken;
      const key = stateKey(step, taken);
      if (seen.has(key)) continue;
      seen.add(key);
      nodes.push({ step, taken, parent: at });
    }
  }
  return null;
}
