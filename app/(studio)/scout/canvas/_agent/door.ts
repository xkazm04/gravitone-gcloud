import "server-only";

// THE CANVAS TURN DOOR - zod over the wire in ./kinds.ts (spark canvas-agent). A user turn is whole or refused; an
// agent turn keeps what parses and resolves, names what it cut in `dropped`, and has its tally rows filled from the
// scene. Proposal inputs parse through ../_port/inputs.ts PORT_INPUTS, the screen's own doors, and every id a piece,
// a view op or a proposal names resolves against the live scene (./place.ts, ./resolve.ts) or is cut.
//
// The cut is per piece and per view op: one phantom id costs the agent that piece, not the turn. Inside a places
// or a media piece the cut is per entry (a chip row with one stale chip still says the rest); inside a proposal it is
// the whole proposal, because a write with one id taken out is a different write. The envelope is not cut: a turn
// whose frame is broken, or that is past a bound, is refused whole, and so is one left with no piece.
import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";

import type { Scene } from "../_canvas/scene/types.ts";
import { BLOCK_KINDS, ITEM_STATES } from "../_canvas/tables.ts";
import { PORT_INPUTS } from "../_port/inputs.ts";
import { PIECE_KINDS, PLACE_TYPES, PROPOSAL_VERBS, SURFACE_KINDS, TALLY_METRICS, VIEW_OPS, type AgentTurn, type Dropped, type Piece, type PieceKind, type PlaceRef, type Proposal, type UserTurn, type ViewOp, type ViewOpName } from "./kinds.ts";
import { resolvePlace } from "./place.ts";
import { placeFault, proposalFault, viewFault, type Known } from "./resolve.ts";
import { tallyRows } from "./tally.ts";

export type { Known } from "./resolve.ts";

/** What one agent turn may hold. gt_canvas guide publishes these. */
export const TURN_BOUNDS = { pieces: 24, view: 12, placesPerPiece: 20, mediaNodes: 24, text: 4000, why: 400 } as const;

const turnId = z.string().regex(/^[a-z0-9-]{1,64}$/, "an id is 1-64 of a-z, 0-9 and -");
const iso = z.iso.datetime({ offset: true });
export const placeRef = z.strictObject({ type: z.enum(PLACE_TYPES), id: z.string().min(1).max(300) });
const lens = z.enum([...ITEM_STATES, "night", "waits", "dead"]);
const level = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const production = z.string().min(1).max(120);

const here = z.strictObject({
  level,
  cam: z.strictObject({ x: z.number(), y: z.number(), z: z.number() }),
  sel: placeRef.nullable(),
  sheet: z.boolean(),
  lens: lens.nullable(),
  surface: z.enum(SURFACE_KINDS).optional(),
  production: production.optional(),
});

const answer = z.strictObject({ proposal: turnId, outcome: z.enum(["accepted", "dismissed", "failed"]), error: z.string().max(2000).optional() });

const userTurn = z
  .strictObject({
    id: turnId,
    from: z.literal("user"),
    at: iso,
    text: z.string().max(TURN_BOUNDS.text).refine((s) => s.trim() !== "", "a text is not blank").optional(),
    here,
    answer: answer.optional(),
  })
  .refine((t) => t.text !== undefined || t.answer !== undefined, "a user turn says something or answers a proposal");

/** The person's turn: whole or refused. */
export function parseUserTurn(raw: unknown): Result<UserTurn> {
  const p = parseAt("canvas.say", userTurn, raw);
  if (!p.ok) return p;
  const t: UserTurn = p.value;
  return ok(t);
}

/* ── the agent's turn ────────────────────────────────────────────────────── */

const envelope = z.strictObject({
  id: turnId,
  from: z.literal("agent"),
  at: iso,
  replyTo: turnId.optional(),
  pieces: z.array(z.unknown()).min(1).max(TURN_BOUNDS.pieces),
  view: z.array(z.unknown()).max(TURN_BOUNDS.view).optional(),
});

const PIECE_DOORS = {
  text: z.strictObject({ kind: z.literal("text"), text: z.string().min(1).max(TURN_BOUNDS.text) }),
  places: z.strictObject({ kind: z.literal("places"), places: z.array(placeRef).min(1).max(TURN_BOUNDS.placesPerPiece) }),
  media: z.strictObject({ kind: z.literal("media"), nodes: z.array(z.string().min(1).max(200)).min(1).max(TURN_BOUNDS.mediaNodes) }),
  // `rows` is admitted only to be replaced: the door names the replacement instead of refusing the piece.
  tally: z.strictObject({ kind: z.literal("tally"), metric: z.enum(TALLY_METRICS), scope: placeRef.optional(), rows: z.unknown().optional() }),
  proposal: z.strictObject({ kind: z.literal("proposal"), proposal: z.strictObject({ id: turnId, verb: z.enum(PROPOSAL_VERBS), input: z.unknown(), why: z.string().min(1).max(TURN_BOUNDS.why) }) }),
} as const satisfies Record<PieceKind, z.ZodObject>;

const VIEW_DOORS = {
  locate: z.strictObject({ op: z.literal("locate"), place: placeRef, sheet: z.boolean().optional() }),
  level: z.strictObject({ op: z.literal("level"), level }),
  home: z.strictObject({ op: z.literal("home") }),
  zoom: z.strictObject({ op: z.literal("zoom"), by: z.number().min(0.25).max(4) }),
  lens: z.strictObject({ op: z.literal("lens"), lens: lens.optional() }),
  find: z.strictObject({ op: z.literal("find"), q: z.string().min(1).max(200) }),
  surface: z.strictObject({ op: z.literal("surface"), surface: z.enum(SURFACE_KINDS), place: placeRef.optional(), block: z.enum(BLOCK_KINDS).optional(), production: production.optional() }),
  close: z.strictObject({ op: z.literal("close"), what: z.enum(["surface", "sheet", "all"]) }),
  blocker: z.strictObject({ op: z.literal("blocker"), dir: z.union([z.literal(1), z.literal(-1)]) }),
  node: z.strictObject({ op: z.literal("node"), production, node: z.string().min(1).max(200).optional() }),
  tray: z.strictObject({ op: z.literal("tray"), open: z.boolean() }),
  "swap-preview": z.strictObject({ op: z.literal("swap-preview"), production, core: z.string().min(1).max(120) }),
} as const satisfies Record<ViewOpName, z.ZodObject>;

/** The door's schemas, for gt_canvas guide's JSON Schemas: the guide shows what this file enforces, not a copy. */
export const TURN_DOORS = { pieces: PIECE_DOORS, view: VIEW_DOORS, here } as const;

const kindOf = (raw: unknown, field: "kind" | "op"): string | undefined => {
  const v = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)[field] : undefined;
  return typeof v === "string" ? v : undefined;
};
const isPieceKind = (k: string | undefined): k is PieceKind => k !== undefined && (PIECE_KINDS as readonly string[]).includes(k);
const isViewOp = (k: string | undefined): k is ViewOpName => k !== undefined && (VIEW_OPS as readonly string[]).includes(k);

/** The refs of a list that resolve; the rest named in `dropped` by their position. */
function keepResolved<T>(list: readonly T[], at: string, fault: (x: T) => string | null, dropped: Dropped[]): T[] {
  const kept: T[] = [];
  list.forEach((x, j) => {
    const f = fault(x);
    if (f === null) kept.push(x);
    else dropped.push({ at: `${at}[${j}]`, reason: f });
  });
  return kept;
}

type Cut = { readonly piece: Piece | null; readonly dropped: readonly Dropped[] };

function judgePiece(raw: unknown, at: string, scene: Scene, known: Known, proposalIds: Set<string>): Cut {
  const kind = kindOf(raw, "kind");
  if (!isPieceKind(kind)) return { piece: null, dropped: [{ at, reason: `a piece's kind is one of ${PIECE_KINDS.join(", ")}` }] };
  const dropped: Dropped[] = [];
  const gone = (reason: string): Cut => ({ piece: null, dropped: [...dropped, { at, reason }] });
  switch (kind) {
    case "text": {
      const p = parseAt(at, PIECE_DOORS.text, raw);
      return p.ok ? { piece: p.value, dropped } : gone(p.error.message);
    }
    case "places": {
      const p = parseAt(at, PIECE_DOORS.places, raw);
      if (!p.ok) return gone(p.error.message);
      const places = keepResolved<PlaceRef>(p.value.places, `${at}.places`, (r) => placeFault(scene, r), dropped);
      return places.length > 0 ? { piece: { kind, places }, dropped } : gone("no place in it is on the map");
    }
    case "media": {
      const p = parseAt(at, PIECE_DOORS.media, raw);
      if (!p.ok) return gone(p.error.message);
      const nodes = keepResolved(p.value.nodes, `${at}.nodes`, (id) => (scene.itemBy.has(id) ? null : `no item ${id} on the map`), dropped);
      return nodes.length > 0 ? { piece: { kind, nodes }, dropped } : gone("no node in it is on the map");
    }
    case "tally": {
      const p = parseAt(at, PIECE_DOORS.tally, raw);
      if (!p.ok) return gone(p.error.message);
      const { metric, scope } = p.value;
      const sc = scope === undefined ? null : resolvePlace(scene, scope);
      if (scope !== undefined && sc === null) return gone(`${at}.scope: no ${scope.type} ${scope.id} on the map`);
      if (p.value.rows !== undefined) dropped.push({ at: `${at}.rows`, reason: `a tally's rows are the server's count of ${metric}; replaced` });
      return { piece: { kind, metric, ...(scope === undefined ? {} : { scope }), rows: tallyRows(scene, metric, sc ?? undefined) }, dropped };
    }
    case "proposal": {
      const p = parseAt(at, PIECE_DOORS.proposal, raw);
      if (!p.ok) return gone(p.error.message);
      const { id, verb, why } = p.value.proposal;
      if (proposalIds.has(id)) return gone(`proposal id ${id} is used twice in this turn`);
      const input = parseAt(`${at}.proposal.input`, PORT_INPUTS[verb], p.value.proposal.input);
      if (!input.ok) return gone(input.error.message);
      // The verb and the input it parsed through belong together by PORT_INPUTS[verb]; TS cannot see the pairing.
      const proposal = { id, verb, input: input.value, why } as Proposal;
      const fault = proposalFault(scene, proposal, known);
      if (fault !== null) return gone(`${at}.proposal.input: ${fault}`);
      proposalIds.add(id);
      return { piece: { kind, proposal }, dropped };
    }
  }
}

function judgeView(raw: unknown, at: string, scene: Scene, known: Known): { readonly op: ViewOp | null; readonly reason?: string } {
  const name = kindOf(raw, "op");
  if (!isViewOp(name)) return { op: null, reason: `a view op is one of ${VIEW_OPS.join(", ")}` };
  const p = parseAt(at, VIEW_DOORS[name], raw);
  if (!p.ok) return { op: null, reason: p.error.message };
  // The op and its door belong together by VIEW_DOORS[name], as the proposal's verb and input do.
  const op = p.value as ViewOp;
  const fault = viewFault(scene, op, known);
  return fault === null ? { op } : { op: null, reason: fault };
}

/** The agent's turn: what parses and resolves, and what was cut by position. An empty-after-cuts turn is refused. */
export function parseAgentTurn(raw: unknown, scene: Scene, known: Known = {}): Result<{ readonly turn: AgentTurn; readonly dropped: readonly Dropped[] }> {
  const env = parseAt("canvas.turn", envelope, raw);
  if (!env.ok) return env;
  const dropped: Dropped[] = [];
  const proposalIds = new Set<string>();
  const pieces: Piece[] = [];
  env.value.pieces.forEach((x, i) => {
    const c = judgePiece(x, `pieces[${i}]`, scene, known, proposalIds);
    dropped.push(...c.dropped);
    if (c.piece !== null) pieces.push(c.piece);
  });
  const view: ViewOp[] = [];
  (env.value.view ?? []).forEach((x, i) => {
    const v = judgeView(x, `view[${i}]`, scene, known);
    if (v.op !== null) view.push(v.op);
    else dropped.push({ at: `view[${i}]`, reason: v.reason ?? "refused" });
  });
  if (pieces.length === 0) {
    const said = dropped.map((d) => `${d.at} (${d.reason})`).join("; ");
    return err("invalid", `canvas.turn: every piece was cut, so nothing is filed: ${said}`, { detail: "canvas.turn" });
  }
  const { id, at, replyTo } = env.value;
  const turn: AgentTurn = { id, from: "agent", at, ...(replyTo === undefined ? {} : { replyTo }), pieces, ...(view.length === 0 ? {} : { view }) };
  return ok({ turn, dropped });
}
