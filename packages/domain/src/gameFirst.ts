import type { Game, Screen } from "./game.ts";
import { playPicks } from "./gameExplore.ts";
import { choose, follow, hereOf, offered, routeOf, takenOn, type Walk } from "./gamePlay.ts";
import { reachTo } from "./gameReach.ts";
import { linesAt } from "./gameRun.ts";

// THE FIRST THING A PLAYER HEARS DIFFERENTLY (tiger games-making S1, after P21), pure. For each choice a change touches - one
// it rewrote, and one elsewhere that leads into a changed screen or to where a retargeted choice used to lead - a walk to
// that choice is found, the same inputs (failed rolls kept) are played on both games, and what follows the choice is read
// until the next choice: the spoken lines, the choices offered, an ending. The first item that differs is the answer; a
// choice offered on one side only is itself a difference. A choice whose reply did not change is listed too, as a control.

/** One thing heard: a line (`s-23/l1`), the choices offered (`s-23 choices`), an ending, or why nothing was. */
export type Heard = { readonly at: string; readonly text: string };
export type FirstChange = {
  readonly screenId: string;
  readonly choiceId: string;
  readonly label: string;
  /** The picks from the start to the choice's screen, and which of them failed their roll. */
  readonly picks: readonly string[];
  readonly fails?: readonly number[];
  /** Absent on both sides: the reply is the same. */
  readonly before?: Heard;
  readonly after?: Heard;
  readonly same: boolean;
};

/** How many choices one comparison follows at the most. */
export const FIRST_EDGES = 16;
/** Screens followed past a choice before the reading stops (a route loop). */
const FAR = 24;

type Edge = { readonly screenId: string; readonly choiceId: string };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The choices a change touches, rewritten ones first, then the ones leading in. */
export function edgesOf(before: Pick<Game, "screens">, after: Pick<Game, "screens">): readonly Edge[] {
  const was = new Map(before.screens.map((s) => [s.id, s]));
  const now = new Map(after.screens.map((s) => [s.id, s]));
  const changed = new Set<string>();
  const oldTargets = new Set<string>();
  const out: Edge[] = [];
  const push = (e: Edge): void => {
    if (!out.some((x) => x.screenId === e.screenId && x.choiceId === e.choiceId)) out.push(e);
  };
  for (const s of after.screens) {
    const a = was.get(s.id);
    if (a === undefined || !same(a, s)) changed.add(s.id);
    if (a === undefined) continue;
    for (const c of s.choices) {
      const old = a.choices.find((x) => x.id === c.id);
      if (old !== undefined && old.to !== c.to) oldTargets.add(old.to);
      if (old === undefined || !same(old, c)) push({ screenId: s.id, choiceId: c.id });
    }
    for (const c of a.choices) if (!s.choices.some((x) => x.id === c.id)) push({ screenId: s.id, choiceId: c.id });
  }
  for (const s of before.screens) if (!now.has(s.id)) changed.add(s.id);
  for (const s of after.screens) {
    if (changed.has(s.id)) continue;
    for (const c of s.choices) if (changed.has(c.to) || oldTargets.has(c.to)) push({ screenId: s.id, choiceId: c.id });
  }
  return out.slice(0, FIRST_EDGES);
}

/** What follows taking `choiceId` at the end of `walk`, up to the next choice or an ending. */
function heardAfter(g: Game, walk: Walk, choiceId: string): readonly Heard[] {
  const find = (id: string): Screen | undefined => g.screens.find((s) => s.id === id);
  const here = hereOf(walk);
  const at = here === undefined ? undefined : find(here.screen);
  if (here === undefined || at === undefined) return [{ at: "walk", text: "no walk" }];
  if (!offered(at, here.flags, takenOn(walk)).some((c) => c.id === choiceId)) return [{ at: `${at.id} choices`, text: `${choiceId} not offered` }];
  const out: Heard[] = [];
  let w = choose(g, walk, choiceId);
  for (let n = 0; n < FAR; n += 1) {
    const st = hereOf(w);
    const s = st === undefined ? undefined : find(st.screen);
    if (st === undefined || s === undefined) break;
    for (const l of linesAt(s, st)) out.push({ at: `${s.id}/${l.id}`, text: l.text });
    if (s.ending !== undefined) return [...out, { at: `${s.id} ending`, text: s.ending.name }];
    const open = offered(s, st.flags, takenOn(w));
    if (open.length > 0) return [...out, { at: `${s.id} choices`, text: open.map((c) => c.label).join(" · ") }];
    if (routeOf(s, st.flags, takenOn(w)) === undefined) return [...out, { at: s.id, text: "no way on" }];
    w = follow(g, w);
  }
  return out;
}

/** The first change heard past every choice the change touches, on the walk that reaches it. */
export function firstChanges(before: Game, after: Game, maxStates?: number): readonly FirstChange[] {
  const walks = new Map<string, { readonly picks: readonly string[]; readonly fails: readonly number[] } | null>();
  const walkTo = (id: string) => {
    if (!walks.has(id)) {
      const path = reachTo(after, id, maxStates) ?? reachTo(before, id, maxStates);
      const picks: string[] = [];
      const fails: number[] = [];
      for (const st of path?.path ?? []) {
        if (st.via === undefined || !("choice" in st.via)) continue;
        if (st.via.roll?.ok === false) fails.push(picks.length);
        picks.push(st.via.choice);
      }
      walks.set(id, path === null ? null : { picks, fails });
    }
    return walks.get(id) ?? null;
  };
  return edgesOf(before, after).flatMap((e): readonly FirstChange[] => {
    const to = walkTo(e.screenId);
    if (to === null) return [];
    const side = (g: Game): readonly Heard[] => {
      const p = playPicks(g, to.picks, e.screenId, to.fails);
      if (p === undefined || hereOf(p.walk)?.screen !== e.screenId) return [{ at: "walk", text: p?.closed === undefined ? `${e.screenId} not reached` : `the walk breaks at ${p.closed.pick}` }];
      return heardAfter(g, p.walk, e.choiceId);
    };
    const a = side(before);
    const b = side(after);
    const label = (after.screens.find((s) => s.id === e.screenId) ?? before.screens.find((s) => s.id === e.screenId))?.choices.find((c) => c.id === e.choiceId)?.label ?? e.choiceId;
    const base = { ...e, label, picks: to.picks, ...(to.fails.length === 0 ? {} : { fails: to.fails }) };
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      const x = a[i];
      const y = b[i];
      if (x !== undefined && y !== undefined && x.at === y.at && x.text === y.text) continue;
      return [{ ...base, ...(x === undefined ? {} : { before: x }), ...(y === undefined ? {} : { after: y }), same: false }];
    }
    return [{ ...base, same: true }];
  });
}
