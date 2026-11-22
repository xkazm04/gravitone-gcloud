// What the reel review needs from the server: the acts it performs. The server page hands WP4's Server Action
// (../_actions/decide.ts `decideAction`) down as this prop, so the client island never imports an action by value.
import type { ReelPin } from "@/lib/reel/store";

import type { RejectReport } from "@/lib/reel/reject";

import type { ActionResult } from "../../../_server/actionCore.ts";

export type ReviewDecideInput = {
  readonly slug: string;
  readonly key: "film" | "release";
  readonly verdict: "keep" | "reject" | "drop";
  readonly reasons: readonly string[];
  readonly note?: string;
  readonly pins?: readonly ReelPin[];
  /** The subject sha judged (ReelDetail.subjectSha[key]). */
  readonly of: string;
};

export type ReviewRejectInput = { readonly slug: string; readonly reason?: string; readonly reasons?: readonly string[]; readonly dry?: boolean };

export type ReviewActions = {
  readonly decide: (input: ReviewDecideInput) => Promise<ActionResult<{ readonly recorded: string; readonly slots?: readonly string[] }>>;
  /** The film stop's drop: the reel rejected, its media freed (../_actions/reject.ts); `dry` is the confirm's count. */
  readonly reject: (input: ReviewRejectInput) => Promise<ActionResult<RejectReport>>;
};
