import { playPicks } from "./gameExplore.ts";
import { hereOf } from "./gamePlay.ts";
import { historyOf, linesAt, type HistoryEntry, type RunGame } from "./gameRun.ts";

// A ROUTE READ STRAIGHT THROUGH (tiger S2, pool P12): a walk the search returned - its picks with the failed rolls among them -
// played on the game as it is now and told as the player would read it: every line spoken on every screen in order, each
// choice taken with how its roll fell, and every line of the screen it ends on. The same replay the player opens a walk with
// (playPicks), so Read and Play stand on the same screen. A screen visited twice reads twice, each visit by its own step.

export type RouteRead = {
  /** Lines and choices, oldest first; `step` names the visit, so a repeated screen's lines are told apart. */
  readonly entries: readonly HistoryEntry[];
  /** Where the read ends: the walk's last screen. */
  readonly screenId?: string;
  /** The pick the game no longer opens; the read stops before it. */
  readonly closed?: { readonly pick: string; readonly index: number };
};

/** Undefined for a game with no start. `to` is the walk's own: "end" follows the routes as far as they go. */
export function readRoute(g: RunGame, w: { readonly picks: readonly string[]; readonly to?: string; readonly fails?: readonly number[] }): RouteRead | undefined {
  const played = playPicks(g, w.picks, w.to, w.fails);
  if (played === undefined) return undefined;
  const walk = played.walk;
  const end = hereOf(walk);
  const screen = end === undefined ? undefined : g.screens.find((s) => s.id === end.screen);
  const last = screen === undefined || end === undefined ? 0 : Math.max(linesAt(screen, end).length - 1, 0);
  const entries = historyOf(g, { walk, line: last, future: [] });
  return { entries, ...(end === undefined ? {} : { screenId: end.screen }), ...(played.closed === undefined ? {} : { closed: played.closed }) };
}
