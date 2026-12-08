import type { Line } from "./game.ts";
import { choose as chooseOn, follow, hereOf, offered, routeOf, spoken, startWalk, takenOn, wayOf, type PlayGame, type PlayScreen, type Step, type Walk } from "./gamePlay.ts";

// WHERE A PLAYER STANDS (spark game-engine E1-1), pure, over ./gamePlay.ts: the walk, how many of the screen's spoken
// lines are behind them, and the ids they came back over, so forward retraces what back undid.
//
// `line` counts the SPOKEN lines (those whose `when` holds on arrival): `line` = their number means every line is read
// and the choices are up. A screen with a way on but no open choice never shows that empty state: the press on its last
// line takes the route. Every act answers the same object when it changes nothing, so a caller can tell.

type RunLine = Pick<Line, "id" | "roleId" | "text" | "when">;
export type RunScreen = PlayScreen & { readonly lines: readonly RunLine[] };
export type RunGame = Omit<PlayGame, "screens"> & { readonly screens: readonly RunScreen[] };

export type Play = { readonly walk: Walk; readonly line: number; /** Choice and route ids, the nearest first. */ readonly future: readonly string[] };

const screenAt = (g: RunGame, st: Step | undefined): RunScreen | undefined => (st === undefined ? undefined : g.screens.find((s) => s.id === st.screen));

/** The lines spoken where the play stands. */
export function linesAt<S extends RunScreen>(s: S, st: Step): readonly S["lines"][number][] {
  return spoken<S["lines"][number]>(s.lines, st.flags);
}

/** Arrived at the end of a walk, nothing read and nothing to retrace. */
export const arrive = (walk: Walk): Play => ({ walk, line: 0, future: [] });

export function startPlay(g: RunGame): Play | undefined {
  const w = startWalk(g);
  return w === undefined ? undefined : arrive(w);
}

/** The walk grew by one step: the future stays when the step is the one it names, and is dropped when it is another. */
function onward(p: Play, walk: Walk): Play {
  if (walk === p.walk) return p;
  return { walk, line: 0, future: p.future[0] === wayOf(hereOf(walk)) ? p.future.slice(1) : [] };
}

export const choose = (g: RunGame, p: Play, choiceId: string): Play => onward(p, chooseOn(g, p.walk, choiceId));

/** One press: the next line, else the choices, else the route. */
export function advance(g: RunGame, p: Play): Play {
  const here = hereOf(p.walk);
  const s = screenAt(g, here);
  if (here === undefined || s === undefined) return p;
  const n = linesAt(s, here).length;
  if (p.line >= n - 1 && routeOf(s, here.flags, takenOn(p.walk)) !== undefined) return onward(p, follow(g, p.walk));
  return p.line < n ? { ...p, line: p.line + 1 } : p;
}

/** One line back; from a screen's first line, to where the screen before was left. */
export function back(g: RunGame, p: Play): Play {
  if (p.line > 0) return { ...p, line: p.line - 1 };
  const left = hereOf(p.walk);
  const way = wayOf(left);
  if (p.walk.length < 2 || left?.via === undefined || way === undefined) return p;
  const walk = p.walk.slice(0, -1);
  const here = hereOf(walk);
  const s = screenAt(g, here);
  const n = here === undefined || s === undefined ? 0 : linesAt(s, here).length;
  return { walk, line: "choice" in left.via ? n : Math.max(0, n - 1), future: [way, ...p.future] };
}

/** One step along what back undid: the rest of the lines here first, then the way taken before. */
export function forward(g: RunGame, p: Play): Play {
  const way = p.future[0];
  const here = hereOf(p.walk);
  const s = screenAt(g, here);
  if (way === undefined || here === undefined || s === undefined) return p;
  const open = offered(s, here.flags, takenOn(p.walk)).some((c) => c.id === way);
  if (p.line < linesAt(s, here).length - (open ? 0 : 1)) return { ...p, line: p.line + 1 };
  return open ? choose(g, p, way) : advance(g, p);
}

export type HistoryEntry =
  | { readonly kind: "line"; readonly step: number; readonly line: number; readonly screen: string; readonly lineId: string; readonly roleId: string; readonly text: string }
  | { readonly kind: "choice"; readonly step: number; readonly screen: string; readonly label: string };

/** Everything read and chosen up to here, oldest first. `step` and `line` are where a jump back to it lands. */
export function historyOf(g: RunGame, p: Play): readonly HistoryEntry[] {
  const byId = new Map(g.screens.map((s) => [s.id, s]));
  return p.walk.flatMap((st, step): readonly HistoryEntry[] => {
    const s = byId.get(st.screen);
    if (s === undefined) return [];
    const lines = linesAt(s, st);
    const read = step === p.walk.length - 1 ? lines.slice(0, p.line + 1) : lines;
    const out: HistoryEntry[] = read.map((l, line) => ({ kind: "line", step, line, screen: s.id, lineId: l.id, roleId: l.roleId, text: l.text }));
    const left = p.walk[step + 1]?.via;
    if (left !== undefined && "choice" in left) out.push({ kind: "choice", step, screen: s.id, label: left.label });
    return out;
  });
}
