import type { Line } from "./game.ts";
import { checkAt, rulesOf, spoken, startWalk, stepsFrom, takenKey, wayOf, type PlayGame, type PlayScreen, type Step } from "./gamePlay.ts";

// WHERE RANDOM PLAYERS GO (tiger S3, games-making P09): seeded random first play-throughs of a game through the engine's own
// step function, read as each screen's share of plays, the characters a play hears, and each ending's share. It orders
// spending - the lines most plays hear, voiced first - and never gates it.
//
// A PLAY-THROUGH, step by step: from where it stands, every way on (./gamePlay.ts stepsFrom) is grouped by the choice or
// route that takes it; one way is picked uniformly; a checked choice (mechanics `checks` on) is then resolved at its own
// odds where the player stands (checkAt), success or fail. A `once` choice taken is spent for the rest of the play. A play
// ends on an ending, on a screen with no way on (stuck, also a roll whose target the game lacks), or after PLAY_STEPS
// steps (cut: a loop the dice never leave).
//
// UNIFORM IS A STAND-IN for real players, who favour the obvious road; the share is labelled as a share of random plays.
// What a play HEARS is every line spoken on it (its `when` holding under the flags on arrival), each line counted once per
// play however often it comes round: a line is voiced once, whatever the revisits.
//
// SEEDED: one PRNG (mulberry32) drawn in a fixed order, so the same game, runs and seed give the same answer.

/** Steps one play may take before it is cut. */
export const PLAY_STEPS = 2_000;
/** The default number of plays: the share then moves by well under a point between seeds. */
export const REACH_RUNS = 20_000;

export type ReachScreen = {
  readonly screenId: string;
  /** Share of plays that saw it, 0..1. */
  readonly share: number;
  /** Its lines' characters, every line. */
  readonly chars: number;
  /** Characters a play hears on it, on average. */
  readonly heard: number;
};

export type ReachShare = {
  readonly runs: number;
  readonly seed: number;
  /** Screens most seen first (ties: more heard, then id); a screen no play saw is listed at share 0. */
  readonly screens: readonly ReachScreen[];
  /** Each ending screen a play finished on, most first; share 0..1. */
  readonly endings: readonly { readonly screenId: string; readonly share: number }[];
  /** Share of plays left with no way on, and cut at PLAY_STEPS. */
  readonly stuck: number;
  readonly cut: number;
  /** Per play, on average: screens seen and characters heard. */
  readonly seen: number;
  readonly heard: number;
  /** Every line's characters in the game. */
  readonly chars: number;
};

export type ReachOptions = {
  readonly runs?: number;
  readonly seed?: number;
  /** A line's characters; the server passes the billed count, so a stop and its receipt count alike. */
  readonly charsOf?: (l: Line) => number;
};

export type ReachGame = Omit<PlayGame, "screens"> & { readonly screens: readonly (PlayScreen & { readonly lines: readonly Line[] })[] };

/** A seeded PRNG in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const textChars = (l: Line): number => [...l.text].length;

/** The share of random first play-throughs that see each screen and finish on each ending. */
export function reachOf(g: ReachGame, o: ReachOptions = {}): ReachShare {
  const it = reaching(g, o);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** reachOf a play at a time: it yields after each play, so a server can give its event loop back between them. */
export function* reaching(g: ReachGame, o: ReachOptions = {}): Generator<undefined, ReachShare, undefined> {
  const runs = Math.max(1, Math.floor(o.runs ?? REACH_RUNS));
  const seed = Math.floor(o.seed ?? 1) >>> 0;
  const charsOf = o.charsOf ?? textChars;
  const byId = new Map(g.screens.map((s) => [s.id, s]));
  const find = (id: string): PlayScreen | undefined => byId.get(id);
  const rules = rulesOf(g);
  const once = new Set(g.screens.flatMap((s) => s.choices.filter((c) => c.once === true).map((c) => takenKey(s.id, c.id))));
  const lineChars = new Map(g.screens.map((s) => [s.id, s.lines.map((l) => charsOf(l))]));
  const saw = new Map<string, number>();
  const heardOn = new Map<string, number>();
  const ended = new Map<string, number>();
  let stuck = 0;
  let cut = 0;
  let seenAll = 0;
  let heardAll = 0;
  const rand = mulberry32(seed);
  const first = startWalk(g)?.[0];

  for (let run = 0; first !== undefined && run < runs; run += 1) {
    const seen = new Set<string>();
    const heard = new Set<string>();
    const taken = new Set<string>();
    const hear = (st: Step): void => {
      seen.add(st.screen);
      const s = byId.get(st.screen);
      if (s === undefined) return;
      const counts = lineChars.get(s.id) ?? [];
      for (const l of spoken(s.lines, st.flags)) {
        const key = `${s.id}/${l.id}`;
        if (heard.has(key)) continue;
        heard.add(key);
        const n = counts[s.lines.indexOf(l)] ?? 0;
        heardOn.set(s.id, (heardOn.get(s.id) ?? 0) + n);
        heardAll += n;
      }
    };
    let here: Step = first;
    hear(here);
    let end: "ending" | "stuck" | "cut" = "cut";
    for (let n = 0; n < PLAY_STEPS; n += 1) {
      const s = byId.get(here.screen);
      if (s?.ending !== undefined) {
        end = "ending";
        break;
      }
      const steps = stepsFrom(find, here, taken, rules);
      // The ways on, in the screen's order; a checked choice's success and fail are one way.
      const ways = [...new Set(steps.map((st) => wayOf(st) ?? ""))];
      const pick = ways[Math.floor(rand() * ways.length)];
      if (s === undefined || pick === undefined) {
        end = "stuck";
        break;
      }
      const choice = s.choices.find((c) => c.id === pick);
      const odds = rules.checks && choice !== undefined ? checkAt(g, choice, here.flags) : undefined;
      const ok = odds === undefined ? true : rand() < odds.chance;
      const next = steps.find((st) => wayOf(st) === pick && (odds === undefined || st.via === undefined || !("choice" in st.via) || st.via.roll?.ok === ok));
      if (next === undefined) {
        end = "stuck";
        break;
      }
      if (choice !== undefined && once.has(takenKey(s.id, choice.id))) taken.add(takenKey(s.id, choice.id));
      here = next;
      hear(here);
    }
    if (end === "ending") ended.set(here.screen, (ended.get(here.screen) ?? 0) + 1);
    else if (end === "stuck") stuck += 1;
    else cut += 1;
    for (const id of seen) saw.set(id, (saw.get(id) ?? 0) + 1);
    seenAll += seen.size;
    yield;
  }

  const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
  const screens = g.screens
    .map((s): ReachScreen => ({ screenId: s.id, share: (saw.get(s.id) ?? 0) / runs, chars: sum(lineChars.get(s.id) ?? []), heard: (heardOn.get(s.id) ?? 0) / runs }))
    .sort((a, b) => b.share - a.share || b.heard - a.heard || (a.screenId < b.screenId ? -1 : a.screenId > b.screenId ? 1 : 0));
  const endings = [...ended].map(([screenId, n]) => ({ screenId, share: n / runs })).sort((a, b) => b.share - a.share || (a.screenId < b.screenId ? -1 : 1));
  return { runs, seed, screens, endings, stuck: stuck / runs, cut: cut / runs, seen: seenAll / runs, heard: heardAll / runs, chars: sum(screens.map((s) => s.chars)) };
}

/** A point on the listening curve: the fewest screens, most seen first, whose lines make `of` of what a play hears. */
export type ReachStop = { readonly of: number; readonly screenIds: readonly string[]; readonly chars: number; readonly heard: number };

/** The most-seen screens that together make at least `of` (0..1) of the characters a play hears on average. */
export function reachStop(sh: ReachShare, of: number): ReachStop {
  const want = sh.heard * Math.min(1, Math.max(0, of));
  const screenIds: string[] = [];
  let chars = 0;
  let heard = 0;
  for (const s of sh.screens) {
    if (heard >= want - 1e-9 && screenIds.length > 0) break;
    if (s.share === 0) break;
    screenIds.push(s.screenId);
    chars += s.chars;
    heard += s.heard;
  }
  return { of, screenIds, chars, heard };
}

/** The listening stops the room offers. */
export const REACH_STOPS = [0.5, 0.75, 0.9] as const;
