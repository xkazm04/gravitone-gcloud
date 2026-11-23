// WHAT WAS ACHIEVED, SEGMENT BY SEGMENT - pure. Every family's road is its stations (pipelines.ts); a segment is
// achieved when real work stands past it, read off the record and never inferred: a scout node's stage column and
// verdict, a device reel's film stage (../scene/reels.ts), a production node's state, a game's stage. The same count answers at every
// level: a basin (the continent's blocks), a lane (a river), one pipeline (an item, or a production's nodes).
//
// A segment's tone is the strongest thing on record there, in this order: something went past it (emerald), something
// is being made at it (cyan), something waits on the operator at it (amber), only failures reached it (rose), nothing
// reached it (faint). A station that does not exist yet is `planned` whatever stands before it.

import { GAME_STAGES } from "@gt/domain/game";
import type { ProductionStation } from "@gt/domain/productionGraph";

import { FAMILIES, type FamilyKey, type Station } from "../pipelines.ts";
import { REEL_PLACE } from "../scene/reels.ts";
import { SONG_PLACE } from "../scene/songs.ts";
import type { Item, River } from "../scene/types.ts";
import { STATE, type Tone } from "../tables.ts";

export type SegTone = Extract<Tone, "emerald" | "cyan" | "amber" | "rose" | "faint"> | "planned";

export type Seg = {
  readonly station: Station;
  /** Pieces of work standing past this station. */
  passed: number;
  /** Pieces whose furthest station is this one, by what they are doing there. */
  making: number;
  waiting: number;
  failed: number;
  tone: SegTone;
};

/** One piece of work on a road: the furthest station longitude it reached and how it stands there. */
export type Mark = { readonly x: number; readonly kind: "passed" | "making" | "waiting" | "failed" };

const PROD_STATION: Readonly<Record<ProductionStation, string>> = { track: "track", look: "look", cast: "cast", keyframe: "keyframes", clip: "clips", cut: "cut" };

/** A scout node's or a reel's mark. Stage columns 0..5 are station longitudes; a kept output has gone past its cut. */
export function markOf(it: Item): Mark {
  const row = STATE[it.state];
  const x = it.reel !== undefined ? REEL_PLACE[it.reel.stage].x : it.song !== undefined ? SONG_PLACE.x : it.si;
  const kind: Mark["kind"] =
    it.state === "kept" ? "passed" : row.tone === "rose" ? "failed" : it.state === "pending" || it.state === "in-production" ? "making" : row.waits ? "waiting" : it.state === "paused" ? "waiting" : "passed";
  return { x, kind };
}

/** A production's marks: each node at its own station. */
export function prodMarks(r: River): Mark[] {
  if (r.prod === null) return [];
  const st = FAMILIES.production.stations;
  return r.prod.nodes.map((n) => {
    const x = st.find((s) => s.id === PROD_STATION[n.station])?.x ?? 0;
    const kind: Mark["kind"] = n.state === "made" ? "passed" : n.state === "pending" ? "making" : n.state === "stale" ? "waiting" : "failed";
    return { x, kind };
  });
}

/** A game's one mark (spark games S2 WP7): its stage is the first it has not cleared (gameStageOf), so every station
 *  before it was achieved and its own is being made; a playable game went past the whole road. */
export function gameMarks(r: River): Mark[] {
  const g = r.game;
  if (g === null) return [];
  const x = FAMILIES.games.stations[GAME_STAGES.indexOf(g.stage)]?.x ?? 0;
  return [{ x, kind: g.stage === "playable" ? "passed" : "making" }];
}

export const riverMarks = (r: River): Mark[] => (r.prod !== null ? prodMarks(r) : r.game !== null ? gameMarks(r) : r.items.map(markOf));

/** The segments of a family's road for a set of marks. */
export function segments(fam: FamilyKey, marks: readonly Mark[]): Seg[] {
  const stations = FAMILIES[fam].stations;
  const segs: Seg[] = stations.map((station) => ({ station, passed: 0, making: 0, waiting: 0, failed: 0, tone: "faint" }));
  for (const m of marks) {
    // the furthest station at or west of the mark
    let at = -1;
    for (let i = 0; i < stations.length; i++) if ((stations[i]?.x ?? Infinity) <= m.x + 1e-6) at = i;
    if (at < 0) continue;
    for (let i = 0; i < at; i++) (segs[i] as Seg).passed++;
    const here = segs[at] as Seg;
    if (m.kind === "passed") here.passed++;
    else if (m.kind === "making") here.making++;
    else if (m.kind === "waiting") here.waiting++;
    else here.failed++;
  }
  for (const s of segs) {
    s.tone = !s.station.exists ? "planned" : s.passed > 0 ? "emerald" : s.making > 0 ? "cyan" : s.waiting > 0 ? "amber" : s.failed > 0 ? "rose" : "faint";
  }
  return segs;
}

/** How far the road was achieved: the furthest station with work past it (-1: none). */
export const reachOf = (segs: readonly Seg[]): number => segs.reduce((m, s, i) => (s.passed > 0 ? i : m), -1);

export const SEG_WORD: Readonly<Record<SegTone, string>> = { emerald: "achieved", cyan: "being made", amber: "waits on you", rose: "failed here", faint: "not reached", planned: "planned" };

/** The accessible name of one segment. */
export const segLabel = (s: Seg): string =>
  `${s.station.name}: ${SEG_WORD[s.tone]}` + (s.passed + s.making + s.waiting + s.failed > 0 ? ` (${s.passed} past, ${s.making} making, ${s.waiting} waiting, ${s.failed} failed)` : "");
