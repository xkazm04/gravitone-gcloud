// The room as both sides build it: the game, read off by @gt/domain/gameRoom, with every picture resolved through
// `present` - a sha whose bytes are on this device gets the blob route's URL; one that is not keeps its sha and no URL.
import { blobRoute } from "@/lib/library/media";
import { takeIsStale } from "@/lib/games/takes";
import { gameStageOf, isRecorded, type Game } from "@gt/domain/game";
import { actOf, gameActs, gameBeats, gameDepartments, gameSpeakers, playedTake } from "@gt/domain/gameRoom";
import { validateGame } from "@gt/domain/gameValidate";

import { lookOf, shellsOf, withoutShells } from "./look.ts";
import type { GameRow, RoomPicture, RoomPortrait, RoomScreen, RoomView } from "./types.ts";

/** Whether a blob's bytes are on this device. */
export type Present = (sha: string) => boolean;

const MIME = "image/png";

export function pictureOf(sha: string, present: Present): RoomPicture {
  const url = present(sha) ? blobRoute(sha, MIME) : null;
  return url === null ? { sha } : { sha, url };
}

export function buildRoom(g: Game, side: RoomView["side"], present: Present, owned: readonly string[] = []): RoomView {
  const beats = gameBeats(g);
  const findings = validateGame(g);
  const onScreen = new Map<string, number>();
  for (const f of findings) if (f.screenId !== undefined) onScreen.set(f.screenId, (onScreen.get(f.screenId) ?? 0) + 1);
  const screens = g.screens.map((s): RoomScreen => {
    const variants = (s.image?.variants ?? []).map((v) => ({ id: v.id, picture: pictureOf(v.blobSha, present), refs: v.refs, ...(v.drift === undefined ? {} : { drift: v.drift }), at: v.at }));
    const shown = variants.find((v) => v.id === s.image?.picked) ?? variants[0];
    let voiced = 0;
    let stale = 0;
    for (const l of s.lines) {
      const t = playedTake(l);
      if (t === undefined || !isRecorded(t)) continue;
      voiced += 1;
      if (takeIsStale(l, t)) stale += 1;
    }
    return {
      id: s.id,
      beat: beats.beat.get(s.id) ?? 0,
      act: actOf(s.id),
      from: beats.from.get(s.id) ?? [],
      ...(shown === undefined ? {} : { picture: { ...shown.picture, variantId: shown.id } }),
      ...(s.image?.picked === undefined ? {} : { picked: s.image.picked }),
      variants,
      lines: s.lines.length,
      voiced,
      stale,
      findings: onScreen.get(s.id) ?? 0,
    };
  });
  const plates: Record<string, RoomPicture> = {};
  for (const l of g.locations) if (l.plateSha !== undefined) plates[l.id] = pictureOf(l.plateSha, present);
  const sheets: Record<string, RoomPicture> = {};
  for (const r of g.roles) if (r.sheetSha !== undefined) sheets[r.id] = pictureOf(r.sheetSha, present);
  const portraits: Record<string, readonly RoomPortrait[]> = {};
  for (const r of g.roles) if (r.portraits !== undefined) portraits[r.id] = r.portraits.map((p) => ({ pose: p.pose, picture: pictureOf(p.blobSha, present), ...(p.dry === undefined ? {} : { dry: p.dry }) }));
  return {
    side,
    game: withoutShells(g),
    stage: gameStageOf(g),
    ...(g.readOnly === undefined ? {} : { readOnly: g.readOnly }),
    longest: beats.longest,
    screens,
    acts: gameActs(g, beats),
    departments: gameDepartments(g, takeIsStale),
    speakers: gameSpeakers(g),
    plates,
    sheets,
    portraits,
    owned,
    findings,
    look: lookOf(g, (sha) => pictureOf(sha, present)),
    shells: shellsOf(g),
  };
}

export function rowOf(g: Game, present: Present): GameRow {
  const start = g.screens.find((s) => s.id === g.start);
  const v = start?.image?.variants.find((x) => x.id === start.image?.picked) ?? start?.image?.variants[0];
  return {
    slug: g.slug,
    title: g.title,
    stage: gameStageOf(g),
    screens: g.screens.length,
    updatedAt: g.updatedAt,
    ...(g.readOnly === undefined ? {} : { readOnly: g.readOnly }),
    ...(v === undefined ? {} : { cover: pictureOf(v.blobSha, present) }),
  };
}
