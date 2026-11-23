// THE LANES' MODEL - pure, over the scene. Below the continent the canvas draws a basin's LANES (its rivers: a genre, a
// channel, a night pile, this device's reels, a production), each lane's PIPELINES as rows (each piece of work with its
// own road of achieved segments), and at street zoom one pipeline's TIMELINE (what it was made from and what grew from
// it, in stage order). Every number is the scene's; nothing here is invented for the prototype.

import type { CanvasGame } from "../../_port/contract.ts";
import { gameRiverLine } from "../games.ts";
import type { Item, River, Scene } from "../scene/types.ts";
import { REEL_RIVER } from "../scene/reels.ts";
import { songSub } from "../scene/songs.ts";
import { gameMarks, markOf, prodMarks, reachOf, riverMarks, segments, type Seg } from "./achieved.ts";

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
};

export type Pipe = {
  readonly id: string;
  readonly label: string;
  /** What it is, in the record's words: a node's kind and night, a reel's hook, a production's cast. */
  readonly sub: string;
  readonly segs: Seg[];
  readonly item: Item | null;
  /** A production: its street is its timeline. */
  readonly production: string | null;
  /** A game (spark games S2 WP7): its row is the door to its room. */
  readonly game: CanvasGame | null;
};

export const posterOf = (it: Item): string | null => it.reel?.poster ?? it.media?.files.find((f) => f.type === "image")?.src ?? null;

const PROV_NAME: Readonly<Record<string, string>> = { songs: "songs", chan: "channels", adult: "adult", family: "family", kids: "kids", early: "early nights", archive: "archive nights", prod: "productions", game: "games" };

/** A lane's road and counts (memoised per river and revision by the caller when it matters). */
export function laneOf(r: River): Lane {
  const marks = riverMarks(r);
  const segs = segments(r.basin, marks);
  const count = (k: string): number => marks.filter((m) => m.kind === k).length;
  return {
    river: r,
    name: r.name,
    group: r.key === REEL_RIVER ? "this device" : (PROV_NAME[r.prov] ?? r.prov),
    segs,
    n: marks.length,
    kept: r.prod !== null || r.game !== null ? count("passed") : r.items.filter((it) => it.state === "kept").length,
    waiting: count("waiting"),
    making: count("making"),
    failed: count("failed"),
    reach: reachOf(segs),
  };
}

export const subOf = (it: Item): string => {
  if (it.reel !== undefined) return it.reel.hook;
  if (it.song !== undefined) return songSub(it.song);
  const n = it.node;
  if (n === null) return it.ep?.logline ?? "outline";
  return [n.kind, n.subgenre, it.at].filter((x): x is string => x !== undefined && x !== "").join(" · ");
};

/** One pipeline's road. */
export const pipeOf = (it: Item): Pipe => ({ id: it.id, label: it.short ?? it.label, sub: subOf(it), segs: segments(it.river.basin, [markOf(it)]), item: it, production: null, game: null });

/** A production's one row: its own road from its nodes. */
export function prodPipe(r: River): Pipe | null {
  const p = r.prod;
  return p === null ? null : { id: `prod:${p.id}`, label: p.title, sub: `cast ${p.cast.name} · ${p.nodes.length} nodes`, segs: segments("production", prodMarks(r)), item: null, production: p.id, game: null };
}

/** A game's one row: its road lit at its stage, its figures under its title. */
export function gamePipe(r: River): Pipe | null {
  const g = r.game;
  return g === null ? null : { id: `game:${g.slug}`, label: g.title, sub: gameRiverLine(g), segs: segments("games", gameMarks(r)), item: null, production: null, game: g };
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
