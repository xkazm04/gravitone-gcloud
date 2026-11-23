// THE NEW-REEL CONVERSATION'S WIRE - client-safe and zod-free (WP-C, 2026-11-22; moved out of app/ in spark
// audio-compose-unify S3 WP7c, so the moodboard job (lib/producers/reelMoodboardActs.ts) files its turn without
// importing the route tree; app/(studio)/reels/new/_agent/kinds.ts re-exports it so the screen's imports stay put).
// An outside agent (Claude Code's `/reel-agent`) reads the person's lines over the MCP door (gt_read reel_inbox) and
// answers with a turn the page renders beside the draft card (gt_launch reel_turn). The frame and the relay are the
// shared chat's (@gt/domain/chat, lib/chat/); what is this surface's own is below: the draft the person sees (their
// `here`), the pieces, and three proposal verbs the person accepts. The zod door is the screen's _agent/door.ts.

import { CHAT_SURFACES, type AgentTurnOf, type ChatThread, type UserTurnOf } from "@gt/domain/chat";

import type { MoodboardTechnique } from "./moodboard.ts";

export type { Answer, Dropped } from "@gt/domain/chat";
export type { MoodboardTechnique };

export const REEL_CHAT = CHAT_SURFACES["reels-new"];

/* ── the draft card ──────────────────────────────────────────────────────── */

/** The continuity gate's measures (pipeline/REEL-DATA-PROMPT.md), as the agent estimates them before any table exists. */
export const GATE_KEYS = ["steps", "onScreen", "leadChanges", "overtakes", "events"] as const;
export type GateKey = (typeof GATE_KEYS)[number];
export type GateEstimate = { readonly [K in GateKey]: number };
/** The gate's floors and targets: ~60 steps, 5 on screen, 2 lead changes, ~15 overtakes, 5-15 dated events. */
export const GATE_FLOORS: GateEstimate = { steps: 60, onScreen: 5, leadChanges: 2, overtakes: 15, events: 5 };

/** One image of a moodboard: a blob in the kernel's store, served at /api/blob/<sha>. */
export type MoodImage = { readonly sha: string; readonly mime: "image/png"; readonly technique: MoodboardTechnique; readonly n: number };

/** The idea as the card holds it: the old form's four fields, the agent's sourcing plan and gate estimate, the pick. */
export type Draft = {
  readonly title: string;
  readonly hook: string;
  readonly path: string;
  /** Empty: the slug follows the title. */
  readonly slug: string;
  /** Where the table comes from: the source, its licence, what one row is. */
  readonly plan?: string;
  readonly gate?: GateEstimate;
  /** The frame written as text, region by region: what a t3 moodboard draws from (text only, no image attached). */
  readonly transcript?: string;
  /** The image the person picked from a moodboard: the look they lean to. */
  readonly pick?: MoodImage;
};

export const EMPTY_DRAFT: Draft = { title: "", hook: "", path: "", slug: "" };

/** What the person sees when they send: the card as it stands. */
export type Here = { readonly draft: Draft };

/* ── proposals: the person accepts, the page's act runs ──────────────────── */

export const PROPOSAL_VERBS = ["draft", "moodboard", "create"] as const;
export type ProposalVerb = (typeof PROPOSAL_VERBS)[number];

/** Fill or replace the card: title, hook and path whole (held to lib/reel/state.ts parseIdea at accept). */
export type DraftInput = { readonly title: string; readonly hook: string; readonly path: string; readonly slug?: string; readonly plan?: string; readonly gate?: GateEstimate; readonly transcript?: string };
/** Three concept images for the card as it stands, on the operator's ChatGPT seat. */
export type MoodboardInput = { readonly technique?: MoodboardTechnique };
/** The reel folder from the card as it stands, then its page. */
export type CreateInput = Readonly<Record<string, never>>;

export type Proposal =
  | { readonly id: string; readonly verb: "draft"; readonly input: DraftInput; readonly why: string }
  | { readonly id: string; readonly verb: "moodboard"; readonly input: MoodboardInput; readonly why: string }
  | { readonly id: string; readonly verb: "create"; readonly input: CreateInput; readonly why: string };

/** A proposal that spends: a moodboard is three image turns on the operator's ChatGPT seat. */
export const SPENDS = (p: Proposal): boolean => p.verb === "moodboard";

/* ── reply pieces ────────────────────────────────────────────────────────── */

export const PIECE_KINDS = ["text", "image", "proposal"] as const;
export type PieceKind = (typeof PIECE_KINDS)[number];
/** The kinds an agent may send: an image piece is the moodboard job's own. */
export const AGENT_PIECE_KINDS = ["text", "proposal"] as const satisfies readonly PieceKind[];

export type Piece =
  | { readonly kind: "text"; readonly text: string }
  /** A moodboard's images, filed by its job; `failed` names an image that did not land, in the job's words. */
  | { readonly kind: "image"; readonly images: readonly MoodImage[]; readonly job: string; readonly failed?: readonly string[] }
  | { readonly kind: "proposal"; readonly proposal: Proposal };

/* ── turns ───────────────────────────────────────────────────────────────── */

export type UserTurn = UserTurnOf<Here>;
export type AgentTurn = AgentTurnOf<Piece>;
export type ReelChatTurn = UserTurn | AgentTurn;
export type ReelChatThread = ChatThread<ReelChatTurn>;
