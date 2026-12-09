import type { ScreenLive } from "@gt/domain/game";
import type { HeartMove, Suggestion } from "@gt/domain/gameHeart";
import type { Pose } from "@gt/domain/gameStaging";

// A LIVE SCREEN IN THE PLAYER (spark game-mechanics WP-6), pure: the seam the player is handed, whether a screen plays live,
// and what one answer does to the talk. The player never reaches a model: whoever mounts it may pass a `LiveSeam` (the
// studio does, over its server action); a web build never does, and with no seam a live screen is an ordinary screen.

/** One said thing in a live talk. */
export type LiveRow = { readonly who: "player" | "role"; readonly text: string };

/** A role's answer; `outcome` is an open choice id. */
/** A role's answer; `outcome` is an open choice id. On a `heart` game (spark dating-sim) also three suggested lines and the
 *  hidden values it would move, which the player caps per talk before they ride the leaving step. */
export type LiveAnswer = { readonly say: string; readonly pose?: Pose; readonly outcome?: string; readonly suggestions?: readonly Suggestion[]; readonly moves?: readonly HeartMove[] };

/** What the player calls for a live turn. Null = no answer this time: the choices appear. */
export type LiveSeam = (i: { readonly screenId: string; readonly history: readonly LiveRow[]; readonly text: string }) => Promise<LiveAnswer | null>;

/** The screen's live moment when it plays live here: the game has live on, the screen is live, and there is a seam. */
export function liveFor(game: { readonly mechanics?: { readonly live?: unknown } | undefined }, screen: { readonly id: string; readonly live?: ScreenLive | undefined } | undefined, seam: LiveSeam | undefined): ScreenLive | undefined {
  if (seam === undefined || game.mechanics?.live === undefined) return undefined;
  return screen?.live;
}

/** How a talk ended: on a named choice, on its last turn, or with no answer. */
export type LiveEnd = { readonly kind: "outcome"; readonly choiceId: string } | { readonly kind: "out" } | { readonly kind: "none" };

export type LiveTalk = { readonly history: readonly LiveRow[]; readonly last?: LiveAnswer; readonly end?: LiveEnd };

export const START: LiveTalk = { history: [] };

export const turnsLeft = (talk: LiveTalk, turnsMax: number): number => Math.max(0, turnsMax - talk.history.filter((r) => r.who === "player").length);

/** The talk after `asked` was answered. An outcome counts only when it names one of `choiceIds`; anything else is dropped
 *  and the talk goes on, or ends when that was the last turn. No answer ends it. */
export function heard(talk: LiveTalk, asked: string, answer: LiveAnswer | null, turnsMax: number, choiceIds: readonly string[]): LiveTalk {
  if (answer === null) return { ...talk, end: { kind: "none" } };
  const outcome = answer.outcome !== undefined && choiceIds.includes(answer.outcome) ? answer.outcome : undefined;
  const last: LiveAnswer = { say: answer.say, ...(answer.pose === undefined ? {} : { pose: answer.pose }), ...(outcome === undefined ? {} : { outcome }) };
  const next: LiveTalk = { history: [...talk.history, { who: "player", text: asked }, { who: "role", text: answer.say }], last };
  if (outcome !== undefined) return { ...next, end: { kind: "outcome", choiceId: outcome } };
  return turnsLeft(next, turnsMax) === 0 ? { ...next, end: { kind: "out" } } : next;
}
