import type { Cond, Expr, Game, GamePromise, PromiseRule } from "./game.ts";
import { holds, leavesOf } from "./gameExpr.ts";
import { playPicks } from "./gameExplore.ts";
import { hereOf, offered, rulesOf, spoken, stepsFrom, takenOn, type PlayScreen, type Step, type Walk } from "./gamePlay.ts";
import { lineOnlyReads, readsLater, writesTo, type ReadGame, type Readings, readingKey } from "./gameReadings.ts";
import { gameGraph } from "./gameValidate.graph.ts";

// WHAT THE STORY PROMISES, ON ONE WALK (tiger L1; pool P16, P18, P07, P20). A promise is data in four closed forms (game.ts
// PromiseRule): never (at a screen, while a condition holds, a choice not offered, a line not said, or the screen not reached;
// with `otherwise: "open"` the choice also stays offered on the other side - both sides of a repair), once (taken, said or
// reached at most once on a walk), reaches (wherever a walk arrives, a condition holds), matters (two choices never leave the
// same remembered state, as an echo does in ./gameReadings.ts). This file judges a rule where one walk ends - the door's test
// and the pin's - and derives the never-promises the search and the pins suggest. ./gamePromiseSearch.ts proves a rule over
// every position the search reaches.
//
// THE DOOR'S RULE. A draft names the walk it was drawn from (`from`). It is taken only if that walk, played on the game as it
// is written now, breaks it: a wording that misses what the owner saw, or holds vacuously, never reaches the owner. After the
// fix the same walk no longer breaks it; that is the point, and only the door asks.

type RuleGame = ReadGame & Pick<Game, "flags">;
type RuleScreen = ReadGame["screens"][number];
/** A screen by id, with its lines: indexed, since a find over the intersected screens list sees only the play cut. */
const screenIn = (g: Pick<ReadGame, "screens">, id: string): RuleScreen | undefined => g.screens[g.screens.findIndex((x) => x.id === id)];

/** A rule's screen and what it names there, or why the game lacks one. */
export function promiseGap(g: Pick<ReadGame, "screens">, r: PromiseRule): string | undefined {
  const s = screenIn(g, r.screen);
  if (s === undefined) return `${r.screen} is not a screen of the game`;
  const choices = r.kind === "matters" ? (r.choices ?? []) : r.kind === "reaches" || r.choice === undefined ? [] : [r.choice];
  const lost = choices.find((c) => !s.choices.some((x) => x.id === c));
  if (lost !== undefined) return `${r.screen} has no choice ${lost}`;
  if ((r.kind === "never" || r.kind === "once") && r.line !== undefined && !(s.lines ?? []).some((l) => l.id === r.line)) return `${r.screen} has no line ${r.line}`;
  return undefined;
}

/** The flags a rule reads at its screen: its condition, and a named line's own condition (what decides it is said). */
export function promiseReads(g: Pick<ReadGame, "screens">, r: PromiseRule): readonly string[] {
  const line = r.kind === "never" || r.kind === "once" ? r.line : undefined;
  const lineWhen = line === undefined ? undefined : screenIn(g, r.screen)?.lines?.find((l) => l.id === line)?.when;
  const when = r.kind === "never" || r.kind === "reaches" ? r.when : undefined;
  return [...new Set([...leavesOf(when), ...leavesOf(lineWhen)].map((c) => c.flag))];
}

/** Whether a step is a `once` rule's event: the choice taken from its screen, its line said there, or the screen reached. */
export function onceEvent(s: ReadGame["screens"][number] | undefined, r: Extract<PromiseRule, { kind: "once" }>, st: Step, from: string | undefined): boolean {
  if (r.choice !== undefined) return from === r.screen && st.via !== undefined && "choice" in st.via && st.via.choice === r.choice;
  if (st.screen !== r.screen) return false;
  return r.line === undefined || spoken(s?.lines ?? [], st.flags).some((l) => l.id === r.line);
}

/** Two steps from one position leave the same remembered state: one screen, the same flags any later condition reads, lines'
 *  included, and the same spent choices. */
export function rememberedAlike(g: RuleGame, a: Step, b: Step, taken: { readonly a: ReadonlySet<string>; readonly b: ReadonlySet<string> }): boolean {
  if (a.screen !== b.screen || a.via === undefined || b.via === undefined) return false;
  const graph = gameGraph(g);
  const j = graph.index.get(a.screen) ?? -1;
  const read = readsLater(g, graph, (s) => [...(s.ending === undefined ? [...s.choices, ...(s.next ?? [])].map((w) => w.when) : []), ...(s.lines ?? []).map((l) => l.when)])[j] ?? new Set<string>();
  const same = [...read].every((f) => a.flags[f] === b.flags[f]);
  return same && [...taken.a].every((k) => taken.b.has(k)) && taken.a.size === taken.b.size;
}

/** Whether a rule is broken where a walk ends (along it, for `once`). */
export function brokenOn(g: RuleGame, r: PromiseRule, w: Walk): boolean {
  const end = hereOf(w);
  const s = screenIn(g, r.screen);
  if (end === undefined || s === undefined) return false;
  if (r.kind === "once") return w.filter((st, k) => onceEvent(s, r, st, w[k - 1]?.screen)).length >= 2;
  if (end.screen !== r.screen) return false;
  if (r.kind === "reaches") return !holds(r.when, end.flags);
  if (r.kind === "never") {
    const meets = holds(r.when, end.flags);
    if (r.choice !== undefined) {
      const up = offered(s, end.flags, takenOn(w)).some((c) => c.id === r.choice);
      return (meets && up) || (r.otherwise === "open" && !meets && !up);
    }
    if (r.line !== undefined) return meets && spoken(s.lines ?? [], end.flags).some((l) => l.id === r.line);
    return meets;
  }
  // matters: two open choices whose steps leave the same remembered state.
  const rules = rulesOf(g);
  const find = (id: string): PlayScreen | undefined => g.screens.find((x) => x.id === id);
  const taken = takenOn(w);
  const steps = stepsFrom(find, end, taken, rules);
  const by = (c: string): Step | undefined => {
    const one = steps.filter((st) => st.via !== undefined && "choice" in st.via && st.via.choice === c);
    return one.length === 1 ? one[0] : undefined;
  };
  const open = offered(s, end.flags, taken).map((c) => c.id);
  const pairs = r.choices === undefined ? open.flatMap((a, i) => open.slice(i + 1).map((b) => [a, b] as const)) : [r.choices];
  const spentBy = (c: string): ReadonlySet<string> => (s.choices.find((x) => x.id === c)?.once === true ? new Set([...taken, `${s.id}/${c}`]) : taken);
  return pairs.some(([a, b]) => {
    const x = by(a);
    const y = by(b);
    const graph = gameGraph(g);
    const lines = lineOnlyReads(g, graph)[graph.index.get(x?.screen ?? "") ?? -1] ?? [];
    const ca = s.choices.find((c) => c.id === a);
    const cb = s.choices.find((c) => c.id === b);
    return x !== undefined && y !== undefined && ca !== undefined && cb !== undefined && lines.every((f) => writesTo(ca, f) === writesTo(cb, f)) && rememberedAlike(g, x, y, { a: spentBy(a), b: spentBy(b) });
  });
}

/** The door's test: the promise's `from` walk, played on the game as written, breaks it; else why not, in the story's ids. */
export function breaksAt(g: RuleGame, p: Pick<GamePromise, "holds" | "from">): string | undefined {
  const gap = promiseGap(g, p.holds);
  if (gap !== undefined) return gap;
  const played = playPicks(g, p.from.picks, p.holds.screen, p.from.fails ?? []);
  if (played === undefined) return "the game has no start to play the walk from";
  if (played.closed !== undefined) return `pick ${played.closed.index + 1} of the walk, ${played.closed.pick}, is not open where it is due`;
  const end = hereOf(played.walk);
  if (p.holds.kind !== "once" && end?.screen !== p.holds.screen) return `the walk ends on ${end?.screen ?? "no screen"}, not on ${p.holds.screen}`;
  return brokenOn(g, p.holds, played.walk) ? undefined : `the walk to ${end?.screen ?? p.holds.screen} keeps it: it breaks nothing there`;
}

const condOf = (a: { readonly flag: string; readonly value: Cond["value"] }): Cond => ({ flag: a.flag, op: "eq", value: a.value });
const spell = (c: Cond): string => `${c.flag} is ${typeof c.value === "string" ? JSON.stringify(c.value) : String(c.value)}`;
const cut = (t: string, max: number): string => (t.length <= max ? t : `${t.slice(0, max - 1)}…`);

/** A choice open where all it sets holds, as a never-promise: not offered there once what it sets holds. */
function neverAgain(g: Game, screen: string, choice: string, from: GamePromise["from"]): GamePromise | undefined {
  const c = g.screens.find((s) => s.id === screen)?.choices.find((x) => x.id === choice);
  const sets = c?.sets ?? [];
  if (c === undefined || sets.length === 0 || sets.some((a) => a.op !== "set")) return undefined;
  const conds = [...new Map(sets.map((a) => [a.flag, condOf(a)])).values()];
  const when: Expr = conds.length === 1 && conds[0] !== undefined ? conds[0] : { all: conds };
  const tail = ` stays shut on ${screen} once ${conds.map(spell).join(" and ")}`;
  return { id: `p-${screen}-${choice}`.slice(0, 64), says: `“${cut(c.label, 160 - tail.length - 2)}”${tail}`, holds: { kind: "never", screen, choice, when }, from };
}

/** The never-promises the search's re-done readings (but those settled as written) and the owner's choice pins suggest; one per
 *  choice, none a promise already holds, each taken only if its own walk breaks it. */
export function promiseCandidates(g: Game, r: Readings | undefined, settled: readonly string[] = []): readonly GamePromise[] {
  const out = new Map<string, GamePromise>();
  const held = new Set((g.promises ?? []).flatMap((p) => (p.holds.kind === "never" && p.holds.choice !== undefined ? [`${p.holds.screen}/${p.holds.choice}`] : [])));
  const offer = (screen: string, choice: string, from: GamePromise["from"]): void => {
    const k = `${screen}/${choice}`;
    if (out.has(k) || held.has(k)) return;
    const p = neverAgain(g, screen, choice, from);
    if (p !== undefined && breaksAt(g, p) === undefined) out.set(k, p);
  };
  for (const d of r?.redone ?? []) if (!settled.includes(readingKey(d))) offer(d.screenId, d.choiceId, { picks: d.witness.picks, ...(d.witness.fails === undefined ? {} : { fails: d.witness.fails }) });
  for (const t of g.tests ?? []) {
    const [choice] = t.expect.closed ?? [];
    if (t.note === undefined || choice === undefined || t.expect.screen === undefined) continue;
    offer(t.expect.screen, choice, { picks: t.picks, ...(t.fails === undefined ? {} : { fails: t.fails }) });
  }
  return [...out.values()];
}
