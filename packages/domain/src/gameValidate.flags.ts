import type { Assign, Cond, Flag, FlagValue, Game } from "./game.ts";
import { leavesOf } from "./gameExpr.ts";
import { walk, type GameGraph } from "./gameValidate.graph.ts";

// THE FLAG CONTRACT (registry state-variable-declaration-contract): every name a cond or an assign uses is
// declared once with its type, domain and initial value. Four findings fall out of the declaration:
//
//   flag-undeclared        a cond or assign names a flag `flags` does not hold;
//   flag-out-of-domain     a value outside the flag's type or enum set (and an op the type has no meaning for:
//                          `add` on a bool or an enum, `gt`/`lt` on either), or a declaration whose own initial
//                          value or value set does not fit its type;
//   flag-singleton         a name used exactly once across every cond and assign - almost always a misspelling;
//   flag-read-before-write a guard on screen X reads F and NO path from `start` to X carries a write of F, so
//                          the guard can only ever see F's initial value.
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
  readonly kind: "flag-undeclared" | "flag-read-before-write" | "flag-out-of-domain" | "flag-singleton";
  readonly screenId?: string;
  readonly at?: string;
  readonly message: string;
};
type Emit = (screen: number, f: Hit) => void;
type Use = { readonly screen: number; readonly choice: string; readonly read: boolean };

const ops = (type: Flag["type"]): { readonly cond: readonly string[]; readonly assign: readonly string[] } =>
  type === "int" ? { cond: ["eq", "ne", "gt", "lt"], assign: ["set", "add"] } : { cond: ["eq", "ne"], assign: ["set"] };

function inDomain(f: Flag, v: FlagValue): boolean {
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

function occurrenceFindings(g: Game, flags: ReadonlyMap<string, Flag>, i: number, choice: string, x: Cond | Assign, read: boolean, emit: Emit): void {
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
    emit(i, { kind: "flag-out-of-domain", screenId: s.id, at: x.flag, message: `${s.id} applies \`${x.op}\` to the ${f.type} \`${x.flag}\` on choice \`${choice}\`.` });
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
  g.screens.forEach((s, i) => {
    for (const c of s.choices) {
      for (const x of leavesOf(c.when)) {
        occurrenceFindings(g, flags, i, c.id, x, true, emit);
        use(x.flag, { screen: i, choice: c.id, read: true });
      }
      for (const a of c.sets ?? []) {
        occurrenceFindings(g, flags, i, c.id, a, false, emit);
        use(a.flag, { screen: i, choice: c.id, read: false });
      }
    }
  });

  for (const [name, list] of uses) {
    const only = list.length === 1 ? list[0] : undefined;
    const s = only === undefined ? undefined : g.screens[only.screen];
    if (only === undefined || s === undefined) continue;
    emit(only.screen, { kind: "flag-singleton", screenId: s.id, at: name, message: `\`${name}\` appears only once in the game, on ${s.id}.` });
  }

  if (reach === undefined) return;
  for (const [name, list] of uses) {
    if (!flags.has(name) || !list.some((u) => u.read && reach[u.screen] === 1)) continue;
    const seeds: number[] = [];
    g.screens.forEach((s, i) => {
      if (reach[i] !== 1) return;
      for (const c of s.choices) {
        if (!(c.sets ?? []).some((a) => a.flag === name)) continue;
        const j = graph.index.get(c.to);
        if (j !== undefined) seeds.push(j);
      }
    });
    const written = walk(g.screens.length, seeds, graph.succ);
    const said = new Set<number>();
    for (const u of list) {
      const s = g.screens[u.screen];
      if (!u.read || s === undefined || reach[u.screen] !== 1 || written[u.screen] === 1 || said.has(u.screen)) continue;
      said.add(u.screen);
      emit(u.screen, { kind: "flag-read-before-write", screenId: s.id, at: name, message: `${s.id} reads \`${name}\`, which no path to it writes.` });
    }
  }
}
