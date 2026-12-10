import type { Assign, Expr, Game, Screen } from "./game.ts";
import { flagFindings } from "./gameValidate.flags.ts";
import { gameGraph, walk } from "./gameValidate.graph.ts";
import { heartFindings } from "./gameValidate.heart.ts";
import { mechanicFindings } from "./gameValidate.mechanics.ts";
import { secretFindings } from "./gameValidate.secrets.ts";
import { stagingFindings } from "./gameValidate.staging.ts";
import { textFindings } from "./gameValidate.text.ts";
import { wayFindings } from "./gameValidate.ways.ts";

// THE GRAPH'S PLAYABILITY, STRUCTURALLY (registry branching-narrative-graph-validation). Cheap, total, run on every
// save; it never entitles anyone to say the graph is playable - state findings (a guard no reachable state can
// satisfy) are a second altitude this file does not claim: ./gameExplore.ts searches it, on request. Pure: no I/O.
//
// Edges are choices and routes with guards IGNORED: an edge is a possible transition. Forward from `start` finds what a
// player can reach; backward from every declared ending finds what can still finish. A game with no `start`
// (an outline not yet entered) gets no reachability findings at all, and a `start` naming no screen is one
// `missing-target`. An unreached ending screen is reported once, as `ending-unreachable` (not also `orphan`), and
// a dead end is not also `leads-nowhere` - one defect, one finding; the screens that lead INTO it are.
//
// The flag contract and its read-before-write altitude: ./gameValidate.flags.ts. The ways out of one screen:
// ./gameValidate.ways.ts. Sound and poses: ./gameValidate.staging.ts. Budgets and references: ./gameValidate.text.ts.
// The mechanics (bounds, trust, checks, live): ./gameValidate.mechanics.ts. The heart and the live world: ./gameValidate.heart.ts.
// A sealed secret's words in open text: ./gameValidate.secrets.ts.
// Order is deterministic: graph-wide findings first, then by screen order, then by
// FINDING_KINDS order, then in the order the screen holds the choice, line or flag. Linear in screens + choices,
// plus one walk per flag a reachable guard reads (GAME_MAX.flags bounds it).

export const FINDING_KINDS = [
  "orphan", // not reachable forward from `start`
  "ending-unreachable", // a declared ending no path from `start` reaches
  "leads-nowhere", // reachable, but no ending is reachable from it
  "dead-end", // a terminal (no choices, no routes) that is not a declared ending
  "missing-target", // a choice or route to a screen id that does not exist
  "flag-undeclared", // a cond or assign names a flag not in `flags`
  "flag-read-before-write", // read on a path where it may still hold only its initial value and no write reaches it
  "flag-out-of-domain", // a value outside the flag's type or enum set
  "flag-singleton", // a flag name used exactly once across the graph: almost always a misspelling
  "false-choice", // two choices on one screen with the same target, assignments and condition
  "over-budget", // a text field past its GAME_MAX budget
  "unknown-role", // a line or roleIds entry naming no role (NARRATOR excepted)
  "unknown-location",
  "may-strand", // every way out is conditional, so all may be closed at once; the state search settles it
  "ending-has-choices", // an ending holding choices or routes, which no player is ever given
  "write-unread", // a flag written twice or more that no condition reads
  "duplicate-id", // two lines, or two ways on, sharing one id on one screen
  "timer-choice-gated", // a timer whose choice may be closed when the time runs out, or is not there
  "unknown-track", // sound naming no track of the kind played there
  "unknown-pose", // a line's pose its speaker, who has portraits, has none of
  "look-dangling-pick", // the look's pickedHud, pickedArt or pickedShell names nothing it holds
  // The mechanics (spark game-mechanics; the rules: ./gameValidate.mechanics.ts).
  "bad-bounds", // min > max, bounds or show on a flag that is not an int, or an initial outside its bounds
  "about-unknown-role", // a trust flag's `about` names no role
  "about-needs-bounds", // a trust flag without both min and max
  "check-bad-stat", // a check's stat is not an int flag
  "check-fail-dangling", // a check's fail.to names no screen
  "live-unknown-role", // a live screen's roleId names no role
  "live-no-choices", // a live screen with no choice to land on
  // The heart and the live world (spark dating-sim; the rules: ./gameValidate.heart.ts).
  "heart-flag-missing", // a courted role lacks the flag one of the game's heart values is kept in
  "heart-flag-bad", // a heart flag naming an unknown value, a role with no heart card, the wrong name or the wrong bounds
  "heart-flag-shown", // a heart flag with `show`: her feelings are felt, never read as a number
  "ask-bad", // an ask on a role with no heart card, or without exactly the choices `yes` and `no`
  "ask-unreachable", // an ask whose `yes` no values within its flags' bounds satisfy: she can never say yes
  "world-bad", // the live world with no world, no landmark, a beat twice, or no ask it can reach
  "mechanic-off", // a check, a live screen, a shown flag, a heart card, an ask or a landmark while its mechanic is off: a warning
  // spark sphinx-gravitone-crossfire WP5 (the rules: ./gameValidate.secrets.ts).
  "secret-in-open-text", // a sealed heart secret's number or name in text the model or the player sees
  // tiger C3: what the state search reads of choices (./gameReadings.ts), never from validateGame: lib/games/check.ts adds them.
  "re-done", // a choice open where everything it sets already holds (the letter steamed open twice)
  "echo", // two choices on one screen that leave the same remembered state wherever both are open
  // tiger L1: a promise the owner kept that the search broke, or that names a screen, choice or line the game no longer holds.
  "promise-broken",
] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

/** Kinds only the state search finds (tiger C3, ./gameReadings.ts): validateGame never yields them. */
export const SEARCH_KINDS = ["re-done", "echo", "promise-broken"] as const satisfies readonly FindingKind[];
export type SearchKind = (typeof SEARCH_KINDS)[number];

/** Kinds that leave the game playing as written, only plainer: a warning, where every other kind is a defect. */
export const WARNING_KINDS: ReadonlySet<FindingKind> = new Set<FindingKind>(["mechanic-off", "re-done", "echo"]);

export type Finding = {
  readonly kind: FindingKind;
  /** The screen it sits on; absent for a graph-wide finding (a flag). */
  readonly screenId?: string;
  /** The choice, line or flag it names. */
  readonly at?: string;
  /** One sentence, the work's subject: "s-14 reads `trust` before any path writes it". */
  readonly message: string;
};

const KIND_RANK = new Map<FindingKind, number>(FINDING_KINDS.map((k, i) => [k, i]));

const writes = (sets: readonly Assign[] | undefined): string =>
  (sets ?? [])
    .map((a) => JSON.stringify([a.flag, a.op, a.value]))
    .sort()
    .join("|");

/** A condition by what it says, whatever order its keys were written in. */
const condition = (x: Expr | undefined): unknown =>
  x === undefined ? null : "flag" in x ? [x.flag, x.op, x.value] : "not" in x ? { not: condition(x.not) } : "all" in x ? { all: x.all.map(condition) } : { any: x.any.map(condition) };

/** Two choices with one key go to one screen, change the same and open under the same condition: a `false-choice`. */
export const choiceKey = (c: Pick<Screen["choices"][number], "to" | "sets" | "when">): string => `${c.to}#${writes(c.sets)}#${JSON.stringify(condition(c.when))}`;

function falseChoices(s: Screen, emit: (f: Finding) => void): void {
  const seen = new Map<string, string>();
  for (const c of s.choices) {
    const key = choiceKey(c);
    const first = seen.get(key);
    if (first === undefined) seen.set(key, c.id);
    else emit({ kind: "false-choice", screenId: s.id, at: c.id, message: `Choices \`${first}\` and \`${c.id}\` on ${s.id} both go to ${c.to} and change the same.` });
  }
}

/** A look's pick naming nothing it holds: the player would fall back to the first HUD without saying so. */
function lookFindings(g: Game, emit: (f: Finding) => void): void {
  const l = g.look;
  if (l === undefined) return;
  if (l.pickedHud !== undefined && !(l.hud ?? []).some((h) => h.id === l.pickedHud))
    emit({ kind: "look-dangling-pick", at: "pickedHud", message: `The picked HUD \`${l.pickedHud}\` is not among the game's HUD styles.` });
  if (l.pickedArt !== undefined && !(l.art ?? []).some((a) => a.id === l.pickedArt))
    emit({ kind: "look-dangling-pick", at: "pickedArt", message: `The picked art style \`${l.pickedArt}\` is not among the game's art styles.` });
  if (l.pickedShell !== undefined && !(l.shell ?? []).some((s) => s.id === l.pickedShell))
    emit({ kind: "look-dangling-pick", at: "pickedShell", message: `The picked shell \`${l.pickedShell}\` is not among the game's shells.` });
}

/** Every structural defect of the game's graph, its flags, its budgets and its references; [] when clean. */
export function validateGame(g: Game): readonly Finding[] {
  const out: { readonly screen: number; readonly seq: number; readonly f: Finding }[] = [];
  const emit = (screen: number, f: Finding): void => {
    out.push({ screen, seq: out.length, f });
  };
  const graph = gameGraph(g);
  const n = g.screens.length;

  if (g.start !== undefined && graph.start < 0)
    emit(-1, { kind: "missing-target", at: "start", message: `The game starts at ${g.start}, which does not exist.` });
  const reach = graph.start < 0 ? undefined : walk(n, [graph.start], graph.succ);
  const endings: number[] = [];
  g.screens.forEach((s, i) => {
    if (s.ending !== undefined) endings.push(i);
  });
  const finishes = reach === undefined ? undefined : walk(n, endings, graph.pred);
  // An outline with no ending yet: one graph-wide finding, not one `leads-nowhere` per screen.
  if (reach !== undefined && endings.length === 0 && n > 0)
    emit(-1, { kind: "leads-nowhere", message: "The game declares no ending yet, so no path can finish." });

  g.screens.forEach((s, i) => {
    const at = (f: Finding): void => emit(i, f);
    const ways = s.choices.length + (s.next?.length ?? 0);
    if (graph.index.get(s.id) !== i) return;
    if (reach !== undefined && finishes !== undefined) {
      if (reach[i] !== 1 && s.ending !== undefined)
        at({ kind: "ending-unreachable", screenId: s.id, message: `The ending "${s.ending.name}" on ${s.id} is reached by no path from ${g.start ?? "the start"}.` });
      else if (reach[i] !== 1) at({ kind: "orphan", screenId: s.id, message: `${s.id} is reached by no path from ${g.start ?? "the start"}.` });
      else if (endings.length > 0 && finishes[i] !== 1 && ways > 0) at({ kind: "leads-nowhere", screenId: s.id, message: `No ending can be reached from ${s.id}.` });
    }
    if (ways === 0 && s.ending === undefined)
      at({ kind: "dead-end", screenId: s.id, message: `${s.id} has no choices and is not an ending.` });
    for (const c of s.choices)
      if (!graph.index.has(c.to))
        at({ kind: "missing-target", screenId: s.id, at: c.id, message: `Choice \`${c.id}\` on ${s.id} goes to ${c.to}, which does not exist.` });
    for (const r of s.next ?? [])
      if (!graph.index.has(r.to))
        at({ kind: "missing-target", screenId: s.id, at: r.id, message: `Route \`${r.id}\` on ${s.id} goes to ${r.to}, which does not exist.` });
    falseChoices(s, at);
    wayFindings(s, at);
  });
  flagFindings(g, graph, reach, emit);
  textFindings(g, emit);
  stagingFindings(g, emit);
  lookFindings(g, (f) => emit(-1, f));
  mechanicFindings(g, emit);
  heartFindings(g, graph.index, reach, emit);
  secretFindings(g, emit);

  return out
    .sort((a, b) => a.screen - b.screen || (KIND_RANK.get(a.f.kind) ?? 0) - (KIND_RANK.get(b.f.kind) ?? 0) || a.seq - b.seq)
    .map((x) => x.f);
}
