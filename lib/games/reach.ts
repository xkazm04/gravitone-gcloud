import { setImmediate as breathe } from "node:timers/promises";

import { ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { reaching, reachStop, REACH_RUNS, REACH_STOPS, type ReachShare, type ReachStop } from "@gt/domain/gameReachShare";

import { billedChars } from "../producers/gameLines.ts";
// The search's queue is declared there (globalThis.__gtGameSearches); this module waits in it. Its type alone is needed:
// the queue is made on first use by whichever of the two runs first.
import type {} from "./check.ts";
import { askLines, readGameNow, type AskOptions, type GameAsk } from "./jobs.ts";

// WHERE RANDOM PLAYERS GO, ON A SERVER (tiger S3): @gt/domain/gameReachShare in slices, for the room's lines department,
// its ribbon and the agent's `check`. Twenty thousand plays of The Lantern Quarter are about two seconds of work, so they run
// on request, give the event loop back every SLICE_MS, and the answer is kept per game as it was last written (updatedAt):
// a second read of an unchanged game is free.
//
// ONE AT A TIME, IN THE SEARCH'S LINE. The plays wait on the same queue as the state search (./check.ts searchGame,
// globalThis.__gtGameSearches.last): neither runs beside the other, and a request for the run in progress joins it.
//
// A STOP IS SCREEN IDS. "Voice half of what a player hears" resolves here to the most-seen screens that make that share,
// then asks for the uncovered lines on exactly those screens (./jobs.ts askLines, LineScope `uncovered` with screenIds):
// the receipt, its price, its token and the owner's confirm are the ones any uncovered ask has. The share orders spending;
// it never refuses one. Characters are counted as the receipt bills them (billedChars).

/** The seed every server read plays with, so the room, the agent and a stop read the same plays. */
export const REACH_SEED = 12_345;
const SLICE_MS = 10;

const queue = (): NonNullable<typeof globalThis.__gtGameSearches> => (globalThis.__gtGameSearches ??= { open: new Map(), last: Promise.resolve() });

async function played(g: Game, runs: number, seed: number): Promise<ReachShare> {
  const it = reaching(g, { runs, seed, charsOf: billedChars });
  let since = performance.now();
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
    if (performance.now() - since < SLICE_MS) continue;
    await breathe();
    since = performance.now();
  }
}

/** Kept answers: one per game, the last one written. */
const kept = new Map<string, { readonly key: string; readonly reach: ReachShare }>();
const running = new Map<string, Promise<ReachShare>>();

/** The reach of a game as it is written now; `run` is the plays themselves, for a test to watch. */
export function reachGame(g: Game, o: { readonly runs?: number; readonly seed?: number; readonly run?: typeof played } = {}): Promise<ReachShare> {
  const runs = o.runs ?? REACH_RUNS;
  const seed = o.seed ?? REACH_SEED;
  const key = `${g.slug} ${g.updatedAt} ${runs} ${seed}`;
  const held = kept.get(g.slug);
  if (held?.key === key) return Promise.resolve(held.reach);
  const same = running.get(key);
  if (same !== undefined) return same;
  const d = queue();
  const run = o.run ?? played;
  const mine = d.last
    .then(() => run(g, runs, seed))
    .then((reach) => {
      kept.set(g.slug, { key, reach });
      return reach;
    })
    .finally(() => running.delete(key));
  running.set(key, mine);
  d.last = mine.then(
    () => undefined,
    () => undefined,
  );
  return mine;
}

/** A listening stop as screen ids, read off the game as it is written now. */
export async function reachStopOf(g: Game, of: number): Promise<ReachStop> {
  return reachStop(await reachGame(g), of);
}

/** The uncovered lines on the screens that make `of` of what a random play hears, as one ordinary uncovered receipt. */
export async function askLinesAtStop(slug: string, of: number, o: AskOptions = {}): Promise<Result<GameAsk>> {
  const g = readGameNow(slug);
  if (!g.ok) return g;
  const stop = await reachStopOf(g.value, of);
  return askLines(slug, { kind: "uncovered", screenIds: stop.screenIds }, o);
}

/** What the room and the agent are told: the order and the stops, each screen's share kept to what a reader needs. */
export type ReachRead = {
  readonly updatedAt: string;
  readonly runs: number;
  readonly seed: number;
  readonly seen: number;
  readonly heard: number;
  readonly chars: number;
  readonly stuck: number;
  readonly cut: number;
  readonly screens: readonly { readonly screenId: string; readonly share: number; readonly heard: number; readonly chars: number }[];
  readonly endings: ReachShare["endings"];
  readonly stops: readonly { readonly of: (typeof REACH_STOPS)[number]; readonly screens: number; readonly chars: number }[];
};

const round = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d;

export function reachRead(g: Pick<Game, "updatedAt">, r: ReachShare): ReachRead {
  return {
    updatedAt: g.updatedAt,
    runs: r.runs,
    seed: r.seed,
    seen: round(r.seen, 1),
    heard: Math.round(r.heard),
    chars: r.chars,
    stuck: round(r.stuck, 4),
    cut: round(r.cut, 4),
    screens: r.screens.map((s) => ({ screenId: s.screenId, share: round(s.share, 4), heard: round(s.heard, 1), chars: s.chars })),
    endings: r.endings.map((e) => ({ screenId: e.screenId, share: round(e.share, 4) })),
    stops: REACH_STOPS.map((of) => {
      const s = reachStop(r, of);
      return { of, screens: s.screenIds.length, chars: s.chars };
    }),
  };
}

/** The reach of a game as the room reads it. */
export async function readReach(g: Game): Promise<Result<ReachRead>> {
  return ok(reachRead(g, await reachGame(g)));
}

/** The most screens an agent's `check` is told of, most seen first: enough to say what to voice first. */
export const REACH_BRIEF_SCREENS = 40;

/** The reach as `gt_games check` returns it: a share of random plays, the stops, the endings, the most-seen screens. */
export async function reachBrief(g: Game): Promise<Omit<ReachRead, "screens"> & { readonly of: "random plays"; readonly screens: ReachRead["screens"]; readonly screensCount: number }> {
  const r = reachRead(g, await reachGame(g));
  return { ...r, of: "random plays", screens: r.screens.slice(0, REACH_BRIEF_SCREENS), screensCount: r.screens.length };
}
