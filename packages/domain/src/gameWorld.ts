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

/** The world every live scene is written in. */
export type GameWorld = { readonly tone: string; readonly limits: readonly string[] };

/** An authored screen the director routes to: its beat (1..8, in order) and how many live scenes may come before it. */
export type Landmark = { readonly beat: number; readonly withinScenes: number };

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
};

export type LandmarkAt = { readonly screenId: string } & Landmark;

/** The game's landmarks in beat order. */
export function landmarksOf(screens: readonly Pick<Screen, "id" | "landmark">[]): readonly LandmarkAt[] {
  return screens.flatMap((s) => (s.landmark === undefined ? [] : [{ screenId: s.id, ...s.landmark }])).sort((a, b) => a.beat - b.beat);
}

/** The next beat after the highest one the walk reached; undefined past the last. */
export function nextLandmark(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): LandmarkAt | undefined {
  void screens;
  void walk;
  return undefined; // WP-A
}

/** Live scenes walked since the last landmark (or the start). */
export function scenesSince(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): number {
  void screens;
  void walk;
  return 0; // WP-A
}

/** The director's word: the next scene must be the next landmark (the beat's live scenes ran out). */
export function mustLand(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): boolean {
  void screens;
  void walk;
  return false; // WP-A
}

/** The beat a "back to" retry returns to: the last landmark on the walk, else the start. */
export function retryFrom(screens: readonly Pick<Screen, "id" | "landmark">[], walk: Walk): string | undefined {
  void screens;
  void walk;
  return undefined; // WP-A
}

/** The game's screens with a run's live screens beside them, for the player and the reconcile. */
export function withRun<G extends { readonly screens: readonly Screen[] }>(game: G, run: Pick<LiveRun, "screens"> | undefined): G {
  return run === undefined ? game : { ...game, screens: [...game.screens, ...run.screens] };
}
