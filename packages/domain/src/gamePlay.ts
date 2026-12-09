import type { Assign, Choice, Ending, Flag, Route } from "./game.ts";
import { holds, type Expr, type FlagState, type FlagValue } from "./gameExpr.ts";
import { chanceOf, type GameMechanics } from "./gameMechanics.ts";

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
// THE MECHANICS a walk plays (spark game-mechanics WP-1): an int flag with bounds is clamped into them by every write, so
// with bounds on every int the state search is finite by construction. With mechanics `checks` on, a choice with a `check`
// is two steps: success (the choice's own to/sets) and fail (`check.fail`), each marked by `via.roll.ok`; the search follows
// both, the player takes the one its roll gave and keeps the roll on the step, so back, forward and a reload replay it.
// With checks off the choice is plain: its success. What a game plays by is `rulesOf(g)`, read once per game object.
//
// A WALK is the screens visited in order, each with the flag state on arrival and the choice that led to it, so going
// back is dropping the last step: the state before it is the state of the step before, exactly.

export { holds, type FlagState } from "./gameExpr.ts";

/** A checked choice's outcome: the player keeps the value it rolled, the search only `ok`. */
export type Roll = { readonly value?: number; readonly ok: boolean };

export type Step = {
  readonly screen: string;
  /** The flag state on arrival at the screen. */
  readonly flags: FlagState;
  /** What led here; absent on the start screen. `roll` is a checked choice's outcome: the player keeps the value it
   *  rolled, the search only `ok`. A step without one (a save from before checks) replays as success. */
  readonly via?: { readonly choice: string; readonly label: string; readonly roll?: Roll; readonly moves?: readonly Assign[] } | { readonly route: string };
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
export type PlayGame = { readonly flags: readonly Flag[]; readonly screens: readonly PlayScreen[]; readonly start?: string | undefined; readonly mechanics?: GameMechanics | undefined };

/** Per int flag with bounds, its bounds. */
export type Bounds = ReadonlyMap<string, { readonly min?: number; readonly max?: number }>;
/** What a walk plays by: the bounds writes clamp into, and whether a check rolls. */
export type PlayRules = { readonly bounds: Bounds; readonly checks: boolean };

const PLAIN: PlayRules = { bounds: new Map(), checks: false };
const RULES = new WeakMap<object, PlayRules>();

/** The rules of a game, from its flags and mechanics; one object per game object, so a walk's every step reads the same. */
export function rulesOf(g: { readonly flags?: readonly Flag[]; readonly mechanics?: GameMechanics | undefined }): PlayRules {
  const held = RULES.get(g);
  if (held !== undefined) return held;
  const bounds = new Map<string, { readonly min?: number; readonly max?: number }>();
  for (const f of g.flags ?? [])
    if (f.type === "int" && (f.min !== undefined || f.max !== undefined) && !bounds.has(f.name))
      bounds.set(f.name, { ...(f.min === undefined ? {} : { min: f.min }), ...(f.max === undefined ? {} : { max: f.max }) });
  const checks = g.mechanics?.checks !== undefined;
  const rules = bounds.size === 0 && !checks ? PLAIN : { bounds, checks };
  RULES.set(g, rules);
  return rules;
}

/** A number held into its bounds; a bound past the other is the validator's (bad-bounds), and min then wins. */
export function clampTo(v: number, b: { readonly min?: number; readonly max?: number } | undefined): number {
  if (b === undefined) return v;
  const top = b.max === undefined ? v : Math.min(v, b.max);
  return b.min === undefined ? top : Math.max(top, b.min);
}

/** A check's chance where a player stands, with the stat's value as its bonus (0 when the stat is no number); undefined
 *  with checks off or no check on the choice. */
export function checkAt(g: { readonly mechanics?: GameMechanics | undefined }, c: Pick<Choice, "check">, flags: FlagState): { readonly chance: number; readonly bonus: number } | undefined {
  const dice = g.mechanics?.checks?.dice;
  if (dice === undefined || c.check === undefined) return undefined;
  const stat = c.check.stat === undefined ? undefined : flags[c.check.stat];
  const bonus = typeof stat === "number" ? stat : 0;
  return { chance: chanceOf(dice, bonus, c.check.target), bonus };
}

/** Every declared flag at its initial value. */
export function initialFlags(g: Pick<PlayGame, "flags">): FlagState {
  const out: Record<string, FlagValue> = {};
  for (const f of g.flags) out[f.name] = f.initial;
  return out;
}

/** The state after a choice's writes, applied in order, each number held into its flag's `bounds`. The input state is
 *  never changed. */
export function applySets(state: FlagState, sets: readonly Assign[] | undefined, bounds?: Bounds): FlagState {
  if (sets === undefined || sets.length === 0) return state;
  const next: Record<string, FlagValue> = { ...state };
  for (const a of sets) {
    if (a.op === "set") next[a.flag] = typeof a.value === "number" ? clampTo(a.value, bounds?.get(a.flag)) : a.value;
    else {
      const was = next[a.flag];
      if (typeof was === "number" && typeof a.value === "number") next[a.flag] = clampTo(was + a.value, bounds?.get(a.flag));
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
export function stepTo(s: PlayScreen, before: FlagState, way?: { readonly sets?: readonly Assign[]; readonly via: NonNullable<Step["via"]> }, bounds?: Bounds): Step {
  const flags = applySets(applySets(before, way?.sets, bounds), s.sets, bounds);
  return way === undefined ? { screen: s.id, flags } : { screen: s.id, flags, via: way.via };
}

const way = (sets: readonly Assign[] | undefined, via: NonNullable<Step["via"]>): { readonly sets?: readonly Assign[]; readonly via: NonNullable<Step["via"]> } =>
  sets === undefined ? { via } : { sets, via };

/** Every step a player can take from here: one per open choice (two for a checked one while checks are on: success, then
 *  fail), else the route; none from an ending. Targets the game lacks are left out. */
export function stepsFrom(find: (id: string) => PlayScreen | undefined, here: Step, taken: Taken = NONE, rules: PlayRules = PLAIN): readonly Step[] {
  const s = find(here.screen);
  if (s === undefined || s.ending !== undefined) return [];
  const out: Step[] = [];
  for (const c of offered(s, here.flags, taken)) {
    const to = find(c.to);
    const check = rules.checks ? c.check : undefined;
    const via = { choice: c.id, label: c.label };
    if (to !== undefined) out.push(stepTo(to, here.flags, way(c.sets, check === undefined ? via : { ...via, roll: { ok: true } }), rules.bounds));
    const fail = check === undefined ? undefined : find(check.fail.to);
    if (check !== undefined && fail !== undefined) out.push(stepTo(fail, here.flags, way(check.fail.sets, { ...via, roll: { ok: false } }), rules.bounds));
  }
  const r = routeOf(s, here.flags, taken);
  const to = r === undefined ? undefined : find(r.to);
  if (r !== undefined && to !== undefined) out.push(stepTo(to, here.flags, way(r.sets, { route: r.id }), rules.bounds));
  return out;
}

/** The walk at the game's start, or undefined for a game with no start screen yet. */
export function startWalk(g: PlayGame): Walk | undefined {
  const s = g.screens.find((x) => x.id === g.start);
  return s === undefined ? undefined : [stepTo(s, initialFlags(g), undefined, rulesOf(g).bounds)];
}

/** The screen a walk stands on. */
export const hereOf = (w: Walk): Step | undefined => w[w.length - 1];

/** What a walk reads of a game to take a step: the screens, and the flags and mechanics it plays by when it has them. */
export type WalkGame = Pick<PlayGame, "screens"> & Partial<Pick<PlayGame, "flags" | "mechanics">>;

const walkBy = (g: WalkGame, w: Walk, by: (via: NonNullable<Step["via"]>) => boolean): Step | undefined => {
  const here = hereOf(w);
  if (here === undefined) return undefined;
  return stepsFrom((id) => g.screens.find((x) => x.id === id), here, takenOn(w), rulesOf(g)).find((x) => x.via !== undefined && by(x.via));
};

/**
 * The walk one choice further: the choice must be open on the current screen, and its target a screen the game holds;
 * otherwise the walk is returned as it was (the same array, so a caller can tell). A checked choice, while checks are on,
 * goes where `roll.ok` says and keeps `roll` on the step; without a roll it succeeds and keeps none (a save from before
 * checks replays so).
 */
export function choose(g: WalkGame, w: Walk, choiceId: string, roll?: Roll, moves?: readonly Assign[]): Walk {
  const ok = roll?.ok ?? true;
  const st = walkBy(g, w, (v) => "choice" in v && v.choice === choiceId && (v.roll === undefined || v.roll.ok === ok));
  if (st?.via === undefined || !("choice" in st.via)) return w;
  const moved = withMoves(g, st, moves);
  if (st.via.roll === undefined) return [...w, moved];
  const via = { choice: st.via.choice, label: st.via.label, ...(moves === undefined || moves.length === 0 ? {} : { moves }) };
  return [...w, { ...moved, via: roll === undefined ? via : { ...via, roll } }];
}

/** (spark dating-sim) A talk's admitted heart moves (./gameHeart.ts `movesToSets`) applied on top of the step a choice
 *  took, held to the flags' bounds and kept on `via.moves` so a reload replays them. None: the step as it was. */
function withMoves(g: WalkGame, st: Step, moves: readonly Assign[] | undefined): Step {
  if (moves === undefined || moves.length === 0 || st.via === undefined || !("choice" in st.via)) return st;
  return { ...st, flags: applySets(st.flags, moves, rulesOf(g).bounds), via: { ...st.via, moves } };
}

/** The walk along the screen's route; the same array when a choice is open or no route's condition holds. */
export const follow = (g: WalkGame, w: Walk): Walk => {
  const st = walkBy(g, w, (v) => "route" in v);
  return st === undefined ? w : [...w, st];
};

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
  const rules = rulesOf(g);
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
    for (const step of stepsFrom(find, here.step, here.taken, rules)) {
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
