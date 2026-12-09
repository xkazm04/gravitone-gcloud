import type { Assign, Flag } from "@gt/domain/game";
import { ASK_CHOICES, askVerdict, capMoves, movesToSets, warmthOf, type HeartMove, type HeartValue, type ScreenAsk } from "@gt/domain/gameHeart";
import type { GameMechanics } from "@gt/domain/gameMechanics";
import { applySets, rulesOf, type FlagState, type Walk } from "@gt/domain/gamePlay";
import { arrive, type Play } from "@gt/domain/gameRun";
import { landmarksOf, retryFrom } from "@gt/domain/gameWorld";

// HER OWN REASONS IN THE PLAYER (spark dating-sim WP-D), pure: what a talk's moves come to on the step that leaves the
// screen, how warm she is with them, how she took one line, the ask's choice, and where a "no" goes back to. The engine's
// rules are @gt/domain/gameHeart and gameWorld; this file only joins them to a walk the player holds.

type HeartGame = { readonly flags: readonly Flag[]; readonly mechanics?: GameMechanics | undefined };
type BeatScreen = { readonly id: string; readonly title: string; readonly landmark?: { readonly beat: number; readonly withinScenes: number }; readonly ask?: ScreenAsk; readonly ending?: unknown };

/** The sets a talk's moves come to on the leaving step (capped per talk by the engine); undefined when none land. */
export function leavingSets(values: readonly HeartValue[] | undefined, roleId: string | undefined, moves: readonly HeartMove[]): readonly Assign[] | undefined {
  if (values === undefined || roleId === undefined || moves.length === 0) return undefined;
  const sets = movesToSets(capMoves(moves, values), roleId);
  return sets.length === 0 ? undefined : sets;
}

/** Her warmth, 0..1, with the talk's moves so far landed as they would on the leaving step. */
export function warmthWith(g: HeartGame, roleId: string, state: FlagState, moves: readonly HeartMove[]): number {
  const sets = leavingSets(g.mechanics?.heart?.values, roleId, moves);
  return warmthOf(g.flags, roleId, applySets(state, sets, rulesOf(g).bounds));
}

/** How she took a line of the player's: what her answer did to her warmth. Never a number on the screen. */
export type Reaction = "loved" | "liked" | "read";
/** A change this large (two steps of a value out of three values of six) is loved. */
export const LOVED_AT = 0.1;
export const reactionOf = (before: number, after: number): Reaction => (after - before >= LOVED_AT - 1e-9 ? "loved" : after > before ? "liked" : "read");

/** The ask's choice: the engine's verdict over the flags, never the player's pick. */
export const askChoice = (ask: ScreenAsk, state: FlagState): string => (askVerdict(ask, state) ? ASK_CHOICES.yes : ASK_CHOICES.no);

/** An ending of a heart game: `yes` when the walk came to it by the ask's yes, else `no` (a refusal or a walk away). */
export function endingKind(screens: readonly BeatScreen[], walk: Walk): "yes" | "no" {
  const here = walk.at(-1);
  const from = screens.find((s) => s.id === walk.at(-2)?.screen);
  return from?.ask !== undefined && here?.via !== undefined && "choice" in here.via && here.via.choice === ASK_CHOICES.yes ? "yes" : "no";
}

/**
 * Where "back to <beat>" loads: the walk cut after the last landmark on it, nothing ahead (a fresh prefix). The ask is a
 * landmark too, and going back to it would only meet the same verdict, so a walk that ended from the ask goes back to the
 * beat before it. Undefined when the walk is too short to go anywhere.
 */
export function retryPlay(screens: readonly BeatScreen[], walk: Walk): { readonly play: Play; readonly title: string } | undefined {
  const before = walk.slice(0, -1);
  const byId = new Map(screens.map((s) => [s.id, s]));
  let id = retryFrom(screens, before);
  const askAt = id === undefined || byId.get(id)?.ask === undefined ? -1 : before.map((st) => st.screen).lastIndexOf(id);
  if (askAt > 0) id = retryFrom(screens, before.slice(0, askAt));
  const at = id === undefined ? -1 : before.map((st) => st.screen).lastIndexOf(id);
  const screen = id === undefined ? undefined : byId.get(id);
  if (at < 0 || screen === undefined) return undefined;
  return { play: arrive(before.slice(0, at + 1)), title: screen.title };
}

/** The story's beats as dots: each landmark, whether the walk reached it, and the one it stands in now. */
export function beatsOf(screens: readonly BeatScreen[], walk: Walk): readonly { readonly id: string; readonly title: string; readonly reached: boolean; readonly now: boolean }[] {
  const on = new Set(walk.map((st) => st.screen));
  const marks = landmarksOf(screens);
  const last = marks.filter((m) => on.has(m.screenId)).at(-1)?.screenId;
  return marks.map((m) => ({ id: m.screenId, title: screens.find((s) => s.id === m.screenId)?.title ?? m.screenId, reached: on.has(m.screenId), now: m.screenId === last }));
}
