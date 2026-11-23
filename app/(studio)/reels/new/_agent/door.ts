import "server-only";

// THE NEW-REEL TURN DOOR - zod over the wire in ./kinds.ts (WP-C). A user turn is whole or refused; an agent turn keeps
// what parses, names what it cut in `dropped` (one bad proposal costs the agent that piece, not the turn), and is
// refused whole when its frame is broken or nothing is left. An agent may send text and proposals only: an image
// piece is the moodboard job's, filed by lib/producers/reelMoodboard.ts through the same relay.
//
// The draft's own rules (parseIdea: title 1-70, a hook of 1-90 ending "?", a path of 40+) are NOT judged here: the
// person's accept is, so the card shows the sentence that refused it where the press happened.
import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";

import { MOODBOARD_TECHNIQUES, TRANSCRIPT_MAX } from "../../../../../lib/reel/moodboard.ts";
import { AGENT_PIECE_KINDS, PIECE_KINDS, PROPOSAL_VERBS, type AgentTurn, type Draft, type Dropped, type GateEstimate, type Piece, type Proposal, type ProposalVerb, type UserTurn } from "./kinds.ts";

/** What one agent turn may hold. gt_read reel_guide publishes these. */
export const TURN_BOUNDS = { pieces: 12, text: 4000, why: 400, plan: 1200 } as const;

const turnId = z.string().regex(/^[a-z0-9-]{1,64}$/, "an id is 1-64 of a-z, 0-9 and -");
const iso = z.iso.datetime({ offset: true });
const sha = z.string().regex(/^[0-9a-f]{64}$/, "a blob sha256 is 64 lowercase hex");
const count = z.number().int().min(0).max(100_000);
const gate = z.strictObject({ steps: count, onScreen: count, leadChanges: count, overtakes: count, events: count }) satisfies z.ZodType<GateEstimate>;
const technique = z.enum(MOODBOARD_TECHNIQUES);
const moodImage = z.strictObject({ sha, mime: z.literal("image/png"), technique, n: z.number().int().min(1).max(9) });

// The card's fields at their outer bounds: the form's, before parseIdea's own.
const draft = z.strictObject({
  title: z.string().max(200),
  hook: z.string().max(200),
  path: z.string().max(4000),
  slug: z.string().max(80),
  plan: z.string().max(TURN_BOUNDS.plan).optional(),
  gate: gate.optional(),
  transcript: z.string().max(TRANSCRIPT_MAX).optional(),
  pick: moodImage.optional(),
});

const here = z.strictObject({ draft });

/** The card as the person left it between turns (`reel-chat.draft`): whole or refused, at the turn's own bounds. */
export function parseReelDraft(raw: unknown): Result<Draft> {
  const p = parseAt("reel-chat.draft", draft, raw);
  if (!p.ok) return p;
  const d: Draft = p.value;
  return ok(d);
}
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
export function parseReelUserTurn(raw: unknown): Result<UserTurn> {
  const p = parseAt("reel-chat.say", userTurn, raw);
  if (!p.ok) return p;
  const t: UserTurn = p.value;
  return ok(t);
}

/* ── the agent's turn ────────────────────────────────────────────────────── */

/** Each verb's input: what its accept takes. gt_read reel_guide publishes their JSON Schemas. */
export const PROPOSAL_INPUTS = {
  draft: z.strictObject({ title: z.string().min(1).max(200), hook: z.string().min(1).max(200), path: z.string().min(1).max(4000), slug: z.string().max(80).optional(), plan: z.string().max(TURN_BOUNDS.plan).optional(), gate: gate.optional(), transcript: z.string().max(TRANSCRIPT_MAX).optional() }),
  moodboard: z.strictObject({ technique: technique.optional() }),
  create: z.strictObject({}),
} as const satisfies Record<ProposalVerb, z.ZodObject>;

const envelope = z.strictObject({
  id: turnId,
  from: z.literal("agent"),
  at: iso,
  replyTo: turnId.optional(),
  pieces: z.array(z.unknown()).min(1).max(TURN_BOUNDS.pieces),
});

const PIECE_DOORS = {
  text: z.strictObject({ kind: z.literal("text"), text: z.string().min(1).max(TURN_BOUNDS.text) }),
  proposal: z.strictObject({ kind: z.literal("proposal"), proposal: z.strictObject({ id: turnId, verb: z.enum(PROPOSAL_VERBS), input: z.unknown(), why: z.string().min(1).max(TURN_BOUNDS.why) }) }),
} as const;

/** The door's schemas, for the guide: what this file enforces, not a copy. */
export const TURN_DOORS = { pieces: PIECE_DOORS, here, proposals: PROPOSAL_INPUTS } as const;

const kindOf = (raw: unknown): string | undefined => {
  const v = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)["kind"] : undefined;
  return typeof v === "string" ? v : undefined;
};

function judgePiece(raw: unknown, at: string, proposalIds: Set<string>): { readonly piece: Piece | null; readonly dropped?: Dropped } {
  const kind = kindOf(raw);
  const gone = (reason: string) => ({ piece: null, dropped: { at, reason } });
  if (kind === "image") return gone("an image piece is the moodboard job's: propose `moodboard` and the job files the images");
  if (kind !== "text" && kind !== "proposal") return gone(`a piece's kind is one of ${AGENT_PIECE_KINDS.join(", ")} (the page draws ${PIECE_KINDS.join(", ")})`);
  if (kind === "text") {
    const p = parseAt(at, PIECE_DOORS.text, raw);
    return p.ok ? { piece: p.value } : gone(p.error.message);
  }
  const p = parseAt(at, PIECE_DOORS.proposal, raw);
  if (!p.ok) return gone(p.error.message);
  const { id, verb, why } = p.value.proposal;
  if (proposalIds.has(id)) return gone(`proposal id ${id} is used twice in this turn`);
  const input = parseAt(`${at}.proposal.input`, PROPOSAL_INPUTS[verb], p.value.proposal.input);
  if (!input.ok) return gone(input.error.message);
  proposalIds.add(id);
  // The verb and the input it parsed through belong together by PROPOSAL_INPUTS[verb]; TS cannot see the pairing.
  return { piece: { kind: "proposal", proposal: { id, verb, input: input.value, why } as Proposal } };
}

/** The agent's turn: what parses, and what was cut by position. An empty-after-cuts turn is refused. */
export function parseReelAgentTurn(raw: unknown): Result<{ readonly turn: AgentTurn; readonly dropped: readonly Dropped[] }> {
  const env = parseAt("reel-chat.turn", envelope, raw);
  if (!env.ok) return env;
  const dropped: Dropped[] = [];
  const proposalIds = new Set<string>();
  const pieces: Piece[] = [];
  env.value.pieces.forEach((x, i) => {
    const c = judgePiece(x, `pieces[${i}]`, proposalIds);
    if (c.dropped !== undefined) dropped.push(c.dropped);
    if (c.piece !== null) pieces.push(c.piece);
  });
  if (pieces.length === 0) {
    const said = dropped.map((d) => `${d.at} (${d.reason})`).join("; ");
    return err("invalid", `reel-chat.turn: every piece was cut, so nothing is filed: ${said}`, { detail: "reel-chat.turn" });
  }
  const { id, at, replyTo } = env.value;
  return ok({ turn: { id, from: "agent", at, ...(replyTo === undefined ? {} : { replyTo }), pieces }, dropped });
}
