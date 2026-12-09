import path from "node:path";

import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { isOwnedKey } from "@gt/domain/gameOwned";

import { FoundryError, readJson, writeJsonAtomic } from "../foundry/runStore.ts";

// THE OWNER'S MARKS BESIDE A GAME (spark game-engine WP-E): `<slug>/owned.json`, the staging fields the owner decided
// (@gt/domain/gameOwned) and the words and ways the owner wrote (@gt/domain/gamePen, tiger C4). Beside game.json and not in it: a game is what plays, and goes to other devices and into
// builds; who set a field matters only to the writers on the device that owns it. Only ./store.ts writes it, inside the
// game's lock. A file that does not read stops the write: taking it for "no marks" would hand the agent everything.

const FILE = "owned.json";
const schema = z.strictObject({ v: z.literal(1), marks: z.array(z.string().refine(isOwnedKey, "not a field the owner holds")).max(40_000) });

export async function readOwned(dir: string): Promise<readonly string[]> {
  let raw: unknown;
  try {
    raw = await readJson<unknown>(path.join(dir, FILE));
  } catch (e) {
    if (e instanceof SyntaxError) throw new FoundryError(`${path.basename(dir)}/${FILE} is not valid JSON: ${e.message}`, 422);
    throw e;
  }
  if (raw === null) return [];
  const r = parseAt(`${path.basename(dir)}/${FILE}`, schema, raw);
  if (!r.ok) throw new FoundryError(r.error.message, 422);
  return r.value.marks;
}

export const writeOwned = (dir: string, marks: readonly string[]): Promise<void> => writeJsonAtomic(path.join(dir, FILE), { v: 1, marks });
