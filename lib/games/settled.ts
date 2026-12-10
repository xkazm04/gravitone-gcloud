import path from "node:path";

import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";

import { FoundryError, readJson, writeJsonAtomic } from "../foundry/runStore.ts";
import { withRunLock } from "../foundry/verdictLog.ts";
import { gameDir, isGameSlug, readGame } from "./store.ts";

// THE READINGS THE OWNER SETTLED AS WRITTEN (tiger C3): `<slug>/settled.json`, the re-done choices and echoes
// (@gt/domain/gameReadings) the owner looked at and kept. Beside game.json and not in it, as owned.json is: what plays is
// the same whether or not anyone judged a choice, and the mark is the owner's judgement on this device, not the game's.
// So it needs no key in the game's door and moves no `updatedAt`: a search stays joined (./check.ts) across a settle.
//
// The owner's alone: the agent reads the list through `gt_games check` and never writes it. A key names its screen and
// choices, and a key whose screen or choice the game no longer holds is refused: a mark on nothing settles nothing. A
// file that does not read stops the act, never reads as "nothing settled".

const FILE = "settled.json";
const KEY = /^(re-done:[^/|\s]+\/[^/|\s]+|echo:[^/|\s]+\/[^/|\s]+\|[^/|\s]+)$/;
const schema = z.strictObject({ v: z.literal(1), marks: z.array(z.string().regex(KEY)).max(2000) });

/** The screen and choice ids a key names; undefined for no key. */
export function settledAt(key: string): { readonly screenId: string; readonly choiceIds: readonly string[] } | undefined {
  if (!KEY.test(key)) return undefined;
  const [, rest = ""] = key.split(":");
  const [screenId = "", choices = ""] = rest.split("/");
  return { screenId, choiceIds: choices.split("|") };
}

async function read(dir: string): Promise<readonly string[]> {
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

const failed = (e: unknown): Result<never> => {
  if (e instanceof FoundryError) return err(e.status === 404 ? "not-found" : e.status === 422 ? "invalid" : e.status === 503 ? "unavailable" : "internal", e.message);
  throw e;
};

/** The keys settled for a game; none for a read-only one, whose owner settles on its own device. */
export const settledOf = (g: Pick<Game, "slug" | "readOnly">): Promise<readonly string[]> => (g.readOnly === undefined ? read(gameDir(g.slug)) : Promise.resolve([]));

/** settledOf as a Result: a file that does not read answers in its own words. */
export const readSettled = (g: Pick<Game, "slug" | "readOnly">): Promise<Result<readonly string[]>> => settledOf(g).then((m) => ok(m), failed);

/** Settles one reading as written (`on`), or takes the mark back; answers the list as it now stands. */
export async function settleReading(slug: string, key: string, on: boolean): Promise<Result<readonly string[]>> {
  if (!isGameSlug(slug)) return err("not-found", `\`${slug.slice(0, 64)}\` is not a game`);
  const at = settledAt(key);
  if (at === undefined) return err("invalid", `\`${key.slice(0, 80)}\` names no reading`);
  try {
    const dir = gameDir(slug);
    return await withRunLock(dir, async (): Promise<Result<readonly string[]>> => {
      const g = await readGame(slug);
      if (g.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${g.readOnly.owner} owns it`);
      const s = g.screens.find((x) => x.id === at.screenId);
      const gone = s === undefined ? at.screenId : at.choiceIds.find((c) => !s.choices.some((x) => x.id === c));
      if (gone !== undefined) return err("not-found", s === undefined ? `${slug} has no screen ${gone}` : `${at.screenId} has no choice ${gone}`);
      const was = await read(dir);
      const marks = on ? [...new Set([...was, key])] : was.filter((k) => k !== key);
      if (marks.length !== was.length) await writeJsonAtomic(path.join(dir, FILE), { v: 1, marks });
      return ok(marks);
    });
  } catch (e) {
    return failed(e);
  }
}
