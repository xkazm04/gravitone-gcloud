import type { Game, Screen } from "./game.ts";
import { sidesOf, type Revision } from "./gameRevision.ts";

// A REVISION AS A CUT TO FLIP (tiger games-making S1, after P17), pure: only what one row changed, as it stood just before the
// row and just after, so the room can play the game it holds with either side laid over it. The rest of the game is the
// game as it is now - what the flip shows is that row's change, at the position the player stands.

export type CutScreen = { readonly id: string; readonly before?: Screen; readonly after?: Screen };
export type CutKey = { readonly k: string; readonly before?: unknown; readonly after?: unknown };
export type Cut = { readonly n: number; readonly screens: readonly CutScreen[]; readonly keys: readonly CutKey[] };

type Obj = Readonly<Record<string, unknown>>;

/** Row `n` of `rows` as a cut over the game `now`; undefined for a row the history does not hold. */
export function cutOf(rows: readonly Revision[], now: Game, n: number): Cut | undefined {
  const sides = sidesOf(rows, now, n);
  const row = rows.find((r) => r.n === n);
  if (sides === undefined || row === undefined) return undefined;
  const at = (g: Game, id: string): Screen | undefined => g.screens.find((s) => s.id === id);
  const screens = row.screens.map((w): CutScreen => {
    const before = at(sides.before, w.id);
    const after = at(sides.after, w.id);
    return { id: w.id, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) };
  });
  const keys = row.keys.map((w): CutKey => {
    const before = (sides.before as unknown as Obj)[w.k];
    const after = (sides.after as unknown as Obj)[w.k];
    return { k: w.k, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) };
  });
  return { n, screens, keys };
}

/** The game with one side of a cut laid over it, under a stamp of its own (the player reads a changed game by its stamp). */
export function applyCut(g: Game, cut: Cut, side: "before" | "after"): Game {
  let screens = [...g.screens];
  for (const c of cut.screens) {
    const s = c[side];
    const i = screens.findIndex((x) => x.id === c.id);
    if (s === undefined) screens = screens.filter((x) => x.id !== c.id);
    else if (i >= 0) screens[i] = s;
    else screens.push(s);
  }
  const out: Record<string, unknown> = { ...(g as unknown as Obj), screens };
  for (const k of cut.keys) {
    const v = k[side];
    if (v === undefined) delete out[k.k];
    else out[k.k] = v;
  }
  const t = Date.parse(g.updatedAt);
  out["updatedAt"] = Number.isFinite(t) ? new Date(t + (side === "before" ? 1 : 2)).toISOString() : `${g.updatedAt}+${side}`;
  return out as unknown as Game;
}
