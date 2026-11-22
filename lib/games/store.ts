import { mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";

import type { Game, Screen } from "@gt/domain/game";
import { parseGame, parseScreen } from "@gt/domain/game.schema";
import { validateGame, type Finding } from "@gt/domain/gameValidate";

import { outPath } from "../fixtures/roots.ts";
import { FoundryError, readJson, writeJsonAtomic } from "../foundry/runStore.ts";
import { withRunLock } from "../foundry/verdictLog.ts";

// THE GAMES' STORE (spark games): one folder per game, `<root>/<slug>/game.json`, as reels keep theirs. Every write
// passes the door (@gt/domain/game.schema) and comes back with the validator's findings - a graph that parses can
// still be unplayable, and the writer is told so, never refused for it. Media (sheets, plates, screen variants,
// line takes) live in the kernel blob store; game.json holds their shas.
//
// Every write holds the game's lock (lib/foundry/verdictLog.ts withRunLock: an in-process queue per folder plus
// a lock file, so two patches at once are applied one after the other and neither is lost). A game.json that no
// longer passes the door reads as a 422 carrying the door's sentence verbatim; `listGames` skips it and says so
// on the server log (a summary row with an error would widen the contract).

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

const GAME_FILE = "game.json";
const gameFile = (slug: string): string => path.join(gameDir(slug), GAME_FILE);
const now = (): string => new Date().toISOString();

/** The door's verdict on a game, as the game or a 422 carrying the door's sentence. */
function door(input: unknown): Game {
  const r = parseGame(input);
  if (!r.ok) throw new FoundryError(r.error.message, 422);
  return r.value;
}

const exists = (file: string): Promise<boolean> => stat(file).then(() => true, () => false);

/** Every game folder holding a readable game.json, newest first. */
export async function listGames(): Promise<readonly GameSummary[]> {
  const names = await readdir(gamesRoot()).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [] as string[];
    throw e;
  });
  const rows = await Promise.all(
    names.filter(isGameSlug).map(async (slug): Promise<GameSummary | undefined> => {
      if (!(await exists(path.join(gameDir(slug), GAME_FILE)))) return undefined;
      try {
        const g = await readGame(slug);
        return { slug: g.slug, title: g.title, screens: g.screens.length, updatedAt: g.updatedAt };
      } catch (e) {
        console.warn(`[games] ${slug}: game.json is unreadable and is left out of the list - ${e instanceof Error ? e.message : String(e)}`);
        return undefined;
      }
    }),
  );
  return rows
    .filter((r): r is GameSummary => r !== undefined)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.slug.localeCompare(b.slug)));
}

/** The game, or a 404 FoundryError. */
export async function readGame(slug: string): Promise<Game> {
  let raw: unknown;
  try {
    raw = await readJson<unknown>(gameFile(slug));
  } catch (e) {
    if (e instanceof SyntaxError) throw new FoundryError(`${slug}/game.json is not valid JSON: ${e.message}`, 422);
    throw e;
  }
  if (raw === null) throw new FoundryError(`There is no game \`${slug}\`.`, 404);
  const g = door(raw);
  if (g.slug !== slug) throw new FoundryError(`${slug}/game.json names the game \`${g.slug}\`.`, 422);
  return g;
}

async function save(g: Game): Promise<Saved> {
  await writeJsonAtomic(gameFile(g.slug), g);
  return { game: g, findings: validateGame(g) };
}

/** Creates the folder and a game at the `concepts` stage; refuses a slug that exists. */
export async function createGame(slug: string, title: string): Promise<Saved> {
  if (!isGameSlug(slug)) throw new FoundryError(`\`${slug}\` is not a game slug.`, 422);
  const at = now();
  const g = door({ slug, title, concepts: [], flags: [], roles: [], locations: [], screens: [], createdAt: at, updatedAt: at });
  const dir = gameDir(slug);
  await mkdir(dir, { recursive: true });
  return withRunLock(dir, async () => {
    if (await exists(gameFile(slug))) throw new FoundryError(`The game \`${slug}\` already exists.`, 409);
    return save(g);
  });
}

/** Replaces the whole game through the door (atomic tmp + rename, under the game's lock); stamps updatedAt. */
export async function writeGame(game: unknown): Promise<Saved> {
  const g = door(game);
  return withRunLock(gameDir(g.slug), async () => {
    if (!(await exists(gameFile(g.slug)))) throw new FoundryError(`There is no game \`${g.slug}\`.`, 404);
    return save({ ...g, updatedAt: now() });
  });
}

/** Inserts or replaces screens by id through the door, under the game's lock. */
export async function patchScreens(slug: string, screens: readonly unknown[]): Promise<Saved> {
  const incoming = screens.map((raw) => {
    const r = parseScreen(raw);
    if (!r.ok) throw new FoundryError(r.error.message, 422);
    return r.value;
  });
  return withRunLock(gameDir(slug), async () => {
    const g = await readGame(slug);
    const next: Screen[] = [...g.screens];
    const at = new Map(next.map((s, i) => [s.id, i]));
    for (const s of incoming) {
      const i = at.get(s.id);
      if (i === undefined) {
        at.set(s.id, next.length);
        next.push(s);
      } else next[i] = s;
    }
    return save(door({ ...g, screens: next, updatedAt: now() }));
  });
}

export type { Screen };
