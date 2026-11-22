import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Store } from "@gt/kernel/store";

import { parseAgentTurn, placeRef, TURN_BOUNDS, TURN_DOORS } from "../../../(studio)/scout/canvas/_agent/door.ts";
import { CANVAS_CHAT, CANVAS_EVENTS, PIECE_KINDS, PLACE_TYPES, PROPOSAL_VERBS, SURFACE_KINDS, TALLY_METRICS, VIEW_OPS } from "../../../(studio)/scout/canvas/_agent/kinds.ts";
import { PORT_INPUTS } from "../../../(studio)/scout/canvas/_port/inputs.ts";
import { appendCanvasTurn, canvasEvents, currentThread, heldAgentAt, threadTurns, THREAD_SCAN } from "../../../(studio)/scout/canvas/_live/thread.ts";
import { agentTurnId, INBOX_WAIT_MAX_S, POLL_MS, readInbox, type InboxArgs } from "../../../../lib/chat/inbox.ts";
import { defineOp, READS, WRITES, type McpToolSpec, type Obj } from "../op.ts";
import type { Agent } from "../principal.ts";
import { canvasSide, ITEMS_MAX, loadCanvas, projectCanvas } from "./canvasView.ts";

// THE SCOUT CANVAS ON THE AGENT DOOR (spark canvas-agent). An outside agent (`/canvas-agent`) reads the person's
// canvas messages and answers with turns the canvas renders: the /audio relay (./audioStudio.ts), over the canvas's
// own wire (app/(studio)/scout/canvas/_agent/kinds.ts).
//
//   inbox  LONG-POLL (read): the person's turns newer than `after`, each with its `here`; writes nothing.
//   view   (read) the scene, projected small (./canvasView.ts): every row with its PlaceRef; items per place, paged.
//   guide  (read) the vocabulary a turn may use, derived from kinds.ts and the door's own schemas.
//   turn   (launch, write) one agent turn through the canvas turn door onto the current thread. It files
//                 proposals; it never runs one - the person's press runs the screen's act in the browser.

export { INBOX_WAIT_MAX_S, POLL_MS } from "../../../../lib/chat/inbox.ts";

/** The long-poll: what is new after `after` (none given: what waits in the current thread). The shared chat's inbox
 *  (../../chat/inbox.ts) over the canvas surface. */
export function readCanvasInbox(store: Store, a: InboxArgs, pollMs = POLL_MS): Promise<Result<Obj>> {
  return readInbox(store, CANVAS_CHAT, a, pollMs);
}

type TurnArgs = { readonly turn: Readonly<Record<string, unknown>>; readonly check?: boolean | undefined };

/** Build the scene, hold one agent turn to the door, file it on the current thread. Nothing it proposes runs. */
export async function fileCanvasTurn(store: Store, loadSide: () => ReturnType<typeof canvasSide>, a: TurnArgs, agent: Agent, nowMs = Date.now()): Promise<Result<Obj>> {
  const loaded = await loadCanvas(await loadSide());
  if (!loaded.ok) return loaded;
  const thread = currentThread(store, agent.actor);
  if (!thread.ok) return thread;
  // The bookkeeping fields, filled only when the agent left them out; a retry under a held id keeps the held `at`.
  const id = typeof a.turn["id"] === "string" ? a.turn["id"] : agentTurnId(nowMs);
  const held = heldAgentAt(store, thread.value, id);
  if (!held.ok) return held;
  const raw = { from: "agent", at: held.value ?? new Date(nowMs).toISOString(), ...a.turn, id };
  const { view, cores } = loaded.value;
  const p = parseAgentTurn(raw, loaded.value.scene, { notes: view.notes.map((n) => n.id), ...(cores === undefined ? {} : { cores: cores.map((c) => c.id) }) });
  if (!p.ok) return p;
  const { turn, dropped } = p.value;
  if (turn.replyTo !== undefined) {
    const r = canvasEvents(store, { types: [CANVAS_EVENTS.say], thread: thread.value, order: "desc", limit: THREAD_SCAN });
    if (!r.ok) return r;
    if (!threadTurns(r.value.events).some((x) => x.turn.id === turn.replyTo)) return err("not-found", `gt_canvas turn: replyTo ${turn.replyTo} is no message of the current thread ${thread.value}; answer one the inbox returned`);
  }
  const said = { thread: thread.value, turnId: turn.id, dropped, pieces: turn.pieces.length, proposals: turn.pieces.filter((x) => x.kind === "proposal").length, view: turn.view?.length ?? 0 };
  if (a.check === true) return ok({ ...said, filed: false, checked: true });
  const filed = appendCanvasTurn(store, { thread: thread.value, turn }, agent.actor);
  if (!filed.ok) return filed;
  return ok({ ...said, filed: true, seq: filed.value.seq, appended: filed.value.appended });
}

let guideCache: Obj | undefined;

/** The vocabulary, read from the wire's constants and the door's own schemas: nothing here is written twice. */
export function canvasGuide(): Obj {
  if (guideCache !== undefined) return guideCache;
  const schemas = <K extends string>(doors: Readonly<Record<K, z.ZodType>>): Obj => Object.fromEntries(Object.entries<z.ZodType>(doors).map(([k, s]) => [k, z.toJSONSchema(s)]));
  guideCache = {
    events: CANVAS_EVENTS,
    placeTypes: PLACE_TYPES,
    surfaces: SURFACE_KINDS,
    viewOps: VIEW_OPS,
    pieceKinds: PIECE_KINDS,
    tallyMetrics: TALLY_METRICS,
    proposalVerbs: PROPOSAL_VERBS,
    bounds: TURN_BOUNDS,
    here: z.toJSONSchema(TURN_DOORS.here),
    pieces: schemas(TURN_DOORS.pieces),
    view: schemas(TURN_DOORS.view),
    proposals: schemas(PORT_INPUTS),
  };
  return guideCache;
}

export const CANVAS_READ_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: "canvas",
    op: "inbox",
    title: "Canvas inbox (long-poll)",
    description: "Wait up to waitS (0..25) s for a canvas message newer than after (none given: the current thread's unanswered ones), then answer each with its thread, seq, here and answer, the current thread and the head. Pass next back.",
    input: z.object({ after: z.number().int().min(0).optional(), waitS: z.number().int().min(0).max(INBOX_WAIT_MAX_S).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async (a, { deps }) => {
      const s = deps.store();
      return s.ok ? readCanvasInbox(s.value, a) : s;
    },
  }),
  defineOp({
    family: "canvas",
    op: "view",
    title: "Scout canvas, projected",
    description: "The scout map now: basins, provinces, rivers with counts, blockers by kind, open packets, notes, goal, split, caps and refusals, productions; every row with its place ref. place lists that place's items, paged by limit and cursor.",
    input: z.object({ place: placeRef.optional(), limit: z.number().int().min(1).max(ITEMS_MAX).optional(), cursor: z.number().int().min(0).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async (a, { deps }) => {
      const l = await loadCanvas(await canvasSide(deps));
      return l.ok ? projectCanvas(l.value, a) : l;
    },
  }),
  defineOp({
    family: "canvas",
    op: "guide",
    title: "Canvas vocabulary",
    description: "What a canvas turn may hold, read from the wire and the door: place types, view ops, piece kinds, tally metrics, proposal verbs with each one's input JSON Schema, and the bounds.",
    input: z.object({}).strict(),
    annotations: READS,
    writes: false,
    run: () => ok(canvasGuide()),
  }),
];

export const CANVAS_LAUNCH_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: "canvas",
    op: "turn",
    title: "Answer on the canvas",
    description: "Answer the person on the scout canvas with one turn (shape: op guide): text, place chips, media, tallies, proposals they may accept, view ops. An id not on the live map is dropped and named; no proposal runs. check:true files nothing.",
    input: z.object({ turn: z.record(z.string(), z.unknown()), check: z.boolean().optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: async (a, { deps, agent }) => {
      const s = deps.store();
      return s.ok ? fileCanvasTurn(s.value, () => canvasSide(deps), a, agent) : s;
    },
  }),
];
