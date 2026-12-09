import type { Screen } from "./game.ts";
import type { ShotCard } from "./gameBank.ts";
import type { Walk } from "./gamePlay.ts";

// THE LIVE WORLD (spark dating-sim WP-0, 2026-12-09; docs/games-engine.md E4, scoped to the `world` mechanic). The
// designer fixes the woman, the world and the beats - authored screens with a `landmark` - and the model writes the
// scenes between them during play: each a `Screen` with an `l-<n>` id that passed the live-screen door, held in a
// LIVE RUN beside the game, never in game.json. A director (`nextLandmark`, `mustLand`) names the next beat and forces
// the route onto it when the beat's scenes run out, so every run reaches a landmark or an ending. The owner may keep a
// good run (`l-` screens become fresh `s-` screens, lib/games/runs.ts).
//
// Pure, no zod: the door is ./gameWorld.schema.ts.

export const LIVE_SCREEN_RE = /^l-[0-9]{1,4}$/;
export const RUN_ID_RE = /^r-[0-9a-z]{6,24}$/;
export const WORLD_MAX = { tone: 200, limit: 120, limits: 8, beat: 8, withinScenes: 6, runScreens: 60, paintsPerRun: 12 } as const;

// Declared in ./game.ts, so the game does not import this file.
export type { GameWorld, Landmark } from "./game.ts";
import type { Landmark } from "./game.ts";

/** A live scene: an ordinary screen with an `l-` id, its shot card for the bank, and the beat it leads to. */
export type LiveScreen = Screen & { readonly shot?: ShotCard };

export type LiveRun = {
  readonly id: string;
  readonly slug: string;
  /** The game's `updatedAt` the run was played on. */
  readonly rev: string;
  readonly at: string;
  readonly screens: readonly LiveScreen[];
  /** A live screen's picture, by bank entry id (./gameBank.ts). */
  readonly pictures: Readonly<Record<string, string>>;
  /** Live draws this run started (capped by the world's `paintsPerRun`). */
  readonly paints: number;
  /** When the owner kept it as written screens. */
  readonly kept?: string;
  /** The trial persona that played it (pipeline/game-trial.mts); absent = a player's run. */
  readonly trial?: string;
};

export type LandmarkAt = { readonly screenId: string } & Landmark;

/** The game's landmarks in beat order. */
export function landmarksOf(screens: readonly Pick<Screen, "id" | "landmark">[]): readonly LandmarkAt[] {
  return screens.flatMap((s) => (s.landmark === undefined ? [] : [{ screenId: s.id, ...s.landmark }])).sort((a, b) => a.beat - b.beat);
}

/** The next beat after the highest one the walk reached; undefined past the last. */
export function nextLandmark(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): LandmarkAt | undefined {
  const marks = landmarksOf(screens);
  const beatOf = new Map(marks.map((m) => [m.screenId, m.beat]));
  let reached = -Infinity;
  for (const st of walk) reached = Math.max(reached, beatOf.get(st.screen) ?? -Infinity);
  return marks.find((m) => m.beat > reached);
}

/** The index of the walk's last step on a landmark screen; -1 when none is. */
function lastLandmarkAt(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): number {
  const marked = new Set(screens.flatMap((s) => (s.landmark === undefined ? [] : [s.id])));
  for (let i = walk.length - 1; i >= 0; i--) if (marked.has(walk[i]?.screen ?? "")) return i;
  return -1;
}

/** Live scenes walked since the last landmark (or the start). */
export function scenesSince(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): number {
  let n = 0;
  for (const st of walk.slice(lastLandmarkAt(screens, walk) + 1)) if (LIVE_SCREEN_RE.test(st.screen)) n += 1;
  return n;
}

/** The director's word: the next scene must be the next landmark (the beat's live scenes ran out). */
export function mustLand(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): boolean {
  const next = nextLandmark(screens, walk);
  return next !== undefined && scenesSince(screens, walk) >= next.withinScenes;
}

/** The beat a "back to" retry returns to: the last landmark on the walk, else the start. */
export function retryFrom(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): string | undefined {
  return walk[lastLandmarkAt(screens, walk)]?.screen ?? walk[0]?.screen;
}

/** The game's screens with a run's live screens beside them, for the player and the reconcile. */
export function withRun<G extends { readonly screens: readonly Screen[] }>(game: G, run: Pick<LiveRun, "screens"> | undefined): G {
  return run === undefined ? game : { ...game, screens: [...game.screens, ...run.screens] };
}
