import { GAME_MAX, type Flag, type Game } from "./game.ts";

// THE MECHANICS' FINDINGS, for ./gameValidate.ts (spark game-mechanics WP-1). The door (./game.schema.ts) holds each new key
// to its shape; whether it fits the rest of the game needs the whole game, so it is named here and never refused:
//
//   bad-bounds           bounds on a flag that is not an int, min above max, an initial or a `set` outside the bounds,
//                        a `lamps`/`count` show on a flag that is not an int, or a trust flag (`about`) that is not an int;
//   about-unknown-role   a trust flag's `about` names no role;
//   about-needs-bounds   a trust (or heart) int without both min and max: its meter has no ends;
//   check-bad-stat       a check's stat is no declared int flag;
//   check-fail-dangling  a check's fail goes to a screen the game lacks (with checks on, choose refuses that outcome);
//   live-unknown-role    a live screen's role is no role of the game;
//   live-no-choices      a live screen with no choice to land on: the model names an outcome among the screen's choices;
//   mechanic-off         a check, a live screen, a shown flag, a trust flag or a heart flag while its mechanic is off. The game still
//                        plays (a check succeeds, a live screen shows its choices, a meter is not drawn), so this one is a
//                        warning: WARNING_KINDS in ./gameValidate.ts.
//
// A text past its budget is `over-budget`, as everywhere: the door refuses it, a game built in memory may still hold it.

// Spelled locally, not imported from ./gameValidate.ts (an import cycle); each kind is a member of FINDING_KINDS.
type Hit = {
  readonly kind:
    | "bad-bounds"
    | "about-unknown-role"
    | "about-needs-bounds"
    | "check-bad-stat"
    | "check-fail-dangling"
    | "live-unknown-role"
    | "live-no-choices"
    | "mechanic-off"
    | "over-budget";
  readonly screenId?: string;
  readonly at?: string;
  readonly message: string;
};
type Emit = (screen: number, f: Hit) => void;

const NEEDS_INT = new Set(["lamps", "count"]);

/** Whether a number sits inside a flag's bounds (no bound on a side holds every number there). */
export const inBounds = (f: Pick<Flag, "min" | "max">, v: number): boolean => (f.min === undefined || v >= f.min) && (f.max === undefined || v <= f.max);

/** The first thing wrong with a flag's bounds, show or `about` as an int: one defect, one finding. */
function boundsFault(f: Flag): string | undefined {
  const bounded = f.min !== undefined || f.max !== undefined;
  if (f.type !== "int" && bounded) return `The ${f.type} \`${f.name}\` has bounds; only an int can.`;
  if (f.type !== "int" && f.about !== undefined)
    return f.heart === undefined ? `The trust flag \`${f.name}\` is a ${f.type}; trust is an int.` : `The heart flag \`${f.name}\` is a ${f.type}; a heart value is an int.`;
  if (f.type !== "int" && f.show !== undefined && NEEDS_INT.has(f.show.as)) return `The ${f.type} \`${f.name}\` shows as ${f.show.as}; only an int can.`;
  if (f.min !== undefined && f.max !== undefined && f.min > f.max) return `\`${f.name}\` has min ${f.min} above max ${f.max}.`;
  if (typeof f.initial === "number" && !inBounds(f, f.initial)) return `\`${f.name}\` starts at ${f.initial}, outside ${f.min ?? "…"}..${f.max ?? "…"}.`;
  return undefined;
}

function over(emit: Emit, screen: number, screenId: string | undefined, what: string, at: string, length: number, max: number, unit = "characters"): void {
  if (length > max) emit(screen, { kind: "over-budget", ...(screenId === undefined ? {} : { screenId }), at, message: `${what} runs ${length} ${unit}, past ${max}.` });
}

function flagFindings(g: Game, roles: ReadonlySet<string>, emit: Emit): void {
  const m = g.mechanics;
  for (const f of g.flags) {
    const at = f.name;
    const what = f.heart === undefined ? "trust" : "heart";
    const fault = boundsFault(f);
    if (fault !== undefined) emit(-1, { kind: "bad-bounds", at, message: fault });
    if (f.about !== undefined && !roles.has(f.about)) emit(-1, { kind: "about-unknown-role", at, message: `The ${what} flag \`${f.name}\` is about \`${f.about}\`, and the game has no such role.` });
    if (f.about !== undefined && f.type === "int" && (f.min === undefined || f.max === undefined))
      emit(-1, { kind: "about-needs-bounds", at, message: `The ${what} flag \`${f.name}\` needs both a min and a max.` });
    // A heart flag (spark dating-sim) is no trust meter: it is hidden, and ./gameValidate.heart.ts holds it while heart is on.
    if (f.heart !== undefined) {
      if (m?.heart === undefined) emit(-1, { kind: "mechanic-off", at, message: `\`${f.name}\` is a heart value of \`${f.about ?? "no role"}\`, and the heart mechanic is off.` });
    } else if (f.about !== undefined && m?.trust === undefined)
      emit(-1, { kind: "mechanic-off", at, message: `\`${f.name}\` is trust toward \`${f.about}\`, and the trust mechanic is off.` });
    else if (f.show !== undefined && m?.counters === undefined && (f.about === undefined || m?.trust === undefined))
      emit(-1, { kind: "mechanic-off", at, message: `\`${f.name}\` shows as "${f.show.label}", and the counters mechanic is off.` });
    if (f.show !== undefined) {
      over(emit, -1, undefined, `The label of \`${f.name}\``, at, f.show.label.length, GAME_MAX.showLabel);
      for (const n of [f.show.up, f.show.down]) if (n !== undefined) over(emit, -1, undefined, `A notice of \`${f.name}\``, at, n.length, GAME_MAX.notice);
    }
  }
  for (const b of m?.checks?.bands ?? []) over(emit, -1, undefined, `The odds word "${b.word.slice(0, 24)}"`, "checks", b.word.length, GAME_MAX.bandWord);
}

export function mechanicFindings(g: Game, emit: Emit): void {
  const roles = new Set(g.roles.map((r) => r.id));
  const flags = new Map<string, Flag>();
  for (const f of g.flags) if (!flags.has(f.name)) flags.set(f.name, f);
  const screens = new Set(g.screens.map((s) => s.id));
  flagFindings(g, roles, emit);

  g.screens.forEach((s, i) => {
    const id = s.id;
    const writes = [
      { where: `${id} on arrival`, at: undefined, sets: s.sets },
      ...s.choices.flatMap((c) => [
        { where: `Choice \`${c.id}\` on ${id}`, at: c.id, sets: c.sets },
        { where: `The fail of choice \`${c.id}\` on ${id}`, at: c.id, sets: c.check?.fail.sets },
      ]),
      ...(s.next ?? []).map((r) => ({ where: `Route \`${r.id}\` on ${id}`, at: r.id, sets: r.sets })),
    ];
    for (const w of writes)
      for (const a of w.sets ?? []) {
        const f = flags.get(a.flag);
        if (a.op === "set" && typeof a.value === "number" && f?.type === "int" && !inBounds(f, a.value))
          emit(i, { kind: "bad-bounds", screenId: id, ...(w.at === undefined ? {} : { at: w.at }), message: `${w.where} sets \`${a.flag}\` to ${a.value}, outside ${f.min ?? "…"}..${f.max ?? "…"}.` });
      }
    for (const c of s.choices) {
      const k = c.check;
      if (k === undefined) continue;
      const stat = k.stat === undefined ? undefined : flags.get(k.stat);
      if (k.stat !== undefined && stat?.type !== "int")
        emit(i, { kind: "check-bad-stat", screenId: id, at: c.id, message: `The check on \`${c.id}\` (${id}) adds \`${k.stat}\`, which is ${stat === undefined ? "not declared" : `a ${stat.type}`}, not an int.` });
      if (!screens.has(k.fail.to))
        emit(i, { kind: "check-fail-dangling", screenId: id, at: c.id, message: `On a fail, choice \`${c.id}\` on ${id} goes to ${k.fail.to}, which does not exist.` });
      if (g.mechanics?.checks === undefined)
        emit(i, { kind: "mechanic-off", screenId: id, at: c.id, message: `Choice \`${c.id}\` on ${id} has a check, and the checks mechanic is off.` });
    }
    const live = s.live;
    if (live === undefined) return;
    if (!roles.has(live.roleId)) emit(i, { kind: "live-unknown-role", screenId: id, at: live.roleId, message: `The live moment on ${id} questions \`${live.roleId}\`, and the game has no such role.` });
    if (s.choices.length === 0) emit(i, { kind: "live-no-choices", screenId: id, message: `The live moment on ${id} has no choice to land on.` });
    if (g.mechanics?.live === undefined) emit(i, { kind: "mechanic-off", screenId: id, message: `${id} is a live moment, and the live mechanic is off.` });
    over(emit, i, id, `The live goal on ${id}`, "live", live.goal.length, GAME_MAX.liveGoal);
    over(emit, i, id, `The live moment on ${id}`, "live", live.facts.length, GAME_MAX.liveFacts, "facts");
    over(emit, i, id, `The live moment on ${id}`, "live", live.turnsMax, GAME_MAX.liveTurns, "turns");
    live.facts.forEach((f, n) => over(emit, i, id, `Live fact ${n + 1} on ${id}`, "live", f.text.length, GAME_MAX.liveFact));
  });
}
