// THE ATLAS'S SHAPE OF ONE GAME (spark games S2 WP6b): the room's ribbon (../[slug]/_room) reduced to what a stacked
// miniature paints - each screen's beat, its row in the beat, its picture at the smallest grid width and its ending
// kind, the threads between screens, the acts' beat spans. The rows are the room's own ordering (roomModel's
// barycentre sweeps, imported, not copied), so a game's shape in the atlas is the shape its ribbon draws. Built on the
// server; a 326-screen game is ~30 kB of this instead of the whole game.
import type { EndingKind, GameStage } from "@gt/domain/game";

import { pictureUrl, type RoomView } from "../_port/types.ts";
import { roomModel } from "../[slug]/_room/model.ts";

export type AtlasSliver = {
  readonly id: string;
  readonly title: string;
  /** Beat and row inside the beat. */
  readonly b: number;
  readonly r: number;
  readonly src?: string;
  readonly end?: EndingKind;
};

export type AtlasShape = {
  readonly slug: string;
  readonly title: string;
  readonly stage: GameStage;
  readonly owner?: string;
  readonly screens: number;
  /** The start screen's picture (the blob address). */
  readonly cover?: string;
  /** Beats on the longest path. */
  readonly beats: number;
  /** Screens per beat. */
  readonly cols: readonly number[];
  readonly slivers: readonly AtlasSliver[];
  /** Index pairs into `slivers`. */
  readonly edges: readonly (readonly [number, number])[];
  readonly acts: readonly { readonly act: number; readonly first: number; readonly last: number }[];
  readonly endings: Readonly<Record<EndingKind, number>>;
  /** Where a picture whose bytes are not here was drawn. */
  readonly elsewhere: string;
};

export function atlasShape(v: RoomView): AtlasShape {
  const m = roomModel(v);
  const order = m.depthOrder;
  const at = new Map(order.map((id, i) => [id, i]));
  const slivers = order.map((id): AtlasSliver => {
    const s = m.screen.get(id);
    const src = pictureUrl(m.room.get(id)?.picture);
    return { id, title: s?.title ?? id, b: m.beat.get(id) ?? 0, r: m.row.get(id) ?? 0, ...(src === undefined ? {} : { src }), ...(s?.ending === undefined ? {} : { end: s.ending.kind }) };
  });
  const edges: (readonly [number, number])[] = [];
  for (const e of m.edges) {
    const a = at.get(e.from);
    const b = at.get(e.to);
    if (a !== undefined && b !== undefined) edges.push([a, b]);
  }
  const cover = pictureUrl(v.screens.find((s) => s.id === v.game.start)?.picture);
  const owner = v.readOnly === undefined ? undefined : (v.readOnly.ownerName ?? v.readOnly.owner);
  return {
    slug: v.game.slug,
    title: v.game.title,
    stage: v.stage,
    ...(owner === undefined ? {} : { owner }),
    screens: v.screens.length,
    ...(cover === undefined ? {} : { cover }),
    beats: v.screens.length === 0 ? 0 : m.cols.length,
    cols: m.cols.map((c) => c.length),
    slivers,
    edges,
    acts: v.acts.map((a) => ({ act: a.act, first: a.firstBeat, last: a.lastBeat })),
    endings: v.departments.endings,
    elsewhere: owner === undefined ? "not on this device" : `drawn on ${owner}`,
  };
}
