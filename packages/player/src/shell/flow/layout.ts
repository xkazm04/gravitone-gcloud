import type { EndingKind } from "@gt/domain/game";
import { takenKey } from "@gt/domain/gamePlay";
import { actOf } from "@gt/domain/gameRoom";
import type { Profile } from "@gt/domain/gameSave";

import type { PlayerGame, PlayerScreen } from "../../game.ts";

// THE MAP OF ROUTES (spark game-mechanics WP-3, idea 5), pure: where every screen stands on the flowchart page. An act is a
// band, top to bottom; in it each location is a block, packed left to right in story order and wrapped at the map's width;
// in a block a screen is a cell. A screen not seen yet keeps its cell and loses its words: its title, its location's name
// while nothing there was seen, and an ending's name until it is met. Nothing here reads a flag, so 326 screens lay out in
// well under a frame (test/flow.test.ts).
//
// Coordinates are cells; the page multiplies by its own cell length. A node's x and y are absolute on the map.

export type FlowGame = Pick<PlayerGame, "start" | "locations"> & { readonly screens: readonly Pick<PlayerScreen, "id" | "title" | "locationId" | "choices" | "next" | "ending">[] };
export type FlowSeen = Pick<Profile, "screens" | "endings"> & Partial<Pick<Profile, "choices">>;

export type FlowNode = {
  readonly id: string;
  readonly act: number;
  readonly placeId: string;
  readonly x: number;
  readonly y: number;
  readonly lit: boolean;
  /** Present on a lit screen only. */
  readonly title?: string;
  /** An ending: its kind and, once met, its name. */
  readonly ending?: { readonly kind: EndingKind; readonly name?: string };
};
export type FlowPlace = {
  readonly act: number;
  readonly placeId: string;
  /** Present once a screen of this block was seen. */
  readonly name?: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly lit: number;
  readonly all: number;
};
export type FlowAct = { readonly act: number; readonly y: number; readonly h: number; readonly lit: number; readonly all: number };
/** `taken`: a choice the profile holds leads along it, or a route does (a route is never chosen). */
export type FlowEdge = { readonly from: string; readonly to: string; readonly taken: boolean };
export type FlowMap = {
  readonly width: number;
  readonly height: number;
  readonly acts: readonly FlowAct[];
  readonly places: readonly FlowPlace[];
  readonly nodes: readonly FlowNode[];
  /** Between lit screens only: a choice, a check's fail or a route of one leads to the other. */
  readonly edges: readonly FlowEdge[];
  readonly lit: number;
  readonly endings: { readonly met: number; readonly all: number };
};

/** Rows an act's name takes, a block's name, and the gap between blocks and between acts. */
export const FLOW_ROWS = { act: 2, place: 1, gap: 1 } as const;
/** The least width of a block in cells, so a place of one screen still has room for its name. */
export const FLOW_BLOCK = 4;
/** The map's width in cells when the page names none. */
export const FLOW_WIDTH = 36;

const numOf = (id: string): number => {
  const n = Number(id.slice(2));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};
const byStory = (a: { readonly id: string }, b: { readonly id: string }): number => numOf(a.id) - numOf(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** A block's columns: about twice as wide as tall, never wider than the map. */
export const colsOf = (n: number, width: number): number => Math.max(1, Math.min(n, width, Math.ceil(Math.sqrt(2 * n))));

type Screen = FlowGame["screens"][number];

/** Where a screen leads, each target once in order: by its choices (a check's fail too) and its routes, with the ways there. */
function leadsOf(s: Screen): ReadonlyMap<string, { readonly choices: readonly string[]; readonly routed: boolean }> {
  const out = new Map<string, { choices: string[]; routed: boolean }>();
  const at = (to: string): { choices: string[]; routed: boolean } => out.get(to) ?? out.set(to, { choices: [], routed: false }).get(to) ?? { choices: [], routed: false };
  for (const c of s.choices) for (const to of c.check === undefined ? [c.to] : [c.to, c.check.fail.to]) at(to).choices.push(c.id);
  for (const r of s.next ?? []) at(r.to).routed = true;
  return out;
}

export function flowLayout(g: FlowGame, seen: FlowSeen, width: number = FLOW_WIDTH): FlowMap {
  const w = Math.max(1, Math.floor(width));
  const lit = new Set(seen.screens);
  const met = new Set(seen.endings);
  const placeName = new Map(g.locations.map((l) => [l.id, l.name]));

  // Acts in order; in an act, blocks in the order the story first enters them; in a block, screens in story order.
  const acts = new Map<number, Map<string, Screen[]>>();
  for (const s of [...g.screens].sort(byStory)) {
    const act = actOf(s.id);
    const blocks = acts.get(act) ?? acts.set(act, new Map()).get(act);
    const block = blocks?.get(s.locationId) ?? blocks?.set(s.locationId, []).get(s.locationId);
    block?.push(s);
  }

  const outActs: FlowAct[] = [];
  const places: FlowPlace[] = [];
  const nodes: FlowNode[] = [];
  let y = 0;
  for (const act of [...acts.keys()].sort((a, b) => a - b)) {
    const top = y;
    let [x, shelf, shelfH, actLit, actAll] = [0, top + FLOW_ROWS.act, 0, 0, 0];
    for (const [placeId, screens] of acts.get(act) ?? []) {
      const cols = colsOf(screens.length, w);
      const bw = Math.min(w, Math.max(cols, FLOW_BLOCK));
      const bh = FLOW_ROWS.place + Math.ceil(screens.length / cols);
      if (x > 0 && x + bw > w) {
        shelf += shelfH + FLOW_ROWS.gap;
        [x, shelfH] = [0, 0];
      }
      let n = 0;
      screens.forEach((s, i) => {
        const on = lit.has(s.id);
        if (on) n += 1;
        const end = s.ending === undefined ? {} : { ending: { kind: s.ending.kind, ...(met.has(s.id) ? { name: s.ending.name } : {}) } };
        nodes.push({ id: s.id, act, placeId, x: x + (i % cols), y: shelf + FLOW_ROWS.place + Math.floor(i / cols), lit: on, ...(on ? { title: s.title } : {}), ...end });
      });
      const name = placeName.get(placeId);
      places.push({ act, placeId, ...(n > 0 && name !== undefined ? { name } : {}), x, y: shelf, w: bw, h: bh, lit: n, all: screens.length });
      [actLit, actAll] = [actLit + n, actAll + screens.length];
      x += bw + FLOW_ROWS.gap;
      shelfH = Math.max(shelfH, bh);
    }
    y = shelf + shelfH;
    outActs.push({ act, y: top, h: y - top, lit: actLit, all: actAll });
    y += FLOW_ROWS.gap;
  }

  const took = new Set(seen.choices ?? []);
  const edges: FlowEdge[] = [];
  for (const s of g.screens) {
    if (!lit.has(s.id)) continue;
    for (const [to, way] of leadsOf(s)) {
      if (to === s.id || !lit.has(to)) continue;
      edges.push({ from: s.id, to, taken: way.routed || way.choices.some((c) => took.has(takenKey(s.id, c))) });
    }
  }
  const endings = g.screens.filter((s) => s.ending !== undefined);
  return {
    width: w,
    height: Math.max(0, y - FLOW_ROWS.gap),
    acts: outActs,
    places,
    nodes,
    edges,
    lit: nodes.filter((n) => n.lit).length,
    endings: { met: endings.filter((s) => met.has(s.id)).length, all: endings.length },
  };
}

/** The node the page opens on: the newest ending met, else the newest screen seen, else the start. */
export function openingOf(m: FlowMap, seen: FlowSeen, start: string | undefined): string | undefined {
  const known = new Set(m.nodes.map((n) => n.id));
  const pick = [...seen.endings].reverse().find((id) => known.has(id)) ?? [...seen.screens].reverse().find((id) => known.has(id)) ?? start;
  return pick !== undefined && known.has(pick) ? pick : m.nodes[0]?.id;
}
