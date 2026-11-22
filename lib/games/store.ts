import path from "node:path";

import type { Game, Screen } from "@gt/domain/game";
import type { Finding } from "@gt/domain/gameValidate";

import { outPath } from "../fixtures/roots.ts";
import { FoundryError } from "../foundry/runStore.ts";

// THE GAMES' STORE (spark games): one folder per game, `<root>/<slug>/game.json`, as reels keep theirs. Every write
// passes the door (@gt/domain/game.schema) and comes back with the validator's findings - a graph that parses can
// still be unplayable, and the writer is told so, never refused for it. Media (sheets, plates, screen variants,
// line takes) live in the kernel blob store; game.json holds their shas.
//
// WP0 STUBS: signatures are the contract; WP1 fills the bodies.

/** The games in this process's universe: GAMES_STORE_DIR, else `<out>/games`. Read per call. */
export function gamesRoot(): string {
  const o = process.env["GAMES_STORE_DIR"]?.trim();
  return o ? path.resolve(o) : outPath("games");
}

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
export const isGameSlug = (x: string): boolean => SLUG_RE.test(x);

export function gameDir(slug: string): string {
  if (!isGameSlug(slug)) throw new FoundryError("That is not a game.", 404);
  return path.join(gamesRoot(), slug);
}

export type GameSummary = {
  readonly slug: string;
  readonly title: string;
  readonly screens: number;
  readonly updatedAt: string;
};

export type Saved = { readonly game: Game; readonly findings: readonly Finding[] };

/** Every game folder holding a readable game.json, newest first. */
export async function listGames(): Promise<readonly GameSummary[]> {
  throw new FoundryError("listGames: WP1 has not landed.", 501);
}

/** The game, or a 404 FoundryError. */
export async function readGame(_slug: string): Promise<Game> {
  throw new FoundryError("readGame: WP1 has not landed.", 501);
}

/** Creates the folder and a game at the `concepts` stage; refuses a slug that exists. */
export async function createGame(_slug: string, _title: string): Promise<Saved> {
  throw new FoundryError("createGame: WP1 has not landed.", 501);
}

/** Replaces the whole game through the door (atomic tmp + rename, under the game's lock); stamps updatedAt. */
export async function writeGame(_game: unknown): Promise<Saved> {
  throw new FoundryError("writeGame: WP1 has not landed.", 501);
}

/** Inserts or replaces screens by id through the door, under the game's lock. */
export async function patchScreens(_slug: string, _screens: readonly unknown[]): Promise<Saved> {
  throw new FoundryError("patchScreens: WP1 has not landed.", 501);
}

export type { Screen };
