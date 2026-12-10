import type { Expr, Flag, FlagValue, Game, Role } from "./game.ts";
import { holds, leavesOf } from "./gameExpr.ts";
import { ASK_CHOICES, heartFlagName, type HeartValue } from "./gameHeart.ts";

// THE HEART AND THE LIVE WORLD'S FINDINGS, for ./gameValidate.ts (spark dating-sim WP-A, 2026-12-09). The door holds each
// key to its shape; whether the courted role, her flags, the ask and the beats fit together needs the whole game:
//
//   heart-flag-missing  heart on: a role with a heart card lacks `heart-<role>-<value>` for one of the game's values;
//   heart-flag-bad      a heart flag naming a value the game does not keep, a role with no heart card, a name other than
//                       `heart-<about>-<heart>`, bounds other than 0..the value's max, or a flag kept under a heart
//                       name that carries no `heart`. An unknown role is `about-unknown-role`, a non-int or an initial
//                       outside its bounds `bad-bounds` (./gameValidate.mechanics.ts): one defect, one finding;
//   heart-flag-shown    a heart flag with `show`: the player feels her values, never reads them;
//   ask-bad             an ask on a role the game lacks or one with no heart card, or a screen whose choices are not
//                       exactly `yes` and `no` (the engine takes one of the two; any other is never taken). What `ask.yes`
//                       reads is a read like any condition's (./gameValidate.flags.ts: flag-undeclared and the rest);
//   world-bad           world on: no `Game.world`, no landmark, two landmarks on one beat, or (heart on too) no ask, or an
//                       ask that is neither a landmark nor reached from the start;
//   ask-unreachable     an ask whose `yes` no values within its flags' domains can satisfy (loyalty > 5 on a 0..5 flag): she
//                       can never say yes, however the talks go. Exact: each flag is tried at its bounds and on either side
//                       of every value the condition compares it with. A flag undeclared or compared with a value of another
//                       type is ./gameValidate.flags.ts's finding, not this one;
//   mechanic-off        a heart card, an ask while heart is off; a landmark, a world while world is off. A warning: the
//                       game still plays as written (the ask's choices simply show, the landmarks are plain screens).
//
// A heart flag while heart is off is ./gameValidate.mechanics.ts's (it would otherwise be read as a trust flag).

// Spelled locally, not imported from ./gameValidate.ts (an import cycle); each kind is a member of FINDING_KINDS.
type Hit = {
  readonly kind: "heart-flag-missing" | "heart-flag-bad" | "heart-flag-shown" | "ask-bad" | "ask-unreachable" | "world-bad" | "mechanic-off";
  readonly screenId?: string;
  readonly at?: string;
  readonly message: string;
};
type Emit = (screen: number, f: Hit) => void;

/** The first thing wrong with a heart flag, or one kept under a heart name; undefined when it fits or another kind names it. */
function heartFault(f: Flag, kept: { readonly roleId: string; readonly value: HeartValue } | undefined, values: ReadonlyMap<string, HeartValue>, roles: ReadonlyMap<string, Role>): string | undefined {
  if (f.heart === undefined) return kept === undefined ? undefined : `\`${f.name}\` is the name of ${kept.roleId}'s ${kept.value.id}, and the flag carries no heart value.`;
  const value = values.get(f.heart);
  if (value === undefined) return `\`${f.name}\` keeps the heart value \`${f.heart}\`, which the game does not keep.`;
  if (f.about === undefined) return `The heart flag \`${f.name}\` is about no role.`;
  const role = roles.get(f.about);
  if (role === undefined) return undefined;
  if (role.heart === undefined) return `The heart flag \`${f.name}\` is about \`${f.about}\`, who has no heart card.`;
  const name = heartFlagName(f.about, f.heart);
  if (f.name !== name) return `The heart flag \`${f.name}\` is ${f.about}'s ${f.heart}, kept as \`${name}\`.`;
  if (f.type === "int" && (f.min !== 0 || f.max !== value.max)) return `\`${f.name}\` runs ${f.min ?? "…"}..${f.max ?? "…"}; ${f.heart} runs 0..${value.max}.`;
  return undefined;
}

function flagFindings(g: Game, values: readonly HeartValue[], roles: ReadonlyMap<string, Role>, emit: Emit): void {
  const byId = new Map(values.map((v) => [v.id, v]));
  const kept = new Map<string, { readonly roleId: string; readonly value: HeartValue }>();
  for (const r of g.roles) if (r.heart !== undefined) for (const value of values) kept.set(heartFlagName(r.id, value.id), { roleId: r.id, value });
  const declared = new Set(g.flags.map((f) => f.name));
  for (const [name, k] of kept)
    if (!declared.has(name)) emit(-1, { kind: "heart-flag-missing", at: name, message: `${k.roleId}'s ${k.value.id} has no flag \`${name}\`.` });
  for (const f of g.flags) {
    const fault = heartFault(f, kept.get(f.name), byId, roles);
    if (fault !== undefined) emit(-1, { kind: "heart-flag-bad", at: f.name, message: fault });
    if (f.heart !== undefined && f.show !== undefined) emit(-1, { kind: "heart-flag-shown", at: f.name, message: `The heart flag \`${f.name}\` shows as "${f.show.label}".` });
  }
}

/** The first thing wrong with an ask screen's role and choices. */
function askFault(id: string, roleId: string, choices: readonly string[], roles: ReadonlyMap<string, Role>): string | undefined {
  const role = roles.get(roleId);
  if (role === undefined) return `The ask on ${id} is to \`${roleId}\`, and the game has no such role.`;
  if (role.heart === undefined) return `The ask on ${id} is to \`${roleId}\`, who has no heart card.`;
  const want: readonly string[] = [ASK_CHOICES.yes, ASK_CHOICES.no];
  const missing = want.filter((c) => !choices.includes(c));
  if (missing.length > 0) return `The ask on ${id} has no choice \`${missing.join("` or `")}\`.`;
  const extra = choices.filter((c) => !want.includes(c));
  if (extra.length > 0) return `The ask on ${id} also holds \`${extra.join("`, `")}\`, which the engine never takes.`;
  return undefined;
}

/** The most states `canHold` tries before it gives up (undefined: not told). */
const HOLD_TRIES = 4096;

/** Whether some values within the declared flags' domains make `x` hold; undefined when that cannot be told (a flag
 *  undeclared or compared with a value of another type, or too many combinations to try). */
export function canHold(x: Expr, flags: readonly Flag[]): boolean | undefined {
  const byName = new Map(flags.map((f) => [f.name, f]));
  const tries = new Map<string, FlagValue[]>();
  for (const c of leavesOf(x)) {
    const f = byName.get(c.flag);
    if (f === undefined) return undefined;
    const kind = f.type === "int" ? "number" : f.type === "bool" ? "boolean" : "string";
    if (typeof c.value !== kind) return undefined;
    const held = tries.get(f.name) ?? [];
    if (f.type === "bool") held.push(true, false);
    else if (f.type === "enum") held.push(...(f.values ?? []));
    else {
      const v = c.value as number;
      const near = [Math.floor(v) - 1, Math.floor(v), Math.ceil(v), Math.ceil(v) + 1, f.initial as number, ...(f.min === undefined ? [] : [f.min]), ...(f.max === undefined ? [] : [f.max])];
      held.push(...near.filter((n) => Number.isInteger(n) && (f.min === undefined || n >= f.min) && (f.max === undefined || n <= f.max)));
    }
    tries.set(f.name, held);
  }
  const axes = [...tries].map(([name, vs]) => [name, [...new Set(vs)]] as const);
  if (axes.reduce((n, [, vs]) => n * Math.max(1, vs.length), 1) > HOLD_TRIES) return undefined;
  const state: Record<string, FlagValue> = {};
  const go = (i: number): boolean => {
    const axis = axes[i];
    if (axis === undefined) return holds(x, state);
    for (const v of axis[1]) {
      state[axis[0]] = v;
      if (go(i + 1)) return true;
    }
    return false;
  };
  return go(0);
}

function worldFindings(g: Game, index: ReadonlyMap<string, number>, reach: Uint8Array | undefined, heartOn: boolean, emit: Emit): void {
  if (g.world === undefined) emit(-1, { kind: "world-bad", at: "world", message: "The live world has no tone or limits to write in." });
  const beats = new Map<number, string>();
  g.screens.forEach((s, i) => {
    if (s.landmark === undefined || index.get(s.id) !== i) return;
    const first = beats.get(s.landmark.beat);
    if (first === undefined) beats.set(s.landmark.beat, s.id);
    else emit(i, { kind: "world-bad", screenId: s.id, message: `${s.id} and ${first} are both beat ${s.landmark.beat}.` });
  });
  if (beats.size === 0) emit(-1, { kind: "world-bad", message: "The live world has no landmark to route to." });
  if (!heartOn) return;
  const asks = g.screens.flatMap((s, i) => (s.ask === undefined ? [] : [{ s, i }]));
  if (asks.length === 0) emit(-1, { kind: "world-bad", message: "The live world has no ask." });
  else if (reach !== undefined && !asks.some(({ s, i }) => s.landmark !== undefined || reach[i] === 1)) {
    const first = asks[0];
    if (first !== undefined) emit(first.i, { kind: "world-bad", screenId: first.s.id, message: `The ask on ${first.s.id} is no landmark, and no path from ${g.start ?? "the start"} reaches it.` });
  }
}

export function heartFindings(g: Game, index: ReadonlyMap<string, number>, reach: Uint8Array | undefined, emit: Emit): void {
  const m = g.mechanics;
  const roles = new Map<string, Role>();
  for (const r of g.roles) if (!roles.has(r.id)) roles.set(r.id, r);
  if (m?.heart === undefined) for (const r of g.roles) if (r.heart !== undefined) emit(-1, { kind: "mechanic-off", at: r.id, message: `${r.name} has a heart card, and the heart mechanic is off.` });
  if (m?.heart !== undefined) flagFindings(g, m.heart.values, roles, emit);

  g.screens.forEach((s, i) => {
    if (index.get(s.id) !== i) return;
    if (s.ask !== undefined && m?.heart === undefined) emit(i, { kind: "mechanic-off", screenId: s.id, message: `${s.id} is an ask, and the heart mechanic is off.` });
    const fault = s.ask === undefined || m?.heart === undefined ? undefined : askFault(s.id, s.ask.roleId, s.choices.map((c) => c.id), roles);
    if (fault !== undefined) emit(i, { kind: "ask-bad", screenId: s.id, message: fault });
    if (s.ask !== undefined && m?.heart !== undefined && canHold(s.ask.yes, g.flags) === false) {
      const reads = [...new Set(leavesOf(s.ask.yes).map((c) => `\`${c.flag}\``))].join(", ");
      emit(i, { kind: "ask-unreachable", screenId: s.id, message: `No values of ${reads} within their bounds make the ask on ${s.id} say yes.` });
    }
    if (s.landmark !== undefined && m?.world === undefined) emit(i, { kind: "mechanic-off", screenId: s.id, message: `${s.id} is beat ${s.landmark.beat}, and the live world mechanic is off.` });
  });
  if (m?.world === undefined && g.world !== undefined) emit(-1, { kind: "mechanic-off", at: "world", message: "The game has a world, and the live world mechanic is off." });
  if (m?.world !== undefined) worldFindings(g, index, reach, m.heart !== undefined, emit);
}
