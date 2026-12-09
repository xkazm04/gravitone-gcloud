import { leavesOf, type FlagState, type FlagValue } from "./gameExpr.ts";
import { rulesOf, startWalk, stepsFrom, takenKey, type PlayGame, type PlayScreen, type ShortestPath, type Step, type Taken } from "./gamePlay.ts";
import { gameGraph, walk as reachedBy } from "./gameValidate.graph.ts";

// THE WAY TO ONE SCREEN (spark game-engine WP-B2): the fewest steps a player can take from the start to a screen, with the
// flags they arrive with, so "play from here" stands where a player could stand.
//
// ./gamePlay.ts flagsOnShortestPath keys a position on EVERY flag and gives up at 50,000 positions. Flags nothing reads again
// split one position into thousands: The Lantern Quarter holds 50,000 of them 53 steps in, and six of its eight endings
// stand 69 to 87 screens deep, so those answered null and the play began on flags no player can hold.
//
// Here a position is the screen and what can still bar the way to THIS screen: a flag counts where a condition lies ahead
// on some road to it, a spent `once` choice where its screen does. Screens with no road there are never entered. That is
// the reduction of ./gameExplore.ts, asked of one screen instead of all. Two positions it takes for one differ only in
// flags no gate ahead reads, so the steps on are the same; the walk answered carries every flag as that walk wrote it.
// With mechanics `checks` on, a check's fail is a road like any other (stepsFrom yields it), and the walk answered keeps
// `roll.ok` on the step that took it.

/** Positions held before the search gives up: a counter on a loop has no bound of its own. */
export const REACH_STATES = 1_000_000;

const NONE: Taken = new Set();
const spell = (v: FlagValue | undefined): string => (typeof v === "string" ? JSON.stringify(v) : String(v));

/** Per screen on a road to the goal, what a gate ahead can read: flag names, and `once` choices by takenKey. */
type Ahead = { readonly flags: readonly (readonly string[])[]; readonly once: readonly (readonly string[])[] };

function aheadOf(g: PlayGame, pred: readonly (readonly number[])[], onRoad: Uint8Array, index: ReadonlyMap<string, number>, checks: boolean): Ahead {
  const flagsAt = new Map<string, Set<number>>();
  const onceAt = new Map<string, Set<number>>();
  const add = (m: Map<string, Set<number>>, k: string, i: number): void => void (m.get(k) ?? m.set(k, new Set()).get(k))?.add(i);
  g.screens.forEach((s, i) => {
    if (onRoad[i] !== 1 || s.ending !== undefined) return;
    // A choice that leads off the road still matters where a route does: an open one keeps the route shut.
    const routed = (s.next ?? []).some((r) => onRoad[index.get(r.to) ?? -1] === 1);
    const road = (to: string | undefined): boolean => to !== undefined && onRoad[index.get(to) ?? -1] === 1;
    const fails = new Set(checks ? s.choices.flatMap((c) => (road(c.check?.fail.to) ? [c.id] : [])) : []);
    for (const w of [...s.choices, ...(s.next ?? [])]) {
      if (!routed && !road(w.to) && !fails.has(w.id)) continue;
      for (const x of leavesOf(w.when)) add(flagsAt, x.flag, i);
      if ("once" in w && w.once === true) add(onceAt, takenKey(s.id, w.id), i);
    }
  });
  const roads = pred.map((from, i) => (onRoad[i] === 1 ? from.filter((j) => onRoad[j] === 1) : []));
  const spread = (m: ReadonlyMap<string, ReadonlySet<number>>): readonly (readonly string[])[] => {
    const out = g.screens.map((): string[] => []);
    for (const [k, at] of m) reachedBy(g.screens.length, [...at], roads).forEach((hit, i) => { if (hit === 1) out[i]?.push(k); });
    return out;
  };
  return { flags: spread(flagsAt), once: spread(onceAt) };
}

function keyOf(i: number, a: Ahead, flags: FlagState, taken: Taken): string {
  let k = String(i);
  for (const n of a.flags[i] ?? []) k += `,${Object.hasOwn(flags, n) ? spell(flags[n]) : ""}`;
  for (const n of a.once[i] ?? []) if (taken.has(n)) k += `|${n}`;
  return k;
}

/** Screens left to the goal at the least, gates ignored. */
function stepsLeft(n: number, goal: number, pred: readonly (readonly number[])[]): readonly number[] {
  const left = new Array<number>(n).fill(0);
  const seen = new Set([goal]);
  // A set is walked in the order it grows, which is breadth first.
  for (const i of seen)
    for (const j of pred[i] ?? []) {
      if (seen.has(j)) continue;
      left[j] = (left[i] ?? 0) + 1;
      seen.add(j);
    }
  return left;
}

/**
 * The fewest steps to `screenId` that a player can take. Null for a game with no start, a screen it lacks, one no
 * play-through reaches, or a search past `maxStates` that had not arrived.
 *
 * Positions are followed by steps taken plus steps left at the least, the newest first among equals, so the search runs
 * down a road instead of filling the whole story level by level; the least left never overstates, so the first arrival
 * is still the shortest.
 */
export function reachTo(g: PlayGame, screenId: string, maxStates: number = REACH_STATES): ShortestPath | null {
  const graph = gameGraph(g);
  const first = startWalk(g)?.[0];
  const goal = graph.index.get(screenId);
  if (first === undefined || goal === undefined) return null;
  const onRoad = reachedBy(g.screens.length, [goal], graph.pred);
  if (onRoad[graph.start] !== 1) return null;
  const rules = rulesOf(g);
  const ahead = aheadOf(g, graph.pred, onRoad, graph.index, rules.checks);
  const left = stepsLeft(g.screens.length, goal, graph.pred);
  const at = (id: string): number => graph.index.get(id) ?? -1;
  const find = (id: string): PlayScreen | undefined => g.screens[at(id)];

  type Node = { readonly step: Step; readonly taken: Taken; readonly depth: number; readonly key: string; readonly from?: Node };
  const start: Node = { step: first, taken: NONE, depth: 0, key: keyOf(graph.start, ahead, first.flags, NONE) };
  const best = new Map([[start.key, 0]]);
  // By steps taken plus steps left: what a step adds is never less than nothing, so the list is read once, upward.
  const open: Node[][] = [];
  open[left[graph.start] ?? 0] = [start];
  for (let f = 0; f < open.length; f += 1) {
    const row = open[f];
    for (let here = row?.pop(); here !== undefined; here = row?.pop()) {
      if (best.get(here.key) !== here.depth) continue;
      const i = at(here.step.screen);
      if (i === goal) {
        const path: Step[] = [];
        for (let n: Node | undefined = here; n !== undefined; n = n.from) path.push(n.step);
        return { path: path.reverse(), flags: here.step.flags };
      }
      const depth = here.depth + 1;
      for (const step of stepsFrom(find, here.step, here.taken, rules)) {
        const j = at(step.screen);
        if (onRoad[j] !== 1) continue;
        const took = step.via !== undefined && "choice" in step.via ? takenKey(here.step.screen, step.via.choice) : undefined;
        const taken = took !== undefined && (ahead.once[i] ?? []).includes(took) ? new Set([...here.taken, took]) : here.taken;
        const key = keyOf(j, ahead, step.flags, taken);
        const was = best.get(key);
        if (was !== undefined && was <= depth) continue;
        if (was === undefined && best.size >= maxStates) return null;
        best.set(key, depth);
        (open[depth + (left[j] ?? 0)] ??= []).push({ step, taken, depth, key, from: here });
      }
    }
  }
  return null;
}
