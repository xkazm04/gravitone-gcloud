import type { Assign, Screen } from "@gt/domain/game";
import { applySets, hereOf, offered, routeOf, rulesOf, stepTo, takenOn, type PlayGame, type PlayScreen, type Step, type Walk } from "@gt/domain/gamePlay";
import { arrive, linesAt, type Play, type RunScreen } from "@gt/domain/gameRun";
import { LIVE_SCREEN_RE, nextLandmark, type LiveScreen } from "@gt/domain/gameWorld";

// WHERE A STEP LANDS IN A LIVE WORLD (spark dating-sim WP-D), pure. The written screens cannot name a live scene (the game's
// door holds `s-` ids only), so the player carries the director's word: the scene written ahead for the screen the player
// stands on (`ahead`, a live screen or the landmark the director forces) is where its way on lands instead of the written
// one. A live scene's own ways are the writer's and land where they say. A way that names a scene not written yet - the
// seam was late, or said nothing - lands on the next landmark, so a run is never stranded. An ending is never redirected.

type DivertGame = Pick<PlayGame, "flags" | "mechanics"> & { readonly screens: readonly (RunScreen & Pick<Screen, "landmark">)[] };

/** The key a write-ahead is kept under: the step the player stands on, by its place on the walk. */
export const aheadKey = (walk: Walk): string => `${walk.length} ${hereOf(walk)?.screen ?? ""}`;

/** The screen a write-ahead names. */
export const targetOf = (next: LiveScreen | { readonly landmark: string }): string => ("id" in next ? next.id : next.landmark);

/** `step` moved onto `to`: what led there writes first, then the screen, then the talk's moves on top. */
function onto(to: PlayScreen, before: Step, sets: readonly Assign[] | undefined, via: NonNullable<Step["via"]>, g: DivertGame): Step {
  const bounds = rulesOf(g).bounds;
  const st = stepTo(to, before.flags, sets === undefined ? { via } : { sets, via }, bounds);
  const moves = "choice" in via ? via.moves : undefined;
  return moves === undefined ? st : { ...st, flags: applySets(st.flags, moves, bounds) };
}

/**
 * The play after a way on was taken from `from`. `next` is where the engine took it (`from` itself when the way named a
 * screen the game lacks); `ahead` is the screen written ahead for `from`'s step; `choiceId` and `moves` are the choice
 * taken and its talk's moves, absent for a route.
 */
export function divert(g: DivertGame, from: Play, next: Play, ahead: string | undefined, choiceId?: string, moves?: readonly Assign[]): Play {
  const here = hereOf(from.walk);
  const find = (id: string | undefined): DivertGame["screens"][number] | undefined => (id === undefined ? undefined : g.screens.find((s) => s.id === id));
  const screen = find(here?.screen);
  if (here === undefined || screen === undefined) return next;
  const took = next.walk.length > from.walk.length ? hereOf(next.walk) : undefined;
  if (took !== undefined) {
    const to = find(ahead);
    if (to === undefined || took.via === undefined || LIVE_SCREEN_RE.test(here.screen) || to.id === took.screen || to.id === here.screen || find(took.screen)?.ending !== undefined) return next;
    const via = took.via;
    const sets = "choice" in via ? screen.choices.find((c) => c.id === via.choice)?.sets : screen.next?.find((r) => r.id === via.route)?.sets;
    return arrive([...from.walk, onto(to, here, sets, via, g)]);
  }
  if (next !== from) return next;
  // A way that named a scene not written yet.
  const taken = takenOn(from.walk);
  const choice = choiceId === undefined ? undefined : offered(screen, here.flags, taken).find((c) => c.id === choiceId);
  const route = choiceId !== undefined || from.line < linesAt(screen, here).length - 1 ? undefined : routeOf(screen, here.flags, taken);
  const way = choice ?? route;
  if (way === undefined || find(way.to) !== undefined) return next;
  const to = find(ahead) ?? find(nextLandmark(g.screens, from.walk)?.screenId);
  if (to === undefined) return next;
  const via: NonNullable<Step["via"]> = choice !== undefined ? { choice: choice.id, label: choice.label, ...(moves === undefined || moves.length === 0 ? {} : { moves }) } : { route: way.id };
  return arrive([...from.walk, onto(to, here, way.sets, via, g)]);
}
