import type { Cond, Game, GameTest } from "./game.ts";
import { playPicks } from "./gameExplore.ts";
import { hereOf, offered, spoken, takenOn, type Walk } from "./gamePlay.ts";
import { holds } from "./gameExpr.ts";

// A SAVED WALK PLAYED, AND A PIN (tiger C1, after spark game-engine WP-A's playTest in ./gameExplore.ts). A walk is the picks from
// the start with the failed rolls among them; it replays the way it fell. A PIN is a walk the owner kept from play, pressing on
// a choice, a line or the screen: what they pressed becomes an expectation judged where the walk ends - the choice not
// offered there, the line not spoken there - and the note is theirs. A pin fails until the story is fixed, then guards it.
//
// The expectations are judged on the player's own rules (./gamePlay.ts offered/spoken) with the choices the walk already took.

/** Why a saved walk does not hold: a pick not open where it was due, another screen at the end, other flags; and for a pin, a
 *  choice offered that should not be, one not offered that should be, a line spoken that should not be. */
export type WalkFault =
  | { readonly kind: "pick-closed"; readonly pick: string; readonly index: number }
  | { readonly kind: "screen"; readonly expected: string }
  | { readonly kind: "flags"; readonly failed: readonly Cond[] }
  | { readonly kind: "offered"; readonly choice: string }
  | { readonly kind: "not-offered"; readonly choice: string }
  | { readonly kind: "spoken"; readonly line: string };

/** A saved walk played: where it ended, and what did not hold. `screenId` is absent for a game with no start. */
export type WalkResult = { readonly id: string; readonly name: string; readonly pass: boolean; readonly screenId?: string; readonly faults: readonly WalkFault[] };

/** The faults only a pin can have: the walk arrived, and what it found there is what the owner pinned. */
const PINNED: ReadonlySet<WalkFault["kind"]> = new Set(["offered", "not-offered", "spoken"]);
export const pinnedOnly = (r: WalkResult): boolean => r.faults.every((f) => PINNED.has(f.kind));

/** A walk as it can be kept or said: the choices it took in order, and which of them were checks that failed. Its routes are
 *  not named: playing it again follows them. */
export function walkOf(w: Walk): { readonly picks: readonly string[]; readonly fails?: readonly number[] } {
  const picks: string[] = [];
  const fails: number[] = [];
  for (const st of w) {
    if (st.via === undefined || !("choice" in st.via)) continue;
    if (st.via.roll?.ok === false) fails.push(picks.length);
    picks.push(st.via.choice);
  }
  return fails.length === 0 ? { picks } : { picks, fails };
}

type TestGame = Pick<Game, "flags" | "screens" | "start" | "mechanics">;

/** What a press in play pins, judged where the walk stands: a choice offered there is wrong to offer, a choice shown shut there
 *  is wrong to keep shut, a line is wrong to say; the screen alone is a note. */
export function pinExpect(g: TestGame, focus: string, at: { readonly picks: readonly string[]; readonly fails?: readonly number[] | undefined; readonly choiceId?: string | undefined; readonly lineId?: string | undefined }): Pick<GameTest["expect"], "closed" | "open" | "unsaid"> {
  if (at.choiceId === undefined) return at.lineId === undefined ? {} : { unsaid: [at.lineId] };
  const w = playPicks(g, at.picks, focus, at.fails)?.walk ?? [];
  const end = hereOf(w);
  const s = g.screens.find((x) => x.id === end?.screen);
  const up = s !== undefined && end !== undefined && offered(s, end.flags, takenOn(w)).some((c) => c.id === at.choiceId);
  return up ? { closed: [at.choiceId] } : { open: [at.choiceId] };
}

/** A pin's expectations at the screen and flags where its walk ended. */
function pinFaults(g: TestGame, t: GameTest, w: Walk): readonly WalkFault[] {
  const { closed, open, unsaid } = t.expect;
  if (closed === undefined && open === undefined && unsaid === undefined) return [];
  const end = hereOf(w);
  const s = g.screens.find((x) => x.id === end?.screen);
  if (end === undefined || s === undefined) return [];
  const up = new Set(offered(s, end.flags, takenOn(w)).map((c) => c.id));
  const said = new Set(spoken(s.lines, end.flags).map((l) => l.id));
  return [
    ...(closed ?? []).filter((c) => up.has(c)).map((choice) => ({ kind: "offered", choice }) as const),
    ...(open ?? []).filter((c) => !up.has(c)).map((choice) => ({ kind: "not-offered", choice }) as const),
    ...(unsaid ?? []).filter((l) => said.has(l)).map((line) => ({ kind: "spoken", line }) as const),
  ];
}

/** Plays a saved walk: its picks with their failed rolls, then the routes while an expected screen has yet to be reached; then
 *  what must hold there. */
export function playTest(g: TestGame, t: GameTest): WalkResult {
  const said = { id: t.id, name: t.name };
  const want = t.expect.screen;
  const played = playPicks(g, t.picks, want, t.fails);
  if (played === undefined) return { ...said, pass: false, faults: [t.picks[0] === undefined ? { kind: "screen", expected: want ?? "" } : { kind: "pick-closed", pick: t.picks[0], index: 0 }] };
  const end = hereOf(played.walk);
  const at = end === undefined ? {} : { screenId: end.screen };
  if (played.closed !== undefined) return { ...said, pass: false, ...at, faults: [{ kind: "pick-closed", ...played.closed }] };
  const failed = (t.expect.flags ?? []).filter((c) => !holds(c, end?.flags ?? {}));
  const elsewhere = want !== undefined && end?.screen !== want;
  const faults: readonly WalkFault[] = [
    ...(elsewhere ? [{ kind: "screen", expected: want } as const] : []),
    ...(failed.length === 0 ? [] : [{ kind: "flags", failed } as const]),
    ...(elsewhere ? [] : pinFaults(g, t, played.walk)),
  ];
  return { ...said, pass: faults.length === 0, ...at, faults };
}
