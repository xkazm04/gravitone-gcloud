import type { Assign, Cond, Expr, Flag, FlagValue, Game, Screen } from "./game.ts";
import { leavesOf } from "./gameExpr.ts";
import { walk, type GameGraph } from "./gameValidate.graph.ts";

// THE FLAG CONTRACT (registry state-variable-declaration-contract): every name a cond or an assign uses is
// declared once with its type, domain and initial value. Five findings fall out of the declaration:
//
//   flag-undeclared        a cond or assign names a flag `flags` does not hold;
//   flag-out-of-domain     a value outside the flag's type or enum set (and an op the type has no meaning for:
//                          `add` on a bool or an enum, `gt`/`lt` on either), or a declaration whose own initial
//                          value or value set does not fit its type;
//   flag-singleton         a name used exactly once across every cond and assign - almost always a misspelling;
//   write-unread           a name written twice or more that no condition reads (written once: flag-singleton);
//   flag-read-before-write a condition on screen X reads F and NO path from `start` to X carries a write of F, so
//                          the condition can only ever see F's initial value.
//
// READS are the conditions of choices, lines and routes, a live fact's `revealWhen`, an ask's `yes` (heart), and a heart
// secret's `revealWhen` (a role's, on no screen: undeclared or out of domain only, graph-wide; it is a heart value's read). WRITES are the `sets` of
// choices, routes and screens, and with mechanics `checks` on a check's fail: a choice's or a route's reach the screen it
// leads to (a fail's, its fail.to), a screen's own are applied on arrival, so they reach its own lines, choices and
// routes. A check's `stat` is read by the dice, not by a condition: it keeps a flag off write-unread and flag-singleton,
// and a stat no path writes is a fixed score, not a read before a write. A saved walk's `expect` is no read: it asks about a flag, and the story never does.
//
// THE ALTITUDE OF read-before-write is structural, and it is the weaker half of definite assignment on purpose.
// The registry's rule is "some path reaching the read does not write it"; here every flag has a DECLARED initial
// value, so a path that leaves F at its initial value is the author's stated default, not an unassigned read.
// What is definitely a defect is a guard that no write can ever reach: it is a constant wearing a condition.
// No state search: guards are ignored when walking (an edge is a possible transition), so a write behind an
// unsatisfiable guard still counts as reaching. That second altitude is not claimed here.

// The findings this file emits, spelled locally: importing Finding from ./gameValidate.ts would close an import
// cycle (next-structure refuses one), and each kind here is a member of FINDING_KINDS, so the caller's sink takes it.
type Hit = {
  readonly kind: "flag-undeclared" | "flag-read-before-write" | "flag-out-of-domain" | "flag-singleton" | "write-unread";
  readonly screenId?: string;
  readonly at?: string;
  readonly message: string;
};
type Emit = (screen: number, f: Hit) => void;
type Use = { readonly screen: number; readonly read: boolean };

const ops = (type: Flag["type"]): { readonly cond: readonly string[]; readonly assign: readonly string[] } =>
  type === "int" ? { cond: ["eq", "ne", "gt", "lt"], assign: ["set", "add"] } : { cond: ["eq", "ne"], assign: ["set"] };

/** Whether a value is one the flag may hold (./gameReconcile.ts asks it of a save). */
export function inDomain(f: Flag, v: FlagValue): boolean {
  if (f.type === "bool") return typeof v === "boolean";
  if (f.type === "int") return typeof v === "number" && Number.isInteger(v);
  return typeof v === "string" && (f.values ?? []).includes(v);
}

const show = (v: FlagValue): string => (typeof v === "string" ? `\`${v}\`` : String(v));

function declarationFindings(g: Game, emit: Emit): void {
  const seen = new Set<string>();
  for (const f of g.flags) {
    const at = f.name;
    if (seen.has(f.name)) emit(-1, { kind: "flag-out-of-domain", at, message: `\`${f.name}\` is declared more than once.` });
    seen.add(f.name);
    if (f.type === "enum" && (f.values ?? []).length < 2)
      emit(-1, { kind: "flag-out-of-domain", at, message: `The enum \`${f.name}\` has no value set of two or more.` });
    else if (f.type !== "enum" && f.values !== undefined)
      emit(-1, { kind: "flag-out-of-domain", at, message: `The ${f.type} \`${f.name}\` carries an enum value set.` });
    else if (!inDomain(f, f.initial))
      emit(-1, { kind: "flag-out-of-domain", at, message: `\`${f.name}\` starts at ${show(f.initial)}, outside its ${f.type} domain.` });
  }
}

/** Everything on a screen that reads or writes flags, in its order; `to` is the screen its writes reach. */
type Site = { readonly where: string; readonly when?: Expr; readonly sets?: readonly Assign[]; readonly to: string };
function sitesOf(s: Screen, checks: boolean): readonly Site[] {
  return [
    { where: "on arrival", to: s.id, ...(s.sets === undefined ? {} : { sets: s.sets }) },
    ...s.lines.map((l): Site => ({ where: `on line \`${l.id}\``, to: s.id, ...(l.when === undefined ? {} : { when: l.when }) })),
    ...s.choices.map((c): Site => ({ ...c, where: `on choice \`${c.id}\`` })),
    ...(checks ? s.choices.flatMap((c): Site[] => (c.check === undefined ? [] : [{ ...c.check.fail, where: `on the fail of choice \`${c.id}\`` }])) : []),
    ...(s.next ?? []).map((r): Site => ({ ...r, where: `on route \`${r.id}\`` })),
    ...(s.live?.facts ?? []).flatMap((f, n): Site[] => (f.revealWhen === undefined ? [] : [{ where: `on live fact ${n + 1}`, to: s.id, when: f.revealWhen }])),
    ...(s.ask === undefined ? [] : [{ where: "on the ask", to: s.id, when: s.ask.yes }]),
  ];
}

function occurrenceFindings(g: Game, flags: ReadonlyMap<string, Flag>, i: number, where: string, x: Cond | Assign, read: boolean, emit: Emit): void {
  const s = g.screens[i];
  if (s === undefined) return;
  const verb = read ? "reads" : "writes";
  const f = flags.get(x.flag);
  if (f === undefined) {
    emit(i, { kind: "flag-undeclared", screenId: s.id, at: x.flag, message: `${s.id} ${verb} \`${x.flag}\`, which is not declared.` });
    return;
  }
  const allowed = read ? ops(f.type).cond : ops(f.type).assign;
  if (!allowed.includes(x.op))
    emit(i, { kind: "flag-out-of-domain", screenId: s.id, at: x.flag, message: `${s.id} applies \`${x.op}\` to the ${f.type} \`${x.flag}\` ${where}.` });
  else if (!inDomain(f, x.value))
    emit(i, { kind: "flag-out-of-domain", screenId: s.id, at: x.flag, message: `${s.id} ${verb} \`${x.flag}\` as ${show(x.value)}, outside its ${f.type} domain.` });
}

export function flagFindings(g: Game, graph: GameGraph, reach: Uint8Array | undefined, emit: Emit): void {
  declarationFindings(g, emit);
  const flags = new Map<string, Flag>();
  for (const f of g.flags) if (!flags.has(f.name)) flags.set(f.name, f);

  const uses = new Map<string, Use[]>();
  const use = (name: string, u: Use): void => {
    const list = uses.get(name);
    if (list === undefined) uses.set(name, [u]);
    else list.push(u);
  };
  /** Per flag, the screens a write of it on a reachable screen arrives at. */
  const landings = new Map<string, number[]>();
  const statRead = new Set(g.screens.flatMap((s) => s.choices.flatMap((c) => (c.check?.stat === undefined ? [] : [c.check.stat]))));
  // A heart value is written by a live talk's moves (./gameHeart.ts), never by a `sets`: a read of one is neither a lone
  // use nor a read before any write. With heart off it is a warning already (mechanic-off), not a second finding.
  const moved = new Set(g.flags.flatMap((f) => (f.heart === undefined ? [] : [f.name])));
  g.screens.forEach((s, i) => {
    for (const site of sitesOf(s, g.mechanics?.checks !== undefined)) {
      for (const x of leavesOf(site.when)) {
        occurrenceFindings(g, flags, i, site.where, x, true, emit);
        use(x.flag, { screen: i, read: true });
      }
      const to = graph.index.get(site.to);
      for (const a of site.sets ?? []) {
        occurrenceFindings(g, flags, i, site.where, a, false, emit);
        use(a.flag, { screen: i, read: false });
        // An ending is left by nothing, so only what it sets on arrival is ever written.
        if (to === undefined || reach?.[i] !== 1 || (s.ending !== undefined && to !== i)) continue;
        const at = landings.get(a.flag);
        if (at === undefined) landings.set(a.flag, [to]);
        else at.push(to);
      }
    }
  });

  for (const r of g.roles)
    (r.heart?.secrets ?? []).forEach((f, n) => {
      for (const x of leavesOf(f.revealWhen)) {
        const flag = flags.get(x.flag);
        const which = `${r.id}'s secret ${n + 1}`;
        if (flag === undefined) emit(-1, { kind: "flag-undeclared", at: x.flag, message: `${which} reads \`${x.flag}\`, which is not declared.` });
        else if (!ops(flag.type).cond.includes(x.op) || !inDomain(flag, x.value))
          emit(-1, { kind: "flag-out-of-domain", at: x.flag, message: `${which} reads the ${flag.type} \`${x.flag}\` as \`${x.op}\` ${show(x.value)}.` });
      }
    });

  for (const [name, list] of uses) {
    const only = list.length === 1 ? list[0] : undefined;
    const s = only === undefined ? undefined : g.screens[only.screen];
    if (only === undefined || s === undefined || statRead.has(name) || moved.has(name)) continue;
    emit(only.screen, { kind: "flag-singleton", screenId: s.id, at: name, message: `\`${name}\` appears only once in the game, on ${s.id}.` });
  }
  for (const [name, list] of uses) {
    if (list.length < 2 || !flags.has(name) || statRead.has(name) || list.some((u) => u.read)) continue;
    const on = [...new Set(list.map((u) => g.screens[u.screen]?.id ?? ""))];
    emit(-1, { kind: "write-unread", at: name, message: `\`${name}\` is written on ${on.slice(0, 3).join(", ")}${on.length > 3 ? ` and ${on.length - 3} more` : ""}, and no condition reads it.` });
  }

  if (reach === undefined) return;
  for (const [name, list] of uses) {
    if (!flags.has(name) || moved.has(name) || !list.some((u) => u.read && reach[u.screen] === 1)) continue;
    const written = walk(g.screens.length, landings.get(name) ?? [], graph.succ);
    const said = new Set<number>();
    for (const u of list) {
      const s = g.screens[u.screen];
      if (!u.read || s === undefined || reach[u.screen] !== 1 || written[u.screen] === 1 || said.has(u.screen)) continue;
      said.add(u.screen);
      emit(u.screen, { kind: "flag-read-before-write", screenId: s.id, at: name, message: `${s.id} reads \`${name}\`, which no path to it writes.` });
    }
  }
}
