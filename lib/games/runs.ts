import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Choice, Game, Route, Screen } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { LIVE_SCREEN_RE, RUN_ID_RE, type LiveRun } from "@gt/domain/gameWorld";
import { parseLiveRun } from "@gt/domain/gameWorld.schema";

import { gameDir, isGameSlug } from "./store.ts";

// A GAME'S LIVE RUNS (spark dating-sim WP-B): `<GAMES_STORE_DIR>/<slug>/runs/<id>.json`, each through the run door
// (@gt/domain/gameWorld.schema parseLiveRun), written atomically. Keeping a run (an owner act, WP-E calls it) turns its `l-`
// screens into fresh `s-` screens of the game (never a reused or retired id) joined where the run left the written graph.
//
// Synchronous, as lib/games/jobs.ts reads game.json: a run is one small file, read and written by one owner's play. The
// write is write-then-rename as lib/foundry/runStore.ts writeJsonAtomic does it (a unique tmp name per call), here with
// node's sync calls so the contract's `Result` (not a Promise) holds. A run is not under the game's lock: game.json is
// never touched here, and `keptGame` returns the game for the caller to write through the store's door.

const RUNS = "runs";
let counter = 0;

/** The runs folder of a game, or why not. */
function runsDir(slug: string): Result<string> {
  if (!isGameSlug(slug)) return err("not-found", `${slug.slice(0, 64)} is not a game`);
  return ok(path.join(gameDir(slug), RUNS));
}

/** A new run id: `r-` + the time in base 36 + four random base-36 characters. */
export function newRunId(now: number = Date.now()): string {
  const tail = Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, "0");
  return `r-${now.toString(36)}${tail}`;
}

export function readRun(slug: string, runId: string): Result<LiveRun> {
  if (!RUN_ID_RE.test(runId)) return err("invalid", `${runId.slice(0, 40)} is not a run id`);
  const dir = runsDir(slug);
  if (!dir.ok) return dir;
  let raw: string;
  try {
    raw = readFileSync(path.join(dir.value, `${runId}.json`), "utf8");
  } catch {
    return err("not-found", `${slug} has no run ${runId}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err("invalid", `${slug}/runs/${runId}.json is not JSON`);
  }
  const run = parseLiveRun(json);
  if (!run.ok) return run;
  if (run.value.slug !== slug || run.value.id !== runId) return err("invalid", `${slug}/runs/${runId}.json names the run ${run.value.slug}/${run.value.id}`);
  return run;
}

export function writeRun(run: LiveRun): Result<LiveRun> {
  const door = parseLiveRun(run);
  if (!door.ok) return door;
  const dir = runsDir(run.slug);
  if (!dir.ok) return dir;
  const file = path.join(dir.value, `${run.id}.json`);
  const tmp = `${file}.${process.pid}.${++counter}.${Date.now()}.tmp`;
  try {
    mkdirSync(dir.value, { recursive: true });
    writeFileSync(tmp, JSON.stringify(door.value, null, 2), "utf8");
    renameSync(tmp, file);
  } catch (e) {
    return err("unavailable", `the run ${run.id} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
  return door;
}

/** Every readable run of a game, newest first; an unreadable file is left out and said on the server log. */
export function listRuns(slug: string): Result<readonly LiveRun[]> {
  const dir = runsDir(slug);
  if (!dir.ok) return dir;
  let names: string[];
  try {
    names = readdirSync(dir.value);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return ok([]);
    return err("unavailable", `the runs of ${slug} could not be listed: ${e instanceof Error ? e.message : String(e)}`);
  }
  const runs = names.flatMap((name) => {
    const id = name.endsWith(".json") ? name.slice(0, -5) : "";
    if (!RUN_ID_RE.test(id)) return [];
    const r = readRun(slug, id);
    if (!r.ok) console.warn(`[games] ${slug}: run ${id} is unreadable and is left out - ${r.error.message}`);
    return r.ok ? [r.value] : [];
  });
  return ok(runs.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : b.id.localeCompare(a.id))));
}

const sNumber = (id: string): number => (/^s-([0-9]{1,5})$/.exec(id) === null ? 0 : Number(id.slice(2)));

/**
 * The game with the run's screens written in as `s-` screens; the caller writes it through the store. Each `l-` screen
 * gets the next number above every `s-` id the game holds or retired, in the run's order; every `to` naming a kept `l-`
 * screen is rewired; a way to an `l-` screen the run never wrote (the last scene's road on, unwalked) is dropped, and the
 * validator then names that dead end to the owner; the shot card stays with the bank, not the game. The result passed
 * the game's door, or the door's sentence is the error.
 */
export function keptGame(game: Game, run: LiveRun): Result<Game> {
  if (run.slug !== game.slug) return err("invalid", `the run ${run.id} is of ${run.slug}, not ${game.slug}`);
  if (run.screens.length === 0) return err("invalid", `the run ${run.id} wrote no scene to keep`);
  let top = Math.max(0, ...game.screens.map((s) => sNumber(s.id)), ...(game.retired ?? []).map(sNumber));
  const ids = new Map<string, string>();
  for (const s of run.screens) ids.set(s.id, `s-${++top}`);
  const to = (id: string): string | undefined => (LIVE_SCREEN_RE.test(id) ? ids.get(id) : id);
  const screens = run.screens.map(({ shot: _bank, ...s }): Screen => {
    const choices = s.choices.flatMap((c): Choice[] => {
      const t = to(c.to);
      return t === undefined ? [] : [{ ...c, to: t }];
    });
    const next = s.next?.flatMap((r): Route[] => {
      const t = to(r.to);
      return t === undefined ? [] : [{ ...r, to: t }];
    });
    const { next: _was, ...rest } = s;
    return { ...rest, id: ids.get(s.id) ?? s.id, choices, ...(next === undefined || next.length === 0 ? {} : { next }) };
  });
  return parseGame({ ...game, screens: [...game.screens, ...screens] });
}
