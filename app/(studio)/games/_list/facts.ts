// A GAME'S FACTS AS A LIST READS THEM (spark games S2 WP7): the room cut down to the figures /games and the canvas's
// games basin print - its stage, its screens and how many are pictured, the cast and the lines voiced, the validator's
// findings and, for a game another device owns, that device. Pure over the port's RoomView (./../_port/types.ts), so
// the list and the basin never count a game two ways. Client-safe: types and arithmetic only.

import { GAME_STAGES, type GameStage } from "@gt/domain/game";

import type { GamesPort, RoomView } from "../_port/types.ts";

export type GameFacts = {
  readonly slug: string;
  readonly title: string;
  readonly stage: GameStage;
  readonly screens: number;
  /** Screens with at least one picture drawn. */
  readonly pictured: number;
  readonly roles: number;
  /** Roles with a cast voice. */
  readonly cast: number;
  readonly lines: number;
  /** Lines with a take. */
  readonly voiced: number;
  readonly findings: number;
  /** The owning device's name, on a game another device owns. */
  readonly owner?: string;
};

export function gameFacts(r: RoomView): GameFacts {
  const d = r.departments;
  const owner = r.readOnly === undefined ? undefined : (r.readOnly.ownerName ?? r.readOnly.owner);
  return {
    slug: r.game.slug,
    title: r.game.title,
    stage: r.stage,
    screens: d.screens,
    pictured: d.drawn,
    roles: d.roles,
    cast: d.cast,
    lines: d.lines,
    voiced: d.voiced,
    findings: r.findings.length,
    ...(owner === undefined ? {} : { owner }),
  };
}

/** Every game the side holds, in the list's order, as facts. A game.json that does not read throws its own sentence. */
export async function readGameFacts(port: GamesPort): Promise<readonly GameFacts[]> {
  const rows = await port.listGames();
  const rooms = await Promise.all(rows.map((g) => port.room(g.slug)));
  return rooms.filter((r): r is RoomView => r !== undefined).map(gameFacts);
}

/** 0-based place of a stage on the road (concepts 0 ... playable 6). */
export const stageIndex = (s: GameStage): number => GAME_STAGES.indexOf(s);

export const gameHref = (slug: string): string => `/games/${encodeURIComponent(slug)}`;
