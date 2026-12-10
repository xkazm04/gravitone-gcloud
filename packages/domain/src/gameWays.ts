import { err, ok, type Result } from "./errors.ts";
import type { Assign, Choice, Expr, Game, Line, Screen } from "./game.ts";
import { DROPPED, penKey, wayKeys, type PenSpot, type WayField } from "./gamePen.ts";
import { pickProblem, setProblem } from "./gameWhenPick.ts";

// THE OWNER'S EDITS OF A WAY ON (tiger C4): a closed list sized to the story fixes the owner has needed - a way's label,
// target, condition, writes, once and lock; a way added or dropped; a line's condition; a line added; one way into a join given
// its own copy of the screen. Pure: each answers the next game and the marks it makes, so lib/games/ways.ts writes it under the
// game's lock and the room's as-if check plays it on a copy first. Every field an edit sets is the owner's from then on
// (./gamePen.ts). The door (./game.schema.ts) still reads the result; budgets are its to hold.

export type WayPatch = {
  readonly label?: string;
  readonly to?: string;
  /** null: always open. */
  readonly when?: Expr | null;
  /** null or []: writes nothing. */
  readonly sets?: readonly Assign[] | null;
  readonly once?: boolean;
  /** While its condition does not hold: shown locked (null, the default) or hidden. */
  readonly closed?: "hide" | "lock" | null;
  readonly closedNote?: string | null;
};

export type NewWay = { readonly id?: string; readonly label: string; readonly to: string; readonly when?: Expr; readonly sets?: readonly Assign[]; readonly once?: boolean };
export type NewLine = { readonly id?: string; readonly roleId: string; readonly text: string; readonly direction?: string; readonly when?: Expr };

export type WayEdit =
  | { readonly act: "set"; readonly screenId: string; readonly wayId: string; readonly patch: WayPatch }
  | { readonly act: "add"; readonly screenId: string; readonly way: NewWay }
  | { readonly act: "drop"; readonly screenId: string; readonly wayId: string }
  | { readonly act: "lineWhen"; readonly screenId: string; readonly lineId: string; readonly when: Expr | null }
  | { readonly act: "addLine"; readonly screenId: string; readonly line: NewLine }
  | { readonly act: "split"; readonly screenId: string; readonly wayId: string };

/** The next game, the marks the edit makes and lifts, and what it made (a new way's, line's or screen's id). */
export type Edited = { readonly game: Game; readonly mark: readonly string[]; readonly lift: readonly string[]; readonly made?: string };

const wayMark = (screenId: string, id: string, field: WayField | typeof DROPPED): string => penKey({ on: "way", screenId, id, field } satisfies PenSpot);
const lineMark = (screenId: string, id: string, field: "text" | "direction" | "when"): string => penKey({ on: "line", screenId, id, field });

/** `x` with a key set, or omitted for no value. */
function put<T extends object>(x: T, key: string, value: unknown): T {
  const rest = Object.fromEntries(Object.entries(x).filter(([k]) => k !== key));
  return (value === undefined ? rest : { ...rest, [key]: value }) as T;
}

const withScreen = (g: Game, s: Screen): Game => ({ ...g, screens: g.screens.map((x) => (x.id === s.id ? s : x)) });

/** The first `<prefix><n>` free among `taken`, n from `from`, in the spelling the held ids use. */
function nextId(taken: readonly string[], fallback: string): string {
  const nums = taken.map((t) => /^(.*?)(\d+)$/.exec(t)).filter((m): m is RegExpExecArray => m !== null);
  const prefix = nums.at(-1)?.[1] ?? fallback;
  let n = Math.max(0, ...nums.filter((m) => m[1] === prefix).map((m) => Number(m[2]))) + 1;
  while (taken.includes(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

/** How many ways lead into a screen: choices, a check's fail, routes on. */
export function waysInto(g: Game, id: string): number {
  return g.screens.reduce((n, s) => n + s.choices.filter((c) => c.to === id).length + s.choices.filter((c) => c.check?.fail.to === id).length + (s.next ?? []).filter((r) => r.to === id).length, 0);
}

function whenRefusal(g: Game, held: Expr | undefined, next: Expr | undefined | null, what: string): string | undefined {
  if (held !== undefined && pickProblem(g.flags, held)?.startsWith("a condition deeper") === true) return `${what}'s condition is deeper than the picker says; it stays the agent's`;
  return next === null || next === undefined ? undefined : pickProblem(g.flags, next);
}

function setsRefusal(g: Game, sets: readonly Assign[] | null | undefined): string | undefined {
  for (const a of sets ?? []) {
    const no = setProblem(g.flags, a);
    if (no !== undefined) return no;
  }
  return undefined;
}

function patched(g: Game, s: Screen, c: Choice, p: WayPatch): Result<Choice> {
  const what = `${s.id}/${c.id}`;
  if (p.to !== undefined && !g.screens.some((x) => x.id === p.to)) return err("not-found", `${g.slug} has no screen ${p.to}`);
  const no = (p.when === undefined ? undefined : whenRefusal(g, c.when, p.when, what)) ?? setsRefusal(g, p.sets);
  if (no !== undefined) return err("refused", no);
  let next: Choice = c;
  if (p.label !== undefined) next = { ...next, label: p.label.trim() };
  if (p.to !== undefined) next = { ...next, to: p.to };
  if (p.when !== undefined) next = put(next, "when", p.when ?? undefined);
  if (p.sets !== undefined) next = put(next, "sets", p.sets === null || p.sets.length === 0 ? undefined : p.sets);
  if (p.once !== undefined) next = put(next, "once", p.once ? true : undefined);
  if (p.closed !== undefined) next = put(next, "closed", p.closed ?? undefined);
  if (p.closedNote !== undefined) next = put(next, "closedNote", p.closedNote === null || p.closedNote.trim() === "" ? undefined : p.closedNote.trim());
  return ok(next);
}

const PATCH_FIELDS: readonly (keyof WayPatch & WayField)[] = ["label", "to", "when", "sets", "once", "closed", "closedNote"];

/** One owner's edit on a game; a refusal names what is not there or not the owner's to say. */
export function applyWayEdit(g: Game, e: WayEdit): Result<Edited> {
  const s = g.screens.find((x) => x.id === e.screenId);
  if (s === undefined) return err("not-found", `${g.slug} has no screen ${e.screenId}`);
  const way = (id: string): Result<Choice> => {
    const c = s.choices.find((x) => x.id === id);
    return c === undefined ? err("not-found", `${g.slug} has no way ${s.id}/${id}`) : ok(c);
  };
  switch (e.act) {
    case "set": {
      const c = way(e.wayId);
      if (!c.ok) return c;
      const fields = PATCH_FIELDS.filter((f) => e.patch[f] !== undefined);
      if (fields.length === 0) return err("invalid", `an edit of ${s.id}/${e.wayId} names a field`);
      const next = patched(g, s, c.value, e.patch);
      if (!next.ok) return next;
      return ok({ game: withScreen(g, { ...s, choices: s.choices.map((x) => (x.id === e.wayId ? next.value : x)) }), mark: fields.map((f) => wayMark(s.id, e.wayId, f)), lift: [] });
    }
    case "add": {
      const id = e.way.id ?? nextId(s.choices.map((c) => c.id), "way-");
      if (s.choices.some((c) => c.id === id)) return err("conflict", `${s.id} has a way ${id} already`);
      const bare: Choice = { id, label: e.way.label, to: e.way.to };
      const c = patched(g, s, bare, { ...(e.way.when === undefined ? {} : { when: e.way.when }), ...(e.way.sets === undefined ? {} : { sets: e.way.sets }), ...(e.way.once === undefined ? {} : { once: e.way.once }), label: e.way.label, to: e.way.to });
      if (!c.ok) return c;
      const fields: readonly WayField[] = ["label", "to", ...(e.way.when === undefined ? [] : (["when"] as const)), ...(e.way.sets === undefined ? [] : (["sets"] as const)), ...(e.way.once === undefined ? [] : (["once"] as const))];
      return ok({ game: withScreen(g, { ...s, choices: [...s.choices, c.value] }), mark: fields.map((f) => wayMark(s.id, id, f)), lift: [wayMark(s.id, id, DROPPED)], made: id });
    }
    case "drop": {
      const c = way(e.wayId);
      if (!c.ok) return c;
      if (s.timer?.choiceId === e.wayId) return err("refused", `${s.id}'s clock takes ${e.wayId} by itself; that is the agent's to move first`);
      return ok({ game: withScreen(g, { ...s, choices: s.choices.filter((x) => x.id !== e.wayId) }), mark: [wayMark(s.id, e.wayId, DROPPED)], lift: wayKeys(s.id, e.wayId).filter((k) => !k.endsWith(`/${DROPPED}`)) });
    }
    case "lineWhen": {
      const l = s.lines.find((x) => x.id === e.lineId);
      if (l === undefined) return err("not-found", `${g.slug} has no line ${s.id}/${e.lineId}`);
      const no = whenRefusal(g, l.when, e.when, `${s.id}/${l.id}`);
      if (no !== undefined) return err("refused", no);
      const next = put<Line>(l, "when", e.when ?? undefined);
      return ok({ game: withScreen(g, { ...s, lines: s.lines.map((x) => (x.id === l.id ? next : x)) }), mark: [lineMark(s.id, l.id, "when")], lift: [] });
    }
    case "addLine": {
      const id = e.line.id ?? nextId(s.lines.map((l) => l.id), "l");
      if (s.lines.some((l) => l.id === id)) return err("conflict", `${s.id} has a line ${id} already`);
      if (e.line.roleId !== "narrator" && !g.roles.some((r) => r.id === e.line.roleId)) return err("not-found", `${g.slug} has no role ${e.line.roleId}`);
      const no = e.line.when === undefined ? undefined : pickProblem(g.flags, e.line.when);
      if (no !== undefined) return err("refused", no);
      const dir = e.line.direction?.trim();
      const line: Line = { id, roleId: e.line.roleId, text: e.line.text.trim(), ...(dir === undefined || dir === "" ? {} : { direction: dir }), ...(e.line.when === undefined ? {} : { when: e.line.when }), takes: [] };
      return ok({ game: withScreen(g, { ...s, lines: [...s.lines, line] }), mark: (["text", "direction", "when"] as const).map((f) => lineMark(s.id, id, f)), lift: [], made: id });
    }
    case "split": {
      const c = way(e.wayId);
      if (!c.ok) return c;
      const target = g.screens.find((x) => x.id === c.value.to);
      if (target === undefined) return err("not-found", `${g.slug} has no screen ${c.value.to}`);
      if (waysInto(g, target.id) < 2) return err("refused", `${s.id}/${e.wayId} is the only way into ${target.id}; there is no join to split`);
      const id = nextId([...g.screens.map((x) => x.id), ...(g.retired ?? [])].filter((x) => /^s-\d+$/.test(x)), "s-");
      const copy: Screen = { ...target, id };
      const from = withScreen(g, { ...s, choices: s.choices.map((x) => (x.id === e.wayId ? { ...x, to: id } : x)) });
      // The copy stands beside its original in the file, where a reader of the screens looks for it.
      const i = from.screens.findIndex((x) => x.id === target.id) + 1;
      return ok({ game: { ...from, screens: [...from.screens.slice(0, i), copy, ...from.screens.slice(i)] }, mark: [wayMark(s.id, e.wayId, "to")], lift: [], made: id });
    }
  }
}
