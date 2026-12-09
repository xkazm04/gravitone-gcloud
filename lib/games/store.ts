import { mkdir, readdir, stat } from "node:fs/promises";
import path from "node:path";

import { err, isAppError, ok, type AppErrorCode, type Result } from "@gt/domain/errors";
import type { Game, Screen } from "@gt/domain/game";
import { parseGame, parseScreen } from "@gt/domain/game.schema";
import { holdOwned } from "@gt/domain/gameOwned";
import type { RevBy } from "@gt/domain/gameRevision";
import { validateGame, type Finding } from "@gt/domain/gameValidate";

import { outPath } from "../fixtures/roots.ts";
import { afterWrite } from "../knowhow/hook.ts";
import { FoundryError, readJson, writeJsonAtomic } from "../foundry/runStore.ts";
import { withRunLock } from "../foundry/verdictLog.ts";
import { appendCreated, appendRevision } from "./history.ts";
import { readOwned, writeOwned } from "./owned.ts";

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

export type Saved = {
  readonly game: Game;
  readonly findings: readonly Finding[];
  /** Staging the owner decided that this write would have moved: each was put back (@gt/domain/gameOwned). */
  readonly back?: readonly string[];
};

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

/** Another device owns a read-only game (the know-how import writes it); no agent or producer write lands on it. */
function refuseReadOnly(g: Game): void {
  if (g.readOnly !== undefined) throw new FoundryError(`${g.slug} is read-only here: the device ${g.readOnly.ownerName ?? g.readOnly.owner} owns it.`, 409);
}

/**
 * The next game with every screen id it drops, and every one dropped before, in `retired`: a save may still name a
 * removed screen, and a new one under its id would be another place. The store keeps the list, so a caller that leaves
 * it out, or writes a game it read long ago, shortens nothing.
 */
function retiring(was: Game, next: Game): Game {
  const held = new Set(next.screens.map((s) => s.id));
  const gone = was.screens.filter((s) => !held.has(s.id)).map((s) => s.id);
  const retired = [...new Set([...(was.retired ?? []), ...(next.retired ?? []), ...gone])];
  return retired.length === 0 ? next : { ...next, retired };
}

/** The marks a write makes and lifts: the owner's staging acts alone (./staging.ts). */
export type OwnedChange = { readonly mark?: readonly string[]; readonly lift?: readonly string[] };
/** The marks a caller handed in, asked now when they were given as a function (a write that adds its own marks after `fn`). */
export const handedOwn = (own: MutateOptions["own"]): OwnedChange => (typeof own === "function" ? own() : (own ?? {}));

/**
 * EVERY WRITE OF A GAME THAT EXISTS ENDS HERE, under its lock: removed ids retired, the owner's staging held, the door, the
 * file, and the row of its history (./history.ts: who, and the before-image of what moved). The owner's marks hold against
 * every writer by default - the agent's write, a branch kept, a landing - and only the act that moves a field names it.
 * Marks are written first: a crash in between leaves a mark on the value as it was.
 */
async function commit(was: Game, next: Game, updatedAt: string, own: OwnedChange = {}, by?: RevBy): Promise<Saved> {
  const dir = gameDir(was.slug);
  const before = await readOwned(dir);
  const moving = new Set([...(own.mark ?? []), ...(own.lift ?? [])]);
  const held = holdOwned(was, retiring(was, next), before.filter((k) => !moving.has(k)));
  const g = door({ ...held.game, updatedAt });
  const marks = [...held.marks, ...(own.mark ?? [])];
  if (marks.length !== before.length || marks.some((k) => !before.includes(k))) await writeOwned(dir, marks);
  const saved = await save(g);
  const added = marks.filter((k) => !before.includes(k));
  const dropped = before.filter((k) => !marks.includes(k));
  const marked = { ...(added.length === 0 ? {} : { added }), ...(dropped.length === 0 ? {} : { dropped }) };
  // The game is written; a history that will not take the row is said on the server log, and a revert refuses until
  // the file reads again (./history.ts).
  await appendRevision(dir, was, g, { before: validateGame(was).length, after: saved.findings.length }, by, marked).catch((e: unknown) => {
    console.warn(`[games] ${was.slug}: the write landed, its history row did not - ${e instanceof Error ? e.message : String(e)}`);
  });
  return held.back.length === 0 ? saved : { ...saved, back: held.back };
}

/** The staging fields the owner decided on a game this device owns. */
export const ownedOf = (g: Game): Promise<readonly string[]> => (g.readOnly === undefined ? readOwned(gameDir(g.slug)) : Promise.resolve([]));

async function save(g: Game): Promise<Saved> {
  await writeJsonAtomic(gameFile(g.slug), g);
  // The know-how projection exports a game this device owns (lib/knowhow/hook.ts never throws); a read-only one is
  // another device's, and its export is that device's.
  if (g.readOnly === undefined) afterWrite("game", g.slug);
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

/** Who a write is, for its history row (@gt/domain/gameRevision RevBy). */
export type WriteOptions = { readonly by?: RevBy };

/** Replaces the whole game through the door (atomic tmp + rename, under the game's lock); stamps updatedAt. */
export async function writeGame(game: unknown, o: WriteOptions = {}): Promise<Saved> {
  const g = door(game);
  return withRunLock(gameDir(g.slug), async () => {
    if (!(await exists(gameFile(g.slug)))) throw new FoundryError(`There is no game \`${g.slug}\`.`, 404);
    const was = await readGame(g.slug);
    refuseReadOnly(was);
    return commit(was, g, now(), {}, o.by);
  });
}

/** Inserts or replaces screens by id through the door, under the game's lock. */
export async function patchScreens(slug: string, screens: readonly unknown[], o: WriteOptions = {}): Promise<Saved> {
  const incoming = screens.map((raw) => {
    const r = parseScreen(raw);
    if (!r.ok) throw new FoundryError(r.error.message, 422);
    return r.value;
  });
  return withRunLock(gameDir(slug), async () => {
    const g = await readGame(slug);
    refuseReadOnly(g);
    const next: Screen[] = [...g.screens];
    const at = new Map(next.map((s, i) => [s.id, i]));
    for (const s of incoming) {
      const i = at.get(s.id);
      if (i === undefined) {
        at.set(s.id, next.length);
        next.push(s);
      } else next[i] = s;
    }
    return commit(g, { ...g, screens: next }, now(), {}, o.by);
  });
}

/* ── The owner's read-modify-write ────────────────────────────────────────── */

export type MutateOptions = {
  /** The `updatedAt` the caller read; a game that has moved on since is a conflict, and nothing is written. */
  readonly expectUpdatedAt?: string;
  /** The marks this write makes and lifts; a function is asked after `fn`, for a change that reads the game first (a revert). */
  readonly own?: OwnedChange | (() => OwnedChange);
  /** Who writes, kept on the write's history row: the owner's act, the agent's op, a job's landing, an import. */
  readonly by?: RevBy;
};

/** A FoundryError's status as the error taxonomy's code. */
const codeOf = (status: number): AppErrorCode => (status === 404 ? "not-found" : status === 409 ? "conflict" : status === 503 ? "unavailable" : status === 422 || status === 400 ? "invalid" : "internal");

function asResult(e: unknown): Result<never> {
  if (e instanceof FoundryError) return err(codeOf(e.status), e.message);
  if (isAppError(e)) return err(e.code, e.message);
  throw e;
}

/** A stamp strictly after `prev`, so two writes in one millisecond still read as two versions to a compare-and-swap. */
function stampAfter(prev: string): string {
  const t = Date.now();
  const p = Date.parse(prev);
  return new Date(Number.isFinite(p) && p >= t ? p + 1 : t).toISOString();
}

/**
 * THE OWNER'S ACTS' ONE WRITE: read, change, check, write, all under the game's lock, so no write lands between the read
 * and the write. `fn` gets the game as it is now and answers the next one (or a refusal, written nowhere). Refused: a
 * read-only game (another device owns it), a stale `expectUpdatedAt` ("conflict"), a result the door refuses
 * ("invalid", the door's sentence), a change of slug or createdAt. The answer carries the validator's findings. `fn` may
 * read what lives beside the game (its history, ./revisions.ts) and is awaited inside the lock.
 */
export async function mutateGame(slug: string, fn: (g: Game) => Result<Game> | Promise<Result<Game>>, o: MutateOptions = {}): Promise<Result<Saved>> {
  if (!isGameSlug(slug)) return err("not-found", `\`${slug.slice(0, 64)}\` is not a game`);
  try {
    return await withRunLock(gameDir(slug), async (): Promise<Result<Saved>> => {
      const g = await readGame(slug);
      if (g.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${g.readOnly.owner} owns it`);
      if (o.expectUpdatedAt !== undefined && o.expectUpdatedAt !== g.updatedAt) return err("conflict", `${slug} changed at ${g.updatedAt}, after the ${o.expectUpdatedAt} this edit was made against`);
      const next = await fn(g);
      if (!next.ok) return next;
      if (next.value.slug !== g.slug || next.value.createdAt !== g.createdAt) return err("refused", `${slug}: an act changes neither the slug nor createdAt`);
      return ok(await commit(g, next.value, stampAfter(g.updatedAt), typeof o.own === "function" ? o.own() : o.own, o.by));
    });
  } catch (e) {
    return asResult(e);
  }
}

/**
 * A FILE BROUGHT IN (pipeline/game-import.mts): the game it holds passes the door and lands as one `import` row, with a
 * fresh stamp - a hand-edited copy keeps the stamp it was copied with, and the room and the search tell games apart by
 * it. Into a game the store holds it is one mutateGame (its createdAt kept, removed ids retired, the owner's staging
 * held); a game the store does not hold comes in whole as its first row.
 */
export async function importGame(raw: unknown, o: { readonly by?: RevBy } = {}): Promise<Result<Saved>> {
  const by: RevBy = o.by ?? { kind: "import", act: "file" };
  let g: Game;
  try {
    g = door(raw);
  } catch (e) {
    return asResult(e);
  }
  if (await exists(gameFile(g.slug))) return mutateGame(g.slug, (was) => ok({ ...g, createdAt: was.createdAt, updatedAt: was.updatedAt }), { by });
  try {
    const dir = gameDir(g.slug);
    await mkdir(dir, { recursive: true });
    return await withRunLock(dir, async (): Promise<Result<Saved>> => {
      if (await exists(gameFile(g.slug))) return err("conflict", `${g.slug} came into the store while this import was read; import again`);
      const saved = await save(door({ ...g, updatedAt: now() }));
      await appendCreated(dir, saved.game, saved.findings.length, by);
      return ok(saved);
    });
  } catch (e) {
    return asResult(e);
  }
}

export type { Screen };
