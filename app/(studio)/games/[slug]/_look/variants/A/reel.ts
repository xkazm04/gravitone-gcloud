// THE GRADING REEL, pure (variant A, CINEMA): the six screens of the game a HUD is graded across, so the owner judges
// it over the story rather than one frame - the opening, the screen in hand in the room (it follows the arrows), the
// heaviest dialogue, the most choices (a gated one drawn locked, the way a player meets it before the gate opens), the
// longest single line (the worst wrap a subtitle must hold), and an ending's card. Each slate names a different
// screen; a drawn screen is preferred over an undrawn one wherever the game has a choice.
import type { Ending } from "@gt/domain/game";

import type { CardChoice } from "../../../_player/variants/A/cards.ts";
import type { PlayLine, PlayScreen } from "../../../_player/playView.ts";
import type { PlayerRole } from "../../../_player/types.ts";

export type Slate = "opening" | "in hand" | "dialogue" | "choices" | "longest line" | "ending";
export const SLATES: readonly Slate[] = ["opening", "in hand", "dialogue", "choices", "longest line", "ending"];

export type ReelFrame = {
  readonly slate: Slate;
  readonly screen: PlayScreen;
  readonly line?: PlayLine;
  readonly speaker?: string;
  readonly choices?: readonly CardChoice[];
  readonly ending?: Ending;
};

/** a > b, comparing [drawn, score, earlier beat] in order. */
const ahead = (a: readonly [number, number, number], b: readonly [number, number, number]): boolean => (a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2]);

/** The best screen by `score` (higher first), drawn ones ahead, earliest beat on a tie; never one already taken. */
function best(all: readonly PlayScreen[], taken: ReadonlySet<string>, score: (s: PlayScreen) => number): PlayScreen | undefined {
  let top: { readonly s: PlayScreen; readonly k: readonly [number, number, number] } | undefined;
  for (const s of all) {
    if (taken.has(s.id)) continue;
    const k = [s.picture !== undefined ? 1 : 0, score(s), -s.beat] as const;
    if (top === undefined || ahead(k, top.k)) top = { s, k };
  }
  return top?.s;
}

/** A screen's choices as a player first meets them: a gated one locked, the rest numbered in order. */
export function choicesAsMet(s: PlayScreen): readonly CardChoice[] {
  let n = 0;
  return s.choices.map((c): CardChoice => (c.when === undefined ? { id: c.id, label: c.label, locked: false, key: ++n } : { id: c.id, label: c.label, locked: true }));
}

const longestLine = (s: PlayScreen): number => Math.max(0, ...s.lines.map((l) => l.text.length));
const speaking = (s: PlayScreen): PlayLine | undefined => s.lines.find((l) => !l.narrator) ?? s.lines[0];

function frameOf(slate: Slate, s: PlayScreen, roles: ReadonlyMap<string, PlayerRole>): ReelFrame {
  if (s.ending !== undefined && (slate === "ending" || s.lines.length === 0)) return { slate, screen: s, ending: s.ending };
  if (slate === "choices" || s.lines.length === 0) return { slate, screen: s, choices: choicesAsMet(s) };
  const line = slate === "longest line" ? [...s.lines].sort((a, b) => b.text.length - a.text.length)[0] : speaking(s);
  if (line === undefined) return { slate, screen: s };
  return {
    slate,
    screen: s,
    line,
    ...(line.narrator ? {} : { speaker: roles.get(line.roleId)?.name ?? line.speaker }),
  };
}

export function gradingReel(screens: ReadonlyMap<string, PlayScreen>, sel: string, roles: ReadonlyMap<string, PlayerRole>): readonly ReelFrame[] {
  const all = [...screens.values()];
  const hand = screens.get(sel);
  const taken = new Set<string>(hand === undefined ? [] : [hand.id]);
  const pick: Readonly<Record<Slate, () => PlayScreen | undefined>> = {
    opening: () => {
      const s = all.find((x) => x.beat === 0) ?? all[0];
      return s?.id === sel ? undefined : s;
    },
    "in hand": () => hand,
    dialogue: () => best(all, taken, (s) => s.lines.filter((l) => !l.narrator).length * 10 + s.lines.length),
    choices: () => best(all, taken, (s) => s.choices.length * 10 + (s.choices.some((c) => c.when !== undefined) ? 5 : 0)),
    "longest line": () => best(all, taken, longestLine),
    ending: () => best(all, taken, (s) => (s.ending === undefined ? -1 : s.ending.kind === "good" ? 2 : 1)),
  };
  const out: ReelFrame[] = [];
  for (const slate of SLATES) {
    const s = pick[slate]();
    if (s === undefined || (slate === "ending" && s.ending === undefined)) continue;
    taken.add(s.id);
    out.push(frameOf(slate, s, roles));
  }
  return out;
}
