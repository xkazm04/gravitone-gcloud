import { GAME_MAX } from "./game.ts";
import { leavesOf, type FlagState, type FlagValue } from "./gameExpr.ts";
import { choose, follow, hereOf, offered, routeOf, rulesOf, startWalk, stepsFrom, takenKey, takenOn, type PlayGame, type PlayScreen, type Step, type Taken, type Walk } from "./gamePlay.ts";
import { gameGraph, walk as reachedBy } from "./gameValidate.graph.ts";
import { LIVE_SCREEN_RE } from "./gameWorld.ts";

// EVERY POSITION A PLAYER CAN BE IN (spark game-engine WP-A): a breadth-first search over (screen, flags, spent `once`
// choices), so it knows what ./gameValidate.ts cannot - whether a gate ever opens, and whether a player is ever left
// with no way on. What a step does is ./gamePlay.ts's to say (stepsFrom); this file only decides which positions are
// the same one, and that an ending is where a walk stops. A timer adds nothing: it takes a choice that is open anyway.
//
// WHICH POSITIONS ARE THE SAME. Two arrivals on a screen that differ only in what no condition there or later can read
// have the same future, so only the first is followed. What can still be read is worked out backward over the graph
// with guards ignored, which keeps too much rather than too little. It is the difference between 512 thousand states
// and no end for The Lantern Quarter. Only the conditions of choices and routes are kept for: a line's `when` decides
// what is said, never where the walk goes, so a flag that only lines read is dropped. The same goes for a spent `once`
// choice whose screen cannot be come back to.
//
// A CHECK IS TWO STEPS (spark game-mechanics WP-1): with mechanics `checks` on, stepsFrom yields success and fail, so both
// are followed and a fail that strands is a stuck screen like any other. A witness through a fail names the pick's index
// in `fails`, so it replays the way it was found. Bounds clamp every write (./gamePlay.ts), so a counter on a loop with
// both bounds ends: the search is finite by construction.
//
// THE ASK AND THE LIVE WORLD (spark dating-sim WP-A). An ask screen's `yes` and `no` are ordinary choices to the search,
// so both are followed: the heart values that decide between them move only by a live talk, which no search can play. A
// live run's `l-` screens are one player's, not the game's: the search drops them (authoredOf).
//
// AN UNFINISHED SEARCH KNOWS WHAT IT FOUND AND NOTHING ELSE. A counter on a loop has no bound, so the search stops at
// `maxStates` and says `complete: false`. Its `stuck` and `endings` are then still true, each with the picks that lead
// there, but `unreached` and `neverOffered` are empty because they are UNKNOWN, and an empty `stuck` is not "safe".
//
// ONE SEARCH, WATCHED (tiger C3): a watcher (ExploreWatch) is told each position once it is followed, with the position each
// step from it arrives at, so ./gameReadings.ts reads re-done choices, echoes and what decides an ending from this same
// pass instead of a second one.

/** How to get to a screen: the choice ids from the start. The routes between them, and after them, are followed. `fails`
 *  holds the indices of picks whose check failed (checks on); absent when none did. */
export type Witness = { readonly screenId: string; readonly picks: readonly string[]; readonly fails?: readonly number[] };

export type Exploration = {
  /** Every position was followed. False also for a game with no start screen to search from. */
  readonly complete: boolean;
  readonly states: number;
  /** One per screen where a player can be left with no way on, by the fewest steps. */
  readonly stuck: readonly Witness[];
  /** Screens no play-through reaches; empty, meaning unknown, while `complete` is false. */
  readonly unreached: readonly string[];
  /** `<screen>/<choice>` on a reached screen that is never open; empty, meaning unknown, while `complete` is false. */
  readonly neverOffered: readonly string[];
  /** One per ending reached, by the fewest steps. */
  readonly endings: readonly Witness[];
};

/** What the search tells one watching it (./gameReadings.ts): each position once followed - its index, its screen's index,
 *  where it stands, the steps from it (none from an ending or a stuck screen) and the position each step arrives at, a
 *  new one or one seen before (-1 past `maxStates`). `start` hands over how to name the walk to a position. */
export type ExploreWatch = {
  readonly start: (witness: (screenId: string, n: number) => Witness) => void;
  readonly at: (n: number, i: number, here: Step, steps: readonly Step[], to: readonly number[], taken: Taken) => void;
};

/** A mark a position carries once a step set it (tiger L1: "this already happened on the walk"), remembered as a spent `once`
 *  choice is - only on screens from which `screen` can still be reached. `on: "take"` is tested on a step from `screen`,
 *  `"arrive"` on a step onto it (and on the start). `key` holds a ":" so it is never a choice's takenKey. */
export type ExploreMark = { readonly key: string; readonly screen: string; readonly on: "take" | "arrive"; readonly sets: (step: Step) => boolean };

export type ExploreOptions = {
  readonly maxStates: number;
  readonly watch?: ExploreWatch;
  /** Flags read at a screen beyond its conditions (a promise's), so no two positions that differ in them merge. */
  readonly reads?: readonly { readonly screen: string; readonly flags: readonly string[] }[];
  readonly marks?: readonly ExploreMark[];
};

const NONE: Taken = new Set();
const NO_MARKS: readonly ExploreMark[] = [];
const NO_KEYS: readonly string[] = [];
/** Positions followed between two yields: about a millisecond. */
const CHUNK = 500;

/** Per screen, what a condition there or later can still read: flag names, and `once` choices by takenKey. */
type Live = { readonly flags: readonly (readonly string[])[]; readonly once: readonly ReadonlySet<string>[]; readonly onceKeys: ReadonlySet<string> };

function liveOf(g: PlayGame, graph: ReturnType<typeof gameGraph>, o: ExploreOptions): Live {
  const flagsAt = new Map<string, number[]>();
  const onceAt = new Map<string, number[]>();
  const add = (m: Map<string, number[]>, k: string, i: number): void => {
    const held = m.get(k);
    if (held === undefined) m.set(k, [i]);
    else held.push(i);
  };
  g.screens.forEach((s, i) => {
    if (s.ending !== undefined) return;
    for (const w of [...s.choices, ...(s.next ?? [])]) for (const x of leavesOf(w.when)) add(flagsAt, x.flag, i);
    for (const c of s.choices) if (c.once === true) add(onceAt, takenKey(s.id, c.id), i);
  });
  for (const r of o.reads ?? []) for (const f of r.flags) { const i = graph.index.get(r.screen); if (i !== undefined) add(flagsAt, f, i); }
  for (const m of o.marks ?? []) { const i = graph.index.get(m.screen); if (i !== undefined) add(onceAt, m.key, i); }
  const flags = g.screens.map((): string[] => []);
  const once = g.screens.map(() => new Set<string>());
  for (const [name, at] of flagsAt) reachedBy(g.screens.length, at, graph.pred).forEach((hit, i) => { if (hit === 1) flags[i]?.push(name); });
  for (const [key, at] of onceAt) reachedBy(g.screens.length, at, graph.pred).forEach((hit, i) => { if (hit === 1) once[i]?.add(key); });
  return { flags, once, onceKeys: new Set(onceAt.keys()) };
}

// A string is quoted, so `true` and "true" are two values and no value runs into the next.
const spell = (v: FlagValue | undefined): string => (typeof v === "string" ? JSON.stringify(v) : String(v));

/** One position as a key: the screen, the flags that still matter, the spent choices that still matter. */
function keyOf(i: number, names: readonly string[], flags: FlagState, taken: Taken): string {
  let k = String(i);
  for (const n of names) k += `,${Object.hasOwn(flags, n) ? spell(flags[n]) : ""}`;
  return taken.size === 0 ? k : `${k}|${[...taken].sort().join("|")}`;
}

/** The spent choices still worth remembering on a screen; the same set when that is all of them. */
function kept(taken: Taken, live: ReadonlySet<string> | undefined): Taken {
  if (taken.size === 0 || live === undefined || live.size === 0) return NONE;
  const next = [...taken].filter((k) => live.has(k));
  return next.length === taken.size ? taken : new Set(next);
}

/** The game without a live run's `l-` screens (./gameWorld.ts withRun): the search answers for what the designer wrote,
 *  and a run is one player's. The same object when there are none, so a game's rules stay cached. */
function authoredOf(g: PlayGame): PlayGame {
  return g.screens.some((s) => LIVE_SCREEN_RE.test(s.id)) ? { ...g, screens: g.screens.filter((s) => !LIVE_SCREEN_RE.test(s.id)) } : g;
}

/**
 * The search in pieces: it yields the states found so far every CHUNK positions, so a server can let other work run
 * (app/_server/mcp/tools/gamesCheck.ts), and returns the answer.
 */
export function* exploring(given: PlayGame, o: ExploreOptions): Generator<number, Exploration> {
  const g = authoredOf(given);
  const graph = gameGraph(g);
  const first = startWalk(g)?.[0];
  if (first === undefined || o.maxStates < 1) return { complete: false, states: 0, stuck: [], unreached: [], neverOffered: [], endings: [] };
  const live = liveOf(g, graph, o);
  const marksOn = (i: number, on: ExploreMark["on"]): readonly ExploreMark[] => (o.marks ?? []).filter((m) => m.on === on && graph.index.get(m.screen) === i);
  const takes = g.screens.map((_, i) => marksOn(i, "take"));
  const arrives = g.screens.map((_, i) => marksOn(i, "arrive"));
  const begun: Taken = kept(new Set((arrives[graph.start] ?? []).filter((m) => m.sets(first)).map((m) => m.key)), live.once[graph.start]);
  const at = (id: string): number => graph.index.get(id) ?? -1;
  const find = (id: string): PlayScreen | undefined => g.screens[at(id)];
  const rules = rulesOf(g);

  // One entry per state. What is needed to go on from it is dropped once it has been followed; how it was reached stays.
  const open: ({ readonly step: Step; readonly taken: Taken } | undefined)[] = [{ step: first, taken: begun }];
  const parent: number[] = [-1];
  const pick: (string | undefined)[] = [undefined];
  const failed = new Set<number>();
  const seen = new Map([[keyOf(graph.start, live.flags[graph.start] ?? [], first.flags, begun), 0]]);
  const watch = o.watch;
  const witness = (screenId: string, n: number): Witness => {
    const out: string[] = [];
    const lost: boolean[] = [];
    for (let k = n; k > 0; k = parent[k] ?? 0) {
      const p = pick[k];
      if (p === undefined) continue;
      out.push(p);
      lost.push(failed.has(k));
    }
    const fails = lost.reverse().flatMap((x, i) => (x ? [i] : []));
    return fails.length === 0 ? { screenId, picks: out.reverse() } : { screenId, picks: out.reverse(), fails };
  };

  watch?.start(witness);
  const reached = new Uint8Array(g.screens.length);
  const stuck = new Map<string, Witness>();
  const endings = new Map<string, Witness>();
  const unopened = g.screens.map((s) => new Set(s.ending === undefined ? s.choices.map((c) => c.id) : []));
  let complete = true;

  search: for (let n = 0; n < open.length; n += 1) {
    if (n > 0 && n % CHUNK === 0) yield open.length;
    const here = open[n];
    open[n] = undefined;
    const i = here === undefined ? -1 : at(here.step.screen);
    const s = g.screens[i];
    if (here === undefined || s === undefined) continue;
    reached[i] = 1;
    if (s.ending !== undefined) {
      if (!endings.has(s.id)) endings.set(s.id, witness(s.id, n));
      watch?.at(n, i, here.step, [], [], here.taken);
      continue;
    }
    const closed = unopened[i];
    if (closed !== undefined && closed.size > 0) for (const c of offered(s, here.step.flags, here.taken)) closed.delete(c.id);
    const steps = stepsFrom(find, here.step, here.taken, rules);
    if (steps.length === 0 && !stuck.has(s.id)) stuck.set(s.id, witness(s.id, n));
    const to: number[] = [];
    for (const step of steps) {
      const j = at(step.screen);
      const took = step.via !== undefined && "choice" in step.via ? step.via.choice : undefined;
      const spent = took === undefined ? undefined : takenKey(s.id, took);
      const ms = (takes[i]?.length ?? 0) + (arrives[j]?.length ?? 0) === 0 ? NO_MARKS : [...(takes[i] ?? []), ...(arrives[j] ?? [])];
      const marked = ms.length === 0 ? NO_KEYS : ms.filter((m) => m.sets(step)).map((m) => m.key);
      const more = spent !== undefined && live.onceKeys.has(spent) ? [spent, ...marked] : marked;
      const taken = kept(more.length === 0 ? here.taken : new Set([...here.taken, ...more]), live.once[j]);
      const key = keyOf(j, live.flags[j] ?? [], step.flags, taken);
      const was = seen.get(key);
      if (was !== undefined) {
        to.push(was);
        continue;
      }
      if (open.length >= o.maxStates) {
        complete = false;
        break search;
      }
      seen.set(key, open.length);
      to.push(open.length);
      if (step.via !== undefined && "roll" in step.via && step.via.roll?.ok === false) failed.add(open.length);
      open.push({ step, taken });
      parent.push(n);
      pick.push(took);
    }
    watch?.at(n, i, here.step, steps, to, here.taken);
  }

  return {
    complete,
    states: open.length,
    stuck: [...stuck.values()],
    unreached: complete ? g.screens.filter((_, i) => reached[i] !== 1).map((s) => s.id) : [],
    neverOffered: complete ? g.screens.flatMap((s, i) => (reached[i] === 1 ? [...(unopened[i] ?? [])].map((c) => takenKey(s.id, c)) : [])) : [],
    endings: [...endings.values()],
  };
}

/** The whole search at once. */
export function exploreGame(g: PlayGame, o: ExploreOptions): Exploration {
  const it = exploring(g, o);
  let r = it.next();
  while (r.done !== true) r = it.next();
  return r.value;
}

/* ── picks played (a saved walk and a pin: ./gameWalk.ts) ──────────────────── */

/** Routes are followed until `done` or until none is left; a loop of routes is given up after GAME_MAX.screens. */
function along(g: PlayGame, w: Walk, done: (screen: PlayScreen, here: Step) => boolean): Walk {
  let at = w;
  for (let k = 0; k < GAME_MAX.screens; k += 1) {
    const here = hereOf(at);
    const s = g.screens.find((x) => x.id === here?.screen);
    if (here === undefined || s === undefined || done(s, here) || routeOf(s, here.flags, takenOn(at)) === undefined) return at;
    const next = follow(g, at);
    if (next === at) return at;
    at = next;
  }
  return at;
}

/** Picks played from the start: the walk, and the pick that was not open where it was due. */
export type Picked = { readonly walk: Walk; readonly closed?: { readonly pick: string; readonly index: number } };

/**
 * Picks played by the player's rules; undefined for a game with no start. Between two picks the routes are followed, which is
 * never a guess: a route is the way on only where no choice is open. After the last one, `to` says how far: "end" follows
 * them while there are any, which is where a Witness stands (a stuck screen and an ending have no route on); a screen id
 * follows them until that screen; undefined stays where the last pick led. A pick whose index is in `fails` (a Witness's)
 * takes its check's fail.
 */
export function playPicks(g: PlayGame, picks: readonly string[], to?: string, fails: readonly number[] = []): Picked | undefined {
  let w = startWalk(g);
  if (w === undefined) return undefined;
  for (const [index, pick] of picks.entries()) {
    const from = along(g, w, () => false);
    const over = g.screens.find((s) => s.id === hereOf(from)?.screen)?.ending !== undefined;
    const next = over ? from : choose(g, from, pick, fails.includes(index) ? { ok: false } : undefined);
    if (next === from) return { walk: from, closed: { pick, index } };
    w = next;
  }
  return { walk: to === undefined ? w : along(g, w, (s) => s.id === to) };
}
