import type { Game, Line, Screen } from "./game.ts";
import { lineHash } from "./gameText.ts";

// THE JOINS (tiger S4, games-making P05): screens that answer differently worded ways in with the same words. A screen entered
// by two or more choices with different labels, whose lines do not vary by condition, says one thing to players who said
// different things: "Lie: you never saw him fall" and "Lie: he said nothing to you" both met a reply about never having seen
// him (The Lantern Quarter before its story fix, s-23). Structure cannot tell a reply that fits from one that does not; the
// agent reads it. This module bounds what it reads - per join, the target's first lines and, per way in, the screen it
// comes from, the choice's label and that screen's last line - and holds its notes to the words they were written about.
//
// A WAY IN is a choice that leads to the screen (`<from>/<choice>`), or a checked choice's fail (`<from>/<choice>:fail`, its
// label marked so). Routes carry no words of the player's and are not ways in here.
//
// A NOTE is the agent's verdict on one way into one join: it fits, or it misses with the line it quotes and a reason. It is
// kept with two hashes, of the target's words and of the way's, and a note whose words moved is dropped: a split or a
// rewrite clears it, and nothing else does.

/** Lines of the target a join carries: the reply a way in meets first. */
export const JOIN_FIRST_LINES = 3;
export const NOTE_REASON_MAX = 140;
export const NOTE_QUOTE_MAX = 300;
export const NOTE_VERDICTS = ["fits", "misses"] as const;
export type NoteVerdict = (typeof NOTE_VERDICTS)[number];
/** A way's id as the agent names it. */
export const WAY_RE = /^s-[0-9]{1,5}\/[a-z0-9][a-z0-9_-]{0,63}(:fail)?$/;

export type JoinLine = { readonly roleId: string; readonly text: string };
export type JoinWay = {
  /** `<from>/<choice>`, or `<from>/<choice>:fail`. */
  readonly way: string;
  readonly from: string;
  readonly title: string;
  readonly label: string;
  /** The screen it comes from's last line, absent when it has none. */
  readonly last?: JoinLine;
  readonly hash: string;
};
export type Join = { readonly screenId: string; readonly title: string; readonly first: readonly JoinLine[]; readonly ways: readonly JoinWay[]; readonly hash: string };

export type JoinNote = {
  readonly screenId: string;
  readonly way: string;
  readonly verdict: NoteVerdict;
  /** The line it reads, verbatim from the target or the way. */
  readonly quote: string;
  readonly reason: string;
  readonly targetHash: string;
  readonly wayHash: string;
  readonly by: string;
  readonly at: string;
};

type JoinGame = Pick<Game, "screens">;

const said = (l: Line): JoinLine => ({ roleId: l.roleId, text: l.text });
const hashOf = (parts: readonly string[]): string => lineHash({ text: JSON.stringify(parts) });
const targetHash = (s: Screen): string => hashOf([s.title, ...s.lines.flatMap((l) => [l.roleId, l.text.trim(), (l.direction ?? "").trim()])]);
const num = (id: string): number => Number(id.slice(2));

/** Every join of a game, in screen order. */
export function joinsOf(g: JoinGame): readonly Join[] {
  const into = new Map<string, { readonly way: string; readonly from: Screen; readonly label: string }[]>();
  const add = (to: string, way: string, from: Screen, label: string): void => {
    const xs = into.get(to) ?? [];
    xs.push({ way, from, label });
    into.set(to, xs);
  };
  for (const s of g.screens)
    for (const c of s.choices) {
      add(c.to, `${s.id}/${c.id}`, s, c.label);
      if (c.check !== undefined) add(c.check.fail.to, `${s.id}/${c.id}:fail`, s, `${c.label} (fail)`);
    }
  const out: Join[] = [];
  for (const t of g.screens) {
    const ins = into.get(t.id) ?? [];
    if (new Set(ins.map((w) => w.label.trim())).size < 2) continue;
    if (t.lines.some((l) => l.when !== undefined)) continue;
    const ways = ins.map((w): JoinWay => {
      const last = w.from.lines[w.from.lines.length - 1];
      return { way: w.way, from: w.from.id, title: w.from.title, label: w.label, ...(last === undefined ? {} : { last: said(last) }), hash: hashOf([w.way, w.from.title, w.label, last?.text.trim() ?? ""]) };
    });
    out.push({ screenId: t.id, title: t.title, first: t.lines.slice(0, JOIN_FIRST_LINES).map(said), ways, hash: targetHash(t) });
  }
  return out.sort((a, b) => num(a.screenId) - num(b.screenId));
}

export const noteKey = (n: Pick<JoinNote, "screenId" | "way">): string => `${n.screenId} ${n.way}`;

/** The join and way a note names, if the game still has them. */
export function wayOf(joins: readonly Join[], screenId: string, way: string): { readonly join: Join; readonly way: JoinWay } | undefined {
  const join = joins.find((j) => j.screenId === screenId);
  const w = join?.ways.find((x) => x.way === way);
  return join === undefined || w === undefined ? undefined : { join, way: w };
}

const squash = (s: string): string => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Whether a quote is the game's own words: a part of the target's lines or of the way's label or last line. */
export function quoteHeld(g: JoinGame, screenId: string, w: JoinWay, quote: string): boolean {
  const q = squash(quote);
  if (q.length === 0) return false;
  const target = g.screens.find((s) => s.id === screenId);
  const texts = [...(target?.lines.map((l) => l.text) ?? []), w.label, w.last?.text ?? ""];
  return texts.some((t) => squash(t).includes(q));
}

/** The notes whose words still stand, and how many were dropped because the target's or the way's moved. */
export function liveNotes(g: JoinGame, notes: readonly JoinNote[]): { readonly live: readonly JoinNote[]; readonly dropped: number } {
  const joins = joinsOf(g);
  const live = notes.filter((n) => {
    const at = wayOf(joins, n.screenId, n.way);
    return at !== undefined && at.join.hash === n.targetHash && at.way.hash === n.wayHash;
  });
  return { live, dropped: notes.length - live.length };
}
