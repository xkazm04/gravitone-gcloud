// THE PART'S TRAIL (tiger C1): every write a part's log holds - an operator's or an agent's op, a
// job's landing, an undo - in order, newest first, and what one of them changed in the work's own
// terms. ZOD-FREE and type-only for the client, like ./partView.ts, which re-exports it.
//
// The undo trail (`ops`) lists only ops still in effect; a landing never reached the screen (the
// kernel's `effective` keeps act = op rows only). `history` is the whole log, bounded for the view:
// the log itself is append-only and unbounded.

import type { ActorKind } from "./event.ts";

/** The bound on `history` a view carries (OPS_SHOWN's, ./partView.ts). */
export const HISTORY_SHOWN = 20;

/** What the job record says about a landing's maker: dry or live, what it spent, and the route
 *  the router chose when the job routed one (a dry stand-in often routes nothing). */
export type PartLogJob = { readonly mode: "dry" | "live"; readonly usd: number; readonly provider?: string; readonly model?: string };

/** One row of the part's log. `by` is the operator, an agent's token name or a job id. */
export type PartLogLine = {
  readonly n: number;
  readonly act: "op" | "land" | "undo";
  readonly label: string;
  readonly by: string;
  readonly actor: ActorKind;
  readonly at: string;
  /** An op a later undo reversed (it stays on the log). */
  readonly undone: boolean;
  /** A Board gate's cull landed on this part: the Board's decision, never reverted here. */
  readonly gate: boolean;
  /** A landing's job, when its record is readable. */
  readonly job?: PartLogJob;
};

/** One change between two states of the part, at the deepest keyed node of its view's data:
 *  `["units", "<unit id>", "plate", "state"]`. A value is drawn as text; null = absent. */
export type PartChange = { readonly path: readonly string[]; readonly before: string | null; readonly after: string | null };

/** A Frames landing's changes as indivisible groups (tiger L2): one plate, or one whole layer. */
export type PartGroup = {
  /** `plate:<unit>` or `layer:<unit>:<layer>`. */
  readonly id: string;
  readonly unitId: string;
  readonly kind: "plate" | "layer";
  /** Restorable while it holds what the landing left; else the later writer that moved it. */
  readonly state: "restorable" | "moved" | "restored";
  readonly by?: string;
};

/** What row `n` changed (`against` absent: the state before it -> after it), or how row `n`'s
 *  result differs from row `against`'s (two landings of one act). */
export type PartDiff = {
  readonly n: number;
  readonly against: number | null;
  readonly changes: readonly PartChange[];
  /** Changes past the bound, counted, not drawn. */
  readonly more: number;
  /** Frames only: the landing's plate and layer groups and whether each can be restored now. */
  readonly groups?: readonly PartGroup[];
};

/** The bound on `changes` a diff carries. */
export const CHANGES_SHOWN = 120;
