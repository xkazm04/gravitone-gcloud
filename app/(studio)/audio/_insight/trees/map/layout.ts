// THE MAP'S LAYOUT - pure, deterministic, in world units. Songs are clusters shelved in rating
// order (best top-left, unrated last: ../place.ts already sorted them); inside a cluster the tree
// grows left to right, depth a column, and each node sits on the row of its first (best) child,
// so the best branch reads along the top line and the pick is never buried. The loose pile is
// one more region to the right of the shelves. A score re-places by re-running this, and the
// world elements glide to their new positions (keyed by track, so a node keeps its identity).
import type { PlacedLoose, PlacedNode, PlacedSong, Placed, TrackHow, TrackKey } from "../view.ts";
import type { Pt, Rect } from "./camera.ts";

export const NODE_W = 380;
export const NODE_H = 236;
const COL_GAP = 150;
const ROW_GAP = 34;
const HEAD = 150;
const PAD = 60;
const MIN_W = 620;
const MIN_H = 540;
/** The world's shape the shelves aim for (the stage beside the column and the inspector). */
const ASPECT = 1.25;
const GAP = 120;
const LOOSE_COLS = 4;

export type MapNode = { readonly key: TrackKey; readonly song: string; readonly x: number; readonly y: number; readonly node: PlacedNode };
export type MapEdge = { readonly child: TrackKey; readonly how: Exclude<TrackHow, "root">; readonly by: "link" | "manual" | null; readonly a: Pt; readonly b: Pt };
export type MapCluster = Rect & { readonly id: string; readonly placed: PlacedSong; readonly rank: number };
export type MapLoose = { readonly key: TrackKey; readonly x: number; readonly y: number; readonly loose: PlacedLoose };
export type MapLink = { readonly key: TrackKey; readonly parent: TrackKey; readonly why: string; readonly a: Pt; readonly b: Pt };

export type MapLayout = {
  readonly clusters: readonly MapCluster[];
  readonly nodes: ReadonlyMap<TrackKey, MapNode>;
  readonly edges: readonly MapEdge[];
  readonly loose: readonly MapLoose[];
  /** Dashed: a loose track to each suggested parent. */
  readonly links: readonly MapLink[];
  readonly unsorted: Rect;
  readonly world: Rect;
};

type Cell = { readonly n: PlacedNode; readonly col: number; readonly row: number };

function grow(n: PlacedNode, col: number, row: number, out: Cell[]): number {
  out.push({ n, col, row });
  if (n.children.length === 0) return 1;
  let rows = 0;
  for (const c of n.children) rows += grow(c, col + 1, row + rows, out);
  return rows;
}

const slotX = (col: number): number => PAD + col * (NODE_W + COL_GAP);
const slotY = (row: number): number => HEAD + row * (NODE_H + ROW_GAP);

export function layout(placed: Placed): MapLayout {
  const clusters: MapCluster[] = [];
  const nodes = new Map<TrackKey, MapNode>();
  const edges: MapEdge[] = [];
  const sized = placed.songs.map((p) => {
    const cells: Cell[] = [];
    const rows = grow(p.tree, 0, 0, cells);
    const cols = Math.max(...cells.map((c) => c.col)) + 1;
    return { p, cells, w: Math.max(MIN_W, PAD * 2 + cols * NODE_W + (cols - 1) * COL_GAP), h: Math.max(MIN_H, slotY(rows) - ROW_GAP + PAD) };
  });
  // The shelf width follows the clusters' total area, not their order, so a re-place that only
  // reorders songs never reflows the shelves' width.
  const area = sized.reduce((a, c) => a + (c.w + GAP) * (c.h + GAP), 0);
  const shelfW = Math.max(...sized.map((c) => c.w), Math.sqrt(area * ASPECT));
  let x = 0;
  let y = 0;
  let shelfH = 0;
  let right = 0;
  sized.forEach(({ p, cells, w, h }, rank) => {
    if (x > 0 && x + w > shelfW) {
      x = 0;
      y += shelfH + GAP;
      shelfH = 0;
    }
    clusters.push({ id: p.song.id, placed: p, rank, x, y, w, h });
    for (const c of cells) nodes.set(c.n.track.key, { key: c.n.track.key, song: p.song.id, x: x + slotX(c.col), y: y + slotY(c.row), node: c.n });
    const at = (k: TrackKey): MapNode => nodes.get(k) as MapNode;
    const edge = (n: PlacedNode): void => {
      for (const c of n.children) {
        const a = at(n.track.key);
        const b = at(c.track.key);
        edges.push({ child: c.track.key, how: c.how === "root" ? "version" : c.how, by: c.by, a: { x: a.x + NODE_W, y: a.y + NODE_H / 2 }, b: { x: b.x, y: b.y + NODE_H / 2 } });
        edge(c);
      }
    };
    edge(p.tree);
    x += w + GAP;
    right = Math.max(right, x - GAP);
    shelfH = Math.max(shelfH, h);
  });
  const bottom = y + shelfH;

  const ux = right + GAP * 3;
  const loose: MapLoose[] = placed.loose.map((l, i) => ({ key: l.key, x: ux + PAD + (i % LOOSE_COLS) * (NODE_W + COL_GAP / 2), y: HEAD + Math.floor(i / LOOSE_COLS) * (NODE_H + ROW_GAP), loose: l }));
  const looseRows = Math.max(1, Math.ceil(placed.loose.length / LOOSE_COLS));
  const unsorted: Rect = { x: ux, y: 0, w: PAD * 2 + LOOSE_COLS * NODE_W + (LOOSE_COLS - 1) * (COL_GAP / 2), h: Math.max(MIN_H, slotY(looseRows) - ROW_GAP + PAD) };
  const links: MapLink[] = loose.flatMap((l) =>
    l.loose.suggestions.flatMap((s) => {
      const p = nodes.get(s.parent);
      return p === undefined ? [] : [{ key: l.key, parent: s.parent, why: s.why, a: { x: l.x, y: l.y + NODE_H / 2 }, b: { x: p.x + NODE_W / 2, y: p.y + NODE_H / 2 } }];
    }),
  );
  const world: Rect = { x: -GAP, y: -GAP, w: unsorted.x + unsorted.w + GAP * 2, h: Math.max(bottom, unsorted.h) + GAP * 2 };
  return { clusters, nodes, edges, loose, links, unsorted, world };
}

/** An elbow from a parent's right edge to a child's left edge, as a CSS `path()` value (so it can glide). */
export function elbow(a: Pt, b: Pt): string {
  const mx = a.x + (b.x - a.x) / 2;
  if (Math.abs(a.y - b.y) < 1) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
  const r = Math.min(24, Math.abs(b.y - a.y) / 2);
  const dy = b.y > a.y ? r : -r;
  return `M ${a.x} ${a.y} L ${mx - r} ${a.y} Q ${mx} ${a.y} ${mx} ${a.y + dy} L ${mx} ${b.y - dy} Q ${mx} ${b.y} ${mx + r} ${b.y} L ${b.x} ${b.y}`;
}

/** A gentle arc for a suggestion (they cross the map). */
export function arc(a: Pt, b: Pt): string {
  const mx = (a.x + b.x) / 2;
  return `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`;
}
