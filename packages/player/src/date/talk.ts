import type { HeartMove, Suggestion } from "@gt/domain/gameHeart";
import { TONES } from "@gt/domain/gameHeart";
import type { Pose } from "@gt/domain/gameStaging";

import { heard, START, type LiveAnswer, type LiveTalk } from "../live/seam.ts";
import { reactionOf, type Reaction } from "./heart.ts";

// A DATE SCENE'S TALK (spark dating-sim WP-D), pure: the log as it reads back, her pose, the three lines the player may
// say next, and the moves her answers proposed, gathered over the talk for the engine to cap on the leaving step. The
// talk's turns and its end are the live seam's (../live/seam.ts `heard`); this keeps what `heard` lets go of.

export type DateRow = { readonly who: "her" | "you"; readonly text: string; readonly react?: Reaction };

export type DateTalk = {
  readonly live: LiveTalk;
  readonly rows: readonly DateRow[];
  /** Rows the screen's own lines put at the head of the log (the painted moment is pinned after them). */
  readonly opened: number;
  /** Every move her answers proposed, uncapped (./heart.ts `leavingSets` caps them). */
  readonly moves: readonly HeartMove[];
  /** The lines the player may say next; absent until her first answer brings them. */
  readonly suggestions?: readonly Suggestion[];
  readonly pose?: Pose;
};

/** The talk as a screen opens it: her spoken lines at the head of the log, in the pose of the last. */
export function openTalk(said: readonly { readonly text: string; readonly pose?: Pose | undefined }[]): DateTalk {
  const pose = said.at(-1)?.pose;
  return { live: START, rows: said.map((l) => ({ who: "her", text: l.text })), opened: said.length, moves: [], ...(pose === undefined ? {} : { pose }) };
}

/** Three suggestions in three tones, or nothing (the last ones stay). */
const threeTones = (s: readonly Suggestion[] | undefined): s is readonly Suggestion[] => s !== undefined && s.length === TONES.length && new Set(s.map((x) => x.tone)).size === TONES.length;

/**
 * The talk after `asked` was answered. `warmth` is her warmth with a set of moves landed (./heart.ts `warmthWith`): the
 * line's reaction is what her answer's moves did to it. No answer ends the talk with the line unanswered.
 */
export function answered(t: DateTalk, asked: string, answer: LiveAnswer | null, o: { readonly turnsMax: number; readonly choiceIds: readonly string[]; readonly warmth: (moves: readonly HeartMove[]) => number }): DateTalk {
  const live = heard(t.live, asked, answer, o.turnsMax, o.choiceIds);
  if (answer === null) return { ...t, live, rows: [...t.rows, { who: "you", text: asked }] };
  const moves = answer.moves === undefined || answer.moves.length === 0 ? t.moves : [...t.moves, ...answer.moves];
  const react = reactionOf(o.warmth(t.moves), o.warmth(moves));
  const suggestions = threeTones(answer.suggestions) ? answer.suggestions : t.suggestions;
  const pose = answer.pose ?? t.pose;
  return {
    live,
    rows: [...t.rows, { who: "you", text: asked, react }, { who: "her", text: answer.say }],
    opened: t.opened,
    moves,
    ...(suggestions === undefined ? {} : { suggestions }),
    ...(pose === undefined ? {} : { pose }),
  };
}

/** Her last words in the log, for an ending card. */
export const lastSaid = (rows: readonly DateRow[]): string | undefined => rows.findLast((r) => r.who === "her")?.text;
