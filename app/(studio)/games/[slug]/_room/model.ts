// THE ROOM'S READING OF ONE GAME, pure (spark games S2 WP5). The port hands the room a RoomView - the game and its
// derived figures (beat, act, counts) - and this module reads off it what the screens draw: the screens of each beat
// in an order that keeps branches from crossing, every edge, who reaches whom, the endings, each voice's first line,
// where each flag is written and read, and a search haystack. Nothing here is written back onto the records (the
// winner hung `_d/_x/_y` on its screen objects, room.js 25-46): every figure is a Map beside them.
import { NARRATOR, type Assign, type Expr, type Line, type Route, type Screen } from "@gt/domain/game";
import { leavesOf } from "@gt/domain/gameExpr";
import { portraitFor } from "@gt/domain/gamePortrait";
import type { GameSpeaker } from "@gt/domain/gameRoom";
import { setWords, whenWords } from "@gt/domain/gameWords";

import type { RoomScreen, RoomView } from "../../_port/types.ts";
import { NARRATOR_NAME, ROUTE_WORD } from "./words.ts";

/** A way out of a screen: a choice, or a route, which nobody picks and so has no label. */
export type Way = Route & { readonly label?: string };
export type Inbound = { readonly from: string; readonly way: Way; readonly index: number };
export type Edge = { readonly from: string; readonly to: string; readonly index: number; readonly gated: boolean; readonly route: boolean };
/** Where a flag is read or written: `at` is what does it, in the story's words (a choice, a line, the arrival). */
export type FlagUse = { readonly screen: string; readonly at: string; readonly when?: Expr; readonly assign?: Assign };
export type FlagIndex = { readonly writes: readonly FlagUse[]; readonly reads: readonly FlagUse[] };
export type Voice = GameSpeaker & { readonly first?: { readonly screen: string; readonly line: Line } };
export type Filter = { readonly kind: "voice" | "flag"; readonly id: string } | null;

export type RoomModel = {
  readonly view: RoomView;
  readonly screen: ReadonlyMap<string, Screen>;
  readonly room: ReadonlyMap<string, RoomScreen>;
  /** Screens per beat, in drawing order (top to bottom). */
  readonly cols: readonly (readonly string[])[];
  /** A screen's row inside its beat. */
  readonly row: ReadonlyMap<string, number>;
  readonly beat: ReadonlyMap<string, number>;
  readonly out: ReadonlyMap<string, readonly string[]>;
  readonly inbound: ReadonlyMap<string, readonly Inbound[]>;
  readonly edges: readonly Edge[];
  readonly maxBeat: number;
  readonly start: string;
  /** Endings by beat, then id. */
  readonly endings: readonly string[];
  readonly voices: readonly Voice[];
  readonly flags: ReadonlyMap<string, FlagIndex>;
  /** Characters of dialogue per beat (the voice track), and the most any beat holds. */
  readonly colChars: readonly number[];
  readonly maxColChars: number;
  /** Every screen by beat then row: the order `[` `]` walk the matches in. */
  readonly depthOrder: readonly string[];
  readonly haystack: readonly { readonly id: string; readonly title: string; readonly hay: string }[];
  readonly roleName: (id: string) => string;
  readonly locationName: (id: string) => string;
  /** A condition and a write as the owner reads them (@gt/domain/gameWords). */
  readonly when: (x: Expr) => string;
  readonly sets: (a: Assign) => string;
};

/** Every way out of a screen: its choices, then its routes, in the order the player tries them. */
export const waysOf = (s: Screen): readonly Way[] => [...s.choices, ...(s.next ?? [])];

/** Everything on a screen that reads or writes a flag. */
function usesOf(s: Screen): readonly { readonly at: string; readonly when?: Expr; readonly sets?: readonly Assign[] }[] {
  return [
    ...(s.sets === undefined ? [] : [{ at: "on arrival", sets: s.sets }]),
    ...s.lines.flatMap((l) => (l.when === undefined ? [] : [{ at: l.text, when: l.when }])),
    ...waysOf(s).map((w) => ({ ...w, at: w.label ?? ROUTE_WORD })),
  ];
}

const num = (id: string): number => {
  const n = Number(id.slice(2));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};

/** Nine alternating barycentre sweeps (the winner's ordering, room.js 38-50): a screen sits near the mean row of the
 *  screens leading into it (forward sweeps) or out of it (backward sweeps). */
function orderColumns(cols: string[][], ins: ReadonlyMap<string, readonly Inbound[]>, out: ReadonlyMap<string, readonly string[]>, beat: ReadonlyMap<string, number>): Map<string, number> {
  const row = new Map<string, number>();
  for (const c of cols) c.forEach((id, i) => row.set(id, i));
  const centred = (id: string): number => (row.get(id) ?? 0) - ((cols[beat.get(id) ?? 0]?.length ?? 1) - 1) / 2;
  for (let it = 0; it < 9; it += 1) {
    const forward = it % 2 === 0;
    const order = cols.map((_, d) => d);
    if (!forward) order.reverse();
    for (const d of order) {
      const c = cols[d];
      if (c === undefined || c.length < 2) continue;
      const key = new Map<string, number>();
      for (const id of c) {
        const nb = forward ? (ins.get(id) ?? []).map((e) => e.from) : (out.get(id) ?? []);
        key.set(id, nb.length > 0 ? nb.reduce((a, n) => a + centred(n), 0) / nb.length : centred(id));
      }
      c.sort((a, b) => (key.get(a) ?? 0) - (key.get(b) ?? 0) || (row.get(a) ?? 0) - (row.get(b) ?? 0));
      c.forEach((id, i) => row.set(id, i));
    }
  }
  return row;
}

export function roomModel(view: RoomView): RoomModel {
  const g = view.game;
  const screen = new Map(g.screens.map((s) => [s.id, s]));
  const room = new Map(view.screens.map((s) => [s.id, s]));
  const beat = new Map(view.screens.map((s) => [s.id, s.beat]));
  const roles = new Map(g.roles.map((r) => [r.id, r.name]));
  const places = new Map(g.locations.map((l) => [l.id, l.name]));
  const roleName = (id: string): string => (id === NARRATOR ? NARRATOR_NAME : (roles.get(id) ?? id));
  const locationName = (id: string): string => places.get(id) ?? id;

  const out = new Map<string, string[]>();
  const inbound = new Map<string, Inbound[]>();
  const edges: Edge[] = [];
  const flags = new Map<string, { writes: FlagUse[]; reads: FlagUse[] }>(g.flags.map((f) => [f.name, { writes: [], reads: [] }]));
  for (const s of g.screens) {
    const outs: string[] = [];
    for (const u of usesOf(s)) {
      const { at, when } = u;
      if (when !== undefined) for (const f of new Set(leavesOf(when).map((x) => x.flag))) flags.get(f)?.reads.push({ screen: s.id, at, when });
      for (const a of u.sets ?? []) flags.get(a.flag)?.writes.push({ screen: s.id, at, assign: a });
    }
    waysOf(s).forEach((c, index) => {
      if (!screen.has(c.to) || c.to === s.id) return;
      edges.push({ from: s.id, to: c.to, index, gated: c.when !== undefined, route: c.label === undefined });
      if (!outs.includes(c.to)) outs.push(c.to);
      const list = inbound.get(c.to) ?? [];
      list.push({ from: s.id, way: c, index });
      inbound.set(c.to, list);
    });
    out.set(s.id, outs);
  }

  const maxBeat = view.screens.reduce((m, s) => Math.max(m, s.beat), 0);
  const cols: string[][] = Array.from({ length: maxBeat + 1 }, () => []);
  for (const s of [...view.screens].sort((a, b) => num(a.id) - num(b.id))) cols[s.beat]?.push(s.id);
  const row = orderColumns(cols, inbound, out, beat);

  const byDepth = (a: string, b: string): number => (beat.get(a) ?? 0) - (beat.get(b) ?? 0) || num(a) - num(b);
  const endings = g.screens.filter((s) => s.ending !== undefined).map((s) => s.id).sort(byDepth);

  const firsts = new Map<string, { screen: string; line: Line }>();
  for (const s of [...g.screens].sort((a, b) => byDepth(a.id, b.id))) {
    for (const l of s.lines) if (!firsts.has(l.roleId)) firsts.set(l.roleId, { screen: s.id, line: l });
  }
  const voices = [...view.speakers].sort((a, b) => b.lines - a.lines).map((v): Voice => {
    const first = firsts.get(v.id);
    return first === undefined ? v : { ...v, first };
  });

  const colChars = cols.map((c) => c.reduce((a, id) => a + (screen.get(id)?.lines.reduce((b, l) => b + l.text.length, 0) ?? 0), 0));
  const depthOrder = cols.flat();
  const haystack = g.screens.map((s) => ({
    id: s.id,
    title: s.title.toLowerCase(),
    hay: [s.id, s.happens, locationName(s.locationId), ...s.roleIds.map(roleName), ...s.lines.map((l) => l.text)].join(" \n ").toLowerCase(),
  }));
  const start = g.start !== undefined && screen.has(g.start) ? g.start : (cols[0]?.[0] ?? "");
  return {
    view,
    screen,
    room,
    cols,
    row,
    beat,
    out,
    inbound,
    edges,
    maxBeat,
    start,
    endings,
    voices,
    flags,
    colChars,
    maxColChars: Math.max(1, ...colChars),
    depthOrder,
    haystack,
    roleName,
    locationName,
    when: (x) => whenWords(g, x),
    sets: (a) => setWords(g, a),
  };
}

/** Does a screen answer the voice or flag filter? Every screen does when none is set. */
export function matches(m: RoomModel, f: Filter, id: string): boolean {
  if (f === null) return true;
  const s = m.screen.get(id);
  if (s === undefined) return false;
  if (f.kind === "voice") return s.lines.some((l) => l.roleId === f.id);
  return usesOf(s).some((u) => leavesOf(u.when).some((x) => x.flag === f.id) || (u.sets ?? []).some((a) => a.flag === f.id));
}

/** The speakers of a screen, each once, in line order. */
export const speakersOf = (s: Screen): readonly string[] => [...new Set(s.lines.map((l) => l.roleId))];

/** The flags a screen touches: a read (`when`) or a write (`sets`), one entry per flag and way. */
export function flagsOf(s: Screen): readonly { readonly flag: string; readonly way: "read" | "write"; readonly cond?: Expr; readonly assign?: Assign }[] {
  const seen = new Map<string, { flag: string; way: "read" | "write"; cond?: Expr; assign?: Assign }>();
  for (const c of usesOf(s)) {
    for (const x of leavesOf(c.when)) seen.set(`${x.flag}|r`, { flag: x.flag, way: "read", cond: x });
    for (const a of c.sets ?? []) seen.set(`${a.flag}|w`, { flag: a.flag, way: "write", assign: a });
  }
  return [...seen.values()];
}

export type Hit = { readonly id: string; readonly inTitle: boolean };

/** Find: every token in a title or the haystack; an exact id first, then title hits, then by beat. */
export function find(m: RoomModel, q: string, limit = 14): { readonly hits: readonly Hit[]; readonly total: number } {
  const query = q.trim().toLowerCase();
  if (query === "") return { hits: [], total: 0 };
  const toks = query.split(/\s+/).filter(Boolean);
  const all = m.haystack.filter((x) => toks.every((t) => x.title.includes(t) || x.hay.includes(t)));
  const rank = (x: (typeof all)[number]): number => (x.id === query ? 0 : 2) - (toks.every((t) => x.title.includes(t)) ? 1 : 0);
  const hits = all
    .map((x) => ({ x, r: rank(x) }))
    .sort((a, b) => a.r - b.r || (m.beat.get(a.x.id) ?? 0) - (m.beat.get(b.x.id) ?? 0))
    .slice(0, limit)
    .map(({ x }) => ({ id: x.id, inTitle: x.title.includes(toks[0] ?? "") }));
  return { hits, total: all.length };
}

/** The portrait a line plays with, and the words for a pose nobody drew. */
export function poseOf(g: RoomView["game"], l: Line): { readonly pose: string; readonly plays?: string; readonly missing?: string } {
  const pose = l.pose ?? "neutral";
  const plays = portraitFor(g.roles.find((r) => r.id === l.roleId), l.pose)?.pose;
  if (plays === pose) return { pose, plays };
  return plays === undefined ? { pose, missing: "not drawn · no portrait plays" } : { pose, plays, missing: `not drawn · ${plays} plays` };
}

/** The heading over a screen's ways on: a screen nobody chooses on has routes, and an ending has neither. */
export function waysHead(s: Screen): { readonly text: string; readonly count?: number } {
  if (s.ending !== undefined) return { text: "Ending" };
  return s.choices.length === 0 && s.next !== undefined ? { text: "Routes", count: s.next.length } : { text: "Choices", count: s.choices.length };
}
