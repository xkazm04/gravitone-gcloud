import { ENDING_KINDS, isCast, isRecorded, NARRATOR, type EndingKind, type Game, type Line, type Take } from "./game.ts";

// WHAT THE PRODUCTION ROOM READS OFF A GAME (spark games S2 WP4), pure and derived - none of it is stored, since every
// figure is a reading of what the screens already hold.
//
//   beat     a screen's place in story chronology: the longest path to it from a root (a screen nothing leads to -
//            the start, or an orphan's root). The longest, not the shortest, so a merge sits after the longer branch
//            that reaches it and the ribbon never draws a screen before something that leads into it. A graph with a
//            loop (a defect the validator names) is read as the DAG of its forward edges in topological order.
//   act      the block a screen's id was numbered in: s-1.. act I, s-101.. act II (act = floor((n-1)/100)+1).
//   counts   per department: written, drawn, cast, voiced, and what waits on what.
//
// The contest winner (games-story-tree-r2 entry C/1) derived the same figures in the page; here they are the port's.

/** The act a screen id was numbered in. */
export function actOf(screenId: string): number {
  const n = Number(screenId.slice(2));
  return Number.isInteger(n) && n >= 1 ? Math.floor((n - 1) / 100) + 1 : 1;
}

const numOf = (id: string): number => {
  const n = Number(id.slice(2));
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};

export type GameBeats = {
  /** Beat per screen id, 0 for a root. */
  readonly beat: ReadonlyMap<string, number>;
  /** Screens on the longest path: the deepest beat + 1; 0 for a game with no screens. */
  readonly longest: number;
  /** The screens with a choice or a route into each screen, each once, in screen order. */
  readonly from: ReadonlyMap<string, readonly string[]>;
};

/** Every screen's beat: the longest path to it from a root, in topological order (Kahn, ties by id number). */
export function gameBeats(g: Pick<Game, "screens">): GameBeats {
  const ids = g.screens.map((s) => s.id);
  const known = new Set(ids);
  const succ = new Map<string, string[]>(ids.map((id) => [id, []]));
  const from = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const s of g.screens) {
    for (const c of [...s.choices, ...(s.next ?? [])]) {
      if (!known.has(c.to) || c.to === s.id) continue;
      const out = succ.get(s.id) ?? [];
      if (out.includes(c.to)) continue;
      out.push(c.to);
      from.get(c.to)?.push(s.id);
    }
  }
  const indeg = new Map<string, number>(ids.map((id) => [id, from.get(id)?.length ?? 0]));
  const byNum = (a: string, b: string): number => numOf(a) - numOf(b) || a.localeCompare(b);
  const queue = ids.filter((id) => indeg.get(id) === 0).sort(byNum);
  const order: string[] = [];
  for (let i = 0; i < queue.length; i += 1) {
    const id = queue[i] as string;
    order.push(id);
    for (const t of succ.get(id) ?? []) {
      const d = (indeg.get(t) ?? 0) - 1;
      indeg.set(t, d);
      if (d === 0) queue.push(t);
    }
  }
  // A loop's screens never reach in-degree 0: they follow, in id order, and only edges forward in the order count.
  const placed = new Set(order);
  order.push(...ids.filter((id) => !placed.has(id)).sort(byNum));
  const rank = new Map(order.map((id, i) => [id, i]));
  const beat = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const id of order) {
    const b = beat.get(id) ?? 0;
    for (const t of succ.get(id) ?? []) {
      if ((rank.get(t) ?? 0) <= (rank.get(id) ?? 0)) continue;
      if ((beat.get(t) ?? 0) < b + 1) beat.set(t, b + 1);
    }
  }
  const deepest = ids.reduce((m, id) => Math.max(m, beat.get(id) ?? 0), -1);
  return { beat, longest: deepest + 1, from };
}

export type GameAct = {
  readonly act: number;
  readonly screens: number;
  /** The beats the act spans, inclusive. */
  readonly firstBeat: number;
  readonly lastBeat: number;
  readonly lines: number;
  /** The act's earliest screen by beat (then id). */
  readonly first: string;
  readonly endings: number;
};

/** The acts the screens' ids were numbered in, each with the beats it spans. Acts with no screen are left out. */
export function gameActs(g: Pick<Game, "screens">, beats: GameBeats): readonly GameAct[] {
  const acts = new Map<number, { screens: number; first: number; last: number; lines: number; firstId: string; firstKey: [number, number]; endings: number }>();
  for (const s of g.screens) {
    const a = actOf(s.id);
    const b = beats.beat.get(s.id) ?? 0;
    const key: [number, number] = [b, numOf(s.id)];
    const held = acts.get(a);
    if (held === undefined) {
      acts.set(a, { screens: 1, first: b, last: b, lines: s.lines.length, firstId: s.id, firstKey: key, endings: s.ending === undefined ? 0 : 1 });
      continue;
    }
    held.screens += 1;
    held.first = Math.min(held.first, b);
    held.last = Math.max(held.last, b);
    held.lines += s.lines.length;
    if (s.ending !== undefined) held.endings += 1;
    if (key[0] < held.firstKey[0] || (key[0] === held.firstKey[0] && key[1] < held.firstKey[1])) {
      held.firstId = s.id;
      held.firstKey = key;
    }
  }
  return [...acts.entries()]
    .sort((x, y) => x[0] - y[0])
    .map(([act, v]) => ({ act, screens: v.screens, firstBeat: v.first, lastBeat: v.last, lines: v.lines, first: v.firstId, endings: v.endings }));
}

/** The take a line plays: its `active` one, else the newest recorded, else the newest (a DRY run's silence never plays
 *  over a recording it was made after). */
export function playedTake(l: Line): Take | undefined {
  if (l.active !== undefined) {
    const t = l.takes.find((x) => x.id === l.active);
    if (t !== undefined) return t;
  }
  return l.takes.findLast(isRecorded) ?? l.takes[l.takes.length - 1];
}

export type StaleTest = (line: Line, take: Take) => boolean;

export type GameDepartments = {
  readonly screens: number;
  /** Screens whose `happens` is written. */
  readonly written: number;
  /** Screens with at least one picture variant, and with a picked one. */
  readonly drawn: number;
  readonly picked: number;
  readonly variants: number;
  readonly roles: number;
  /** Roles with a cast voice; a DRY run's stand-in is none. */
  readonly cast: number;
  readonly lines: number;
  /** Lines with at least one recorded take, and the recorded takes: a DRY run's silence counts in neither. */
  readonly voiced: number;
  readonly takes: number;
  /** Lines whose played take no longer matches their words. */
  readonly stale: number;
  /** Lines with no recorded take yet, and the distinct speakers they wait on. */
  readonly waiting: { readonly lines: number; readonly voices: number };
  /** Speakers with lines and no cast voice (an uncast narrator speaks in the catalog's narration voice). */
  readonly uncast: number;
  readonly choices: number;
  readonly flags: number;
  readonly endings: Readonly<Record<EndingKind, number>>;
};

export type GameSpeaker = {
  /** A role id, or NARRATOR. */
  readonly id: string;
  readonly name: string;
  readonly cast: boolean;
  readonly lines: number;
  /** Characters of the lines' words. */
  readonly chars: number;
  /** The screens it speaks on, in screen order. */
  readonly screens: readonly string[];
  /** Lines per act, index 0 = act I, through the last act any screen is in. */
  readonly perAct: readonly number[];
};

/** Per-department counts. `isStale` is the take test (lib/games: a take billed for other words than the line's). */
export function gameDepartments(g: Game, isStale: StaleTest): GameDepartments {
  const endings = Object.fromEntries(ENDING_KINDS.map((k) => [k, 0])) as Record<EndingKind, number>;
  let written = 0;
  let drawn = 0;
  let picked = 0;
  let variants = 0;
  let lines = 0;
  let voiced = 0;
  let takes = 0;
  let stale = 0;
  let choices = 0;
  let waitingLines = 0;
  const waitingOn = new Set<string>();
  const speakers = new Set<string>();
  for (const s of g.screens) {
    if (s.happens.trim() !== "") written += 1;
    const held = s.image?.variants.length ?? 0;
    if (held > 0) drawn += 1;
    if (s.image?.picked !== undefined) picked += 1;
    variants += held;
    choices += s.choices.length;
    if (s.ending !== undefined) endings[s.ending.kind] += 1;
    for (const l of s.lines) {
      lines += 1;
      speakers.add(l.roleId);
      const recorded = l.takes.filter(isRecorded).length;
      takes += recorded;
      const t = playedTake(l);
      if (t === undefined || recorded === 0) {
        waitingLines += 1;
        waitingOn.add(l.roleId);
        continue;
      }
      voiced += 1;
      if (isStale(l, t)) stale += 1;
    }
  }
  const castRoles = new Set(g.roles.filter(isCast).map((r) => r.id));
  const uncast = [...speakers].filter((id) => id !== NARRATOR && !castRoles.has(id)).length;
  return {
    screens: g.screens.length,
    written,
    drawn,
    picked,
    variants,
    roles: g.roles.length,
    cast: castRoles.size,
    lines,
    voiced,
    takes,
    stale,
    waiting: { lines: waitingLines, voices: waitingOn.size },
    uncast,
    choices,
    flags: g.flags.length,
    endings,
  };
}

/** Every speaker with lines (roles in the game's order, then the narrator), with where and how much it speaks. */
export function gameSpeakers(g: Game): readonly GameSpeaker[] {
  const acts = g.screens.reduce((m, s) => Math.max(m, actOf(s.id)), 0);
  const rows = new Map<string, { lines: number; chars: number; screens: string[]; perAct: number[] }>();
  for (const s of g.screens) {
    for (const l of s.lines) {
      let r = rows.get(l.roleId);
      if (r === undefined) {
        r = { lines: 0, chars: 0, screens: [], perAct: new Array<number>(acts).fill(0) };
        rows.set(l.roleId, r);
      }
      r.lines += 1;
      r.chars += [...l.text].length;
      if (r.screens[r.screens.length - 1] !== s.id) r.screens.push(s.id);
      const a = actOf(s.id) - 1;
      r.perAct[a] = (r.perAct[a] ?? 0) + 1;
    }
  }
  const out: GameSpeaker[] = [];
  for (const role of g.roles) {
    const r = rows.get(role.id);
    if (r !== undefined) out.push({ id: role.id, name: role.name, cast: isCast(role), ...r });
  }
  const n = rows.get(NARRATOR);
  if (n !== undefined) out.push({ id: NARRATOR, name: "Narrator", cast: true, ...n });
  // A speaker naming no role (the validator's unknown-role) is still a speaker with lines.
  for (const [id, r] of rows) if (id !== NARRATOR && !g.roles.some((x) => x.id === id)) out.push({ id, name: id, cast: false, ...r });
  return out;
}
