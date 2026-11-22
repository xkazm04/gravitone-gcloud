import { z } from "zod";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Store } from "@gt/kernel/store";

import { agentTurnId, INBOX_WAIT_MAX_S, readInbox } from "../../../../lib/chat/inbox.ts";
import { appendTurn, currentThread, heldAgentAt, saidIn } from "../../../../lib/chat/relay.ts";
import { MOODBOARD_DEFAULT, MOODBOARD_TECHNIQUES } from "../../../../lib/reel/moodboard.ts";
import { parseReelAgentTurn, TURN_BOUNDS, TURN_DOORS } from "../../../(studio)/reels/new/_agent/door.ts";
import { AGENT_PIECE_KINDS, GATE_FLOORS, PROPOSAL_VERBS, REEL_CHAT } from "../../../(studio)/reels/new/_agent/kinds.ts";
import { defineOp, READS, WRITES, type McpToolSpec, type Obj } from "../op.ts";
import type { Agent } from "../principal.ts";

// THE NEW-REEL CONVERSATION ON THE AGENT DOOR (WP-C, 2026-11-22). An outside agent (`/reel-agent`) reads the person's
// lines on /reels/new and answers with turns the page renders beside the draft card: the canvas's relay
// (./canvas.ts), over the shared chat (lib/chat/) and this surface's own wire (app/(studio)/reels/new/_agent/kinds.ts).
//
//   reel_inbox  LONG-POLL (read): the person's turns newer than `after`, each with the draft card as they saw it.
//   reel_guide  (read) the vocabulary a turn may use, from the wire's constants and the door's own schemas.
//   reel_turn   (launch, write) one agent turn onto the current thread. It files proposals; it never runs one: the
//               person's press runs the page's act (fill the card, make a moodboard on the seat, create the reel).

type TurnArgs = { readonly turn: Readonly<Record<string, unknown>>; readonly check?: boolean | undefined };

/** Hold one agent turn to the door and file it on the current thread. Nothing it proposes runs. */
export function fileReelTurn(store: Store, a: TurnArgs, agent: Agent, nowMs = Date.now()): Result<Obj> {
  const thread = currentThread(store, REEL_CHAT, agent.actor);
  if (!thread.ok) return thread;
  // The bookkeeping fields, filled only when the agent left them out; a retry under a held id keeps the held `at`.
  const id = typeof a.turn["id"] === "string" ? a.turn["id"] : agentTurnId(nowMs);
  const held = heldAgentAt(store, REEL_CHAT, thread.value, id);
  if (!held.ok) return held;
  const p = parseReelAgentTurn({ from: "agent", at: held.value ?? new Date(nowMs).toISOString(), ...a.turn, id });
  if (!p.ok) return p;
  const { turn, dropped } = p.value;
  if (turn.replyTo !== undefined) {
    const said = saidIn(store, REEL_CHAT, thread.value, turn.replyTo);
    if (!said.ok) return said;
    if (!said.value) return err("not-found", `reel_turn: replyTo ${turn.replyTo} is no message of the current thread ${thread.value}; answer one the inbox returned`);
  }
  const out = { thread: thread.value, turnId: turn.id, dropped, pieces: turn.pieces.length, proposals: turn.pieces.filter((x) => x.kind === "proposal").length };
  if (a.check === true) return ok({ ...out, filed: false, checked: true });
  const filed = appendTurn(store, REEL_CHAT, { thread: thread.value, turn }, agent.actor);
  if (!filed.ok) return filed;
  return ok({ ...out, filed: true, seq: filed.value.seq, appended: filed.value.appended });
}

let guideCache: Obj | undefined;

/** The vocabulary, read from the wire's constants and the door's own schemas: nothing here is written twice. */
export function reelChatGuide(): Obj {
  if (guideCache !== undefined) return guideCache;
  const schemas = (doors: Readonly<Record<string, z.ZodType>>): Obj => Object.fromEntries(Object.entries(doors).map(([k, s]) => [k, z.toJSONSchema(s)]));
  guideCache = {
    events: REEL_CHAT.events,
    pieceKinds: AGENT_PIECE_KINDS,
    proposalVerbs: PROPOSAL_VERBS,
    spends: ["moodboard"],
    moodboard: { techniques: MOODBOARD_TECHNIQUES, default: MOODBOARD_DEFAULT, images: 3, t3: "draws from the draft's frame transcript (here.draft.transcript, text only: no image is attached); refused without one" },
    gateFloors: GATE_FLOORS,
    bounds: TURN_BOUNDS,
    here: z.toJSONSchema(TURN_DOORS.here),
    pieces: schemas(TURN_DOORS.pieces),
    proposals: schemas(TURN_DOORS.proposals),
  };
  return guideCache;
}

export const REEL_CHAT_READ_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: "read",
    op: "reel_inbox",
    title: "New-reel inbox (long-poll)",
    description: "Wait up to waitS (0..25) s for a /reels/new message newer than after (none given: the current thread's unanswered ones), then answer each with its seq, the draft card the person saw, and any answer. Pass next back.",
    input: z.object({ after: z.number().int().min(0).optional(), waitS: z.number().int().min(0).max(INBOX_WAIT_MAX_S).optional() }).strict(),
    annotations: READS,
    writes: false,
    run: async (a, { deps }) => {
      const s = deps.store();
      return s.ok ? readInbox(s.value, REEL_CHAT, a) : s;
    },
  }),
  defineOp({
    family: "read",
    op: "reel_guide",
    title: "New-reel vocabulary",
    description: "What a /reels/new turn may hold: piece kinds, the proposal verbs (draft, moodboard, create) with each input's JSON Schema, moodboard techniques, the continuity gate's floors, and the bounds.",
    input: z.object({}).strict(),
    annotations: READS,
    writes: false,
    run: () => ok(reelChatGuide()),
  }),
];

export const REEL_CHAT_LAUNCH_OPS: readonly McpToolSpec[] = [
  defineOp({
    family: "launch",
    op: "reel_turn",
    title: "Answer on /reels/new",
    description: "Answer the person on /reels/new with one turn (shape: reel_guide): text and proposals they may accept (draft, moodboard, create). A bad piece is dropped and named; no proposal runs. check:true files nothing.",
    input: z.object({ turn: z.record(z.string(), z.unknown()), check: z.boolean().optional() }).strict(),
    annotations: WRITES,
    writes: true,
    run: (a, { deps, agent }) => {
      const s = deps.store();
      return s.ok ? fileReelTurn(s.value, a, agent) : s;
    },
  }),
];
