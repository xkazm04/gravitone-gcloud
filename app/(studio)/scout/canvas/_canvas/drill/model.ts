// THE DRILL'S MODEL - pure, over the scene. Three levels under the continent: a basin's LANES (its rivers: a genre, a
// channel, a night pile, this device's reels, a production), one lane's PIPELINES (each piece of work on it, with its
// own road of achieved segments), and one pipeline's TIMELINE (what it was made from and what grew from it, in stage
// order). Every number is the scene's; nothing here is invented for the prototype.

import type { FamilyKey } from "../pipelines.ts";
import type { Basin, Item, River, Scene } from "../scene/types.ts";
import { REEL_RIVER } from "../scene/reels.ts";
import { STATE } from "../tables.ts";
import { markOf, prodMarks, reachOf, riverMarks, segments, type Seg } from "./achieved.ts";

export type Lane = {
  readonly river: River;
  readonly name: string;
  /** The province it flows in (an audience, the channels, the nights). */
  readonly group: string;
  readonly segs: Seg[];
  readonly n: number;
  readonly kept: number;
  readonly waiting: number;
  readonly making: number;
  readonly failed: number;
  /** Index of the furthest achieved station (-1: none). */
  readonly reach: number;
  readonly posters: readonly string[];
};

export type Pipe = {
  readonly id: string;
  readonly label: string;
  /** What it is, in the record's words: a node's kind and night, a reel's hook, a production's cast. */
  readonly sub: string;
  readonly segs: Seg[];
  readonly item: Item | null;
  readonly poster: string | null;
  readonly at: string;
  /** A production: its street is its timeline. */
  readonly production: string | null;
};

export const basinOf = (s: Scene, k: FamilyKey): Basin | null => s.basins.find((b) => b.key === k) ?? null;

export const posterOf = (it: Item): string | null => it.reel?.poster ?? it.media?.files.find((f) => f.type === "image")?.src ?? null;

const PROV_NAME: Readonly<Record<string, string>> = { songs: "songs", chan: "channels", adult: "adult", family: "family", kids: "kids", early: "early nights", archive: "archive nights", prod: "productions" };

export function laneOf(r: River): Lane {
  const marks = riverMarks(r);
  const segs = segments(r.basin, marks);
  const count = (k: string): number => marks.filter((m) => m.kind === k).length;
  const posters = r.items.map(posterOf).filter((p): p is string => p !== null).slice(0, 4);
  return {
    river: r,
    name: r.name,
    group: r.key === REEL_RIVER ? "this device" : (PROV_NAME[r.prov] ?? r.prov),
    segs,
    n: marks.length,
    kept: r.prod !== null ? count("passed") : r.items.filter((it) => it.state === "kept").length,
    waiting: count("waiting"),
    making: count("making"),
    failed: count("failed"),
    reach: reachOf(segs),
    posters,
  };
}

/** A basin's lanes, the most achieved first (reach, then kept, then size). */
export function lanesOf(b: Basin): Lane[] {
  return b.rivers.map(laneOf).sort((x, y) => y.reach - x.reach || y.kept - x.kept || y.n - x.n);
}

const subOf = (it: Item): string => {
  if (it.reel !== undefined) return it.reel.hook;
  const n = it.node;
  if (n === null) return it.ep?.logline ?? "outline";
  return [n.kind, n.subgenre, it.at].filter((x): x is string => x !== undefined && x !== "").join(" · ");
};

/** One lane's pipelines: a production is one; otherwise every item, waiting work first, then by state order. */
export function pipesOf(r: River): Pipe[] {
  if (r.prod !== null) {
    const p = r.prod;
    return [{ id: `prod:${p.id}`, label: p.title, sub: `cast ${p.cast.name} · ${p.nodes.length} nodes`, segs: segments("production", prodMarks(r)), item: null, poster: null, at: "", production: p.id }];
  }
  return [...r.items]
    .sort((a, b) => Number(STATE[b.state].waits) - Number(STATE[a.state].waits) || STATE[a.state].ord - STATE[b.state].ord || b.at.localeCompare(a.at))
    .map((it) => ({ id: it.id, label: it.short ?? it.label, sub: subOf(it), segs: segments(r.basin, [markOf(it)]), item: it, poster: posterOf(it), at: it.at, production: null }));
}

/** A pipeline's timeline: every ancestor and descendant on the graph, with the item itself, in stage order. */
export function lineageOf(s: Scene, it: Item): Item[] {
  const seen = new Set<string>([it.id]);
  const walk = (from: string, adj: ReadonlyMap<string, readonly string[]>): void => {
    for (const id of adj.get(from) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      walk(id, adj);
    }
  };
  walk(it.id, s.up);
  walk(it.id, s.down);
  return [...seen].map((id) => s.itemBy.get(id)).filter((x): x is Item => x !== undefined).sort((a, b) => a.si - b.si || a.at.localeCompare(b.at));
}

/** The item a drill points at. */
export const itemOf = (s: Scene, id: string | null): Item | null => (id === null ? null : (s.itemBy.get(id) ?? null));
export const riverOf = (s: Scene, key: string | null): River | null => (key === null ? null : (s.riverBy.get(key) ?? null));
