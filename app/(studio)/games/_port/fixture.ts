// The /games fixture side, read-only. The Lantern Quarter as its owning device exported it (knowhow/games/
// lantern-quarter.json, the know-how projection: the whole graph, every picture a hash, no bytes) when that file is
// committed; else the small game in ./fixtureData.ts. No picture bytes are ever on this side, so every drawn picture
// reads as absent with its sha (the owner's decision, 2026-11-22: pictures are not committed).
//
// THE LOOK IN MEMORY (WP-L1): the owner's look acts land here on this side, through the same pure acts the store runs
// (lib/games/look.ts lookActsOn) - the same read-only refusal, compare-and-swap on `updatedAt` and door - and only the
// look and the new stamp are kept, on globalThis for the server process, as the other fixture stores keep theirs.
import { readFileSync } from "node:fs";
import path from "node:path";

import { readOnlyGameOf } from "@/lib/knowhow/games";
import { AppError, err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { knowhowPaths } from "@gt/domain/knowhow";
import { parseKnowhowGame } from "@gt/domain/knowhow.game.schema";
import type { GameLook } from "@gt/domain/gameLook";
import { validateGame } from "@gt/domain/gameValidate";
import type { Mutate } from "@/lib/games/look";
import type { Saved } from "@/lib/games/store";

import { fixtureCasting } from "./fixtureCasting.ts";
import { FIXTURE_GAME } from "./fixtureData.ts";
import { shellIn } from "./look.ts";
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

type Held = { readonly look: GameLook; readonly updatedAt: string };
const MEMORY_KEY = "__gtGamesFixtureLooks";
function memory(): Map<string, Held> {
  const g = globalThis as unknown as Record<string, Map<string, Held> | undefined>;
  return (g[MEMORY_KEY] ??= new Map());
}

function games(): readonly Game[] {
  const lq = knowhowGame("lantern-quarter");
  const held = memory();
  return (lq === undefined ? [FIXTURE_GAME] : [lq, FIXTURE_GAME]).map((g) => {
    const h = held.get(g.slug);
    return h === undefined ? g : { ...g, look: h.look, updatedAt: h.updatedAt };
  });
}

const stampAfter = (prev: string): string => {
  const p = Date.parse(prev);
  const t = Date.now();
  return new Date(Number.isFinite(p) && p >= t ? p + 1 : t).toISOString();
};

/** The store's `mutateGame` over the fixture universe, keeping only the look. */
export const fixtureMutate: Mutate = (slug, fn, o = {}) => Promise.resolve(mutateHere(slug, fn, o.expectUpdatedAt));

function mutateHere(slug: string, fn: (g: Game) => Result<Game>, expect: string | undefined): Result<Saved> {
  const g = games().find((x) => x.slug === slug);
  if (g === undefined) return err("not-found", `\`${slug.slice(0, 64)}\` is not a game`);
  if (g.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${g.readOnly.owner} owns it`);
  if (expect !== undefined && expect !== g.updatedAt) return err("conflict", `${slug} changed at ${g.updatedAt}, after the ${expect} this edit was made against`);
  const next = fn(g);
  if (!next.ok) return next;
  const door = parseGame({ ...next.value, slug: g.slug, createdAt: g.createdAt, updatedAt: stampAfter(g.updatedAt) });
  if (!door.ok) return door;
  memory().set(slug, { look: door.value.look ?? {}, updatedAt: door.value.updatedAt });
  return ok({ game: door.value, findings: validateGame(door.value) });
}

export const fixtureGames: GamesPort = {
  listGames: () => Promise.resolve(games().map((g) => rowOf(g, nowhere))),
  room: (slug) => {
    const g = games().find((x) => x.slug === slug);
    return Promise.resolve(g === undefined ? undefined : buildRoom(g, "fixture", nowhere));
  },
  shell: (slug, id) => {
    const g = games().find((x) => x.slug === slug);
    return Promise.resolve(g === undefined ? undefined : shellIn(g, id));
  },
  casting: (slug, roleId) => Promise.resolve(games().some((x) => x.slug === slug) ? fixtureCasting(roleId) : undefined),
};
