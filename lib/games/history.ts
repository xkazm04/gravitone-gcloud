import { appendFile, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import type { Game } from "@gt/domain/game";
import { capRows } from "@gt/domain/gameRevert";
import { changesOf, REV_KINDS, type RevBy, type Revision } from "@gt/domain/gameRevision";

import { FoundryError } from "../foundry/runStore.ts";

// A GAME'S HISTORY BESIDE IT (tiger games-making C2): `<slug>/revs.jsonl`, one row per write that changed the game, each the
// before-image of what it changed (@gt/domain/gameRevision). Beside game.json and not in the kernel blob store: the store's
// commit holds no kernel handle, and a game folder copied to another place carries its own history. Only ./store.ts
// appends, inside the game's lock, after game.json is written - a crash in between loses a row, never invents one.
//
// The cap: past MAX rows the oldest are folded into one snapshot (@gt/domain/gameRevert capRows) and the file is
// rewritten whole; under it a row is one appended line. A file that does not read refuses a revert (a lost row could hide
// a later write to the same screen); the commit that meets it still writes the game and says so on the server log.

const FILE = "revs.jsonl";
export const REVS_MAX = 200;
export const REVS_KEEP = 150;

const byIn = z.strictObject({ kind: z.enum(REV_KINDS), act: z.string().min(1).max(80) });
const obj = z.record(z.string(), z.unknown());
const screenIn = z.union([
  z.strictObject({ id: z.string(), add: z.literal(true) }),
  z.strictObject({ id: z.string(), del: obj, at: z.number().int().min(0) }),
  z.strictObject({ id: z.string(), was: obj, gone: z.array(z.string()).optional() }),
]);
const keyIn = z.union([
  z.strictObject({ k: z.string(), items: z.array(z.strictObject({ id: z.string(), was: z.unknown().optional() })), order: z.array(z.string()), by: z.literal("name").optional() }),
  z.strictObject({ k: z.string(), was: z.unknown().optional() }),
]);
const rowIn = z.strictObject({
  n: z.number().int().min(1),
  at: z.string(),
  from: z.string(),
  by: byIn.optional(),
  screens: z.array(screenIn),
  keys: z.array(keyIn),
  findings: z.strictObject({ before: z.number().int().min(0), after: z.number().int().min(0) }),
  own: z.strictObject({ added: z.array(z.string()).optional(), dropped: z.array(z.string()).optional() }).optional(),
  created: z.literal(true).optional(),
  folded: z.number().int().min(2).optional(),
});

export const revsFile = (dir: string): string => path.join(dir, FILE);

async function lines(dir: string): Promise<readonly string[]> {
  try {
    return (await readFile(revsFile(dir), "utf8")).split("\n").filter((l) => l.trim() !== "");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

function parseRow(dir: string, line: string, i: number): Revision {
  const where = `${path.basename(dir)}/${FILE}:${i + 1}`;
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch (e) {
    throw new FoundryError(`${where} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`, 422);
  }
  const r = parseAt(where, rowIn, raw);
  if (!r.ok) throw new FoundryError(r.error.message, 422);
  return r.value as unknown as Revision;
}

/** Every row of the game's history, oldest first; none for a game that has none yet. */
export async function readRevisions(dir: string): Promise<readonly Revision[]> {
  return (await lines(dir)).map((l, i) => parseRow(dir, l, i));
}

const writeAll = async (dir: string, rows: readonly Revision[]): Promise<void> => {
  const file = revsFile(dir);
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, rows.map((r) => `${JSON.stringify(r)}\n`).join(""), "utf8");
  await rename(tmp, file);
};

/** The row a write leaves, numbered after the last; nothing when the write changed nothing a row keeps. Inside the game's
 *  lock. */
export async function appendRevision(dir: string, was: Game, next: Game, findings: Revision["findings"], by: RevBy | undefined, own: NonNullable<Revision["own"]> = {}): Promise<Revision | undefined> {
  const change = changesOf(was, next);
  const marked = own.added !== undefined || own.dropped !== undefined;
  if (change.screens.length === 0 && change.keys.length === 0 && !marked) return undefined;
  const held = await lines(dir);
  const last = held.at(-1);
  const n = last === undefined ? 1 : parseRow(dir, last, held.length - 1).n + 1;
  const row: Revision = { n, at: next.updatedAt, from: was.updatedAt, ...(by === undefined ? {} : { by }), ...change, findings, ...(marked ? { own } : {}) };
  if (held.length + 1 <= REVS_MAX) await appendFile(revsFile(dir), `${JSON.stringify(row)}\n`, "utf8");
  else await writeAll(dir, capRows([...held.map((l, i) => parseRow(dir, l, i)), row], REVS_MAX, REVS_KEEP));
  return row;
}

/** A game's first row, for one that came into the store whole (an import of a game this store never held). */
export async function appendCreated(dir: string, g: Game, findings: number, by: RevBy | undefined): Promise<void> {
  const row: Revision = { n: 1, at: g.updatedAt, from: g.updatedAt, ...(by === undefined ? {} : { by }), screens: [], keys: [], findings: { before: 0, after: findings }, created: true };
  await writeAll(dir, [row]);
}
