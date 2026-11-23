// The /games fixture side, read-only. The Lantern Quarter as its owning device exported it (knowhow/games/
// lantern-quarter.json, the know-how projection: the whole graph, every picture a hash, no bytes) when that file is
// committed; else the small game in ./fixtureData.ts. No picture bytes are ever on this side, so every drawn picture
// reads as absent with its sha (the owner's decision, 2026-11-22: pictures are not committed).
import { readFileSync } from "node:fs";
import path from "node:path";

import { readOnlyGameOf } from "@/lib/knowhow/games";
import { AppError } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { knowhowPaths } from "@gt/domain/knowhow";
import { parseKnowhowGame } from "@gt/domain/knowhow.game.schema";

import { FIXTURE_GAME } from "./fixtureData.ts";
import { buildRoom, rowOf, type Present } from "./room.ts";
import type { GamesPort } from "./types.ts";

const nowhere: Present = () => false;

/** The committed know-how record of `slug`, as the read-only game it becomes on import; undefined when not committed. */
function knowhowGame(slug: string): Game | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path.join(process.cwd(), knowhowPaths.game(slug)), "utf8"));
  } catch {
    return undefined;
  }
  const k = parseKnowhowGame(raw);
  if (!k.ok) throw new AppError(k.error.code, `${knowhowPaths.game(slug)}: ${k.error.message}`, { cause: k.error });
  const held = readOnlyGameOf(k.value);
  const g = parseGame({ ...held, ...(held.readOnly === undefined || k.value.ownerName === undefined ? {} : { readOnly: { ...held.readOnly, ownerName: k.value.ownerName } }) });
  if (!g.ok) throw new AppError(g.error.code, `${knowhowPaths.game(slug)}: ${g.error.message}`, { cause: g.error });
  return g.value;
}

function games(): readonly Game[] {
  const lq = knowhowGame("lantern-quarter");
  return lq === undefined ? [FIXTURE_GAME] : [lq, FIXTURE_GAME];
}

export const fixtureGames: GamesPort = {
  listGames: () => Promise.resolve(games().map((g) => rowOf(g, nowhere))),
  room: (slug) => {
    const g = games().find((x) => x.slug === slug);
    return Promise.resolve(g === undefined ? undefined : buildRoom(g, "fixture", nowhere));
  },
};
