import type { Roll, Walk } from "./gamePlay.ts";

// WHAT A PLAYER KEEPS (spark game-engine E1-1): a save, what they have seen, and how they like to play. Plain JSON behind
// a door (./gameSave.schema.ts) - a save file comes from outside, so it is read like any other input and never run.
//
// A save holds ids, not positions: `lineId` is found again in the game as it is now (./gameReconcile.ts), because the
// story may have been edited since. Absent `lineId` = every line of the screen was read and the choices were up.

/** `rev` is the game's `updatedAt` when it was saved. */
export type GameSave = {
  readonly v: 1;
  readonly slug: string;
  readonly rev: string;
  readonly slot: string;
  readonly at: string;
  readonly playMs: number;
  readonly screenId: string;
  /** `rolls`: the future's checked choices as they were rolled, by the walk index their step stood at (as `Play.rolls`), so
   *  a reload replays them rather than cutting the future there; absent when there are none. */
  readonly play: { readonly walk: Walk; readonly lineId?: string; readonly future: readonly string[]; readonly rolls?: Readonly<Record<number, Roll>> };
  /** (spark dating-sim) The live run whose `l-` screens the walk stands on (./gameWorld.ts); absent on a written game. */
  readonly run?: string;
};

/** What was ever seen, over every play-through. The sets only grow: back and loading never change them, and two
 *  profiles merge by union. `lines` holds seenKey (./gameText.ts), `choices` `<screen>/<choice>`, `endings` screen ids. */
export type Profile = {
  readonly v: 1;
  readonly slug: string;
  readonly lines: readonly string[];
  readonly screens: readonly string[];
  readonly choices: readonly string[];
  readonly endings: readonly string[];
};

/** Volumes 0-1; `textSpeed` in characters a second, 0 = at once; `autoSpeed` scales the reading time. */
export type Prefs = {
  readonly v: 1;
  readonly textSpeed: number;
  readonly autoSpeed: number;
  readonly auto: boolean;
  readonly skipUnseen: boolean;
  readonly volumes: { readonly main: number; readonly music: number; readonly sfx: number; readonly voice: number };
  /** Music steps back under a voiced line. */
  readonly duck: boolean;
  readonly motion: "system" | "full" | "reduced";
  readonly textSize: number;
  readonly contrast: "normal" | "high";
  readonly noTimeLimit: boolean;
  // Added with the game mechanics (still v1): absent = the default in PREFS_DEFAULTS, or the shell's for `box`.
  /** Auto waits for a playing voice take. */
  readonly waitVoice?: boolean;
  /** 0..10 per role id. */
  readonly roleVolumes?: Readonly<Record<string, number>>;
  /** Text box opacity 0..10. */
  readonly box?: number;
  readonly plainFont?: boolean;
  /** Counter and trust notices. */
  readonly notices?: boolean;
};

/** What an absent optional pref reads as. `box` has none here: absent = the shell's own opacity. */
export const PREFS_DEFAULTS = { waitVoice: true, roleVolume: 10, plainFont: false, notices: true } as const;

export const DEFAULT_PREFS: Prefs = {
  v: 1,
  textSpeed: 45,
  autoSpeed: 1,
  auto: false,
  skipUnseen: false,
  volumes: { main: 1, music: 0.7, sfx: 0.8, voice: 1 },
  duck: true,
  motion: "system",
  textSize: 1,
  contrast: "normal",
  noTimeLimit: false,
};

export const SAVE_SLOTS = { auto: 5, quick: 3, hand: 24 } as const;
/** `auto-1..5`, `quick-1..3`, `1..24`. */
export const SAVE_SLOT_RE = /^(?:auto-[1-5]|quick-[1-3]|[1-9]|1[0-9]|2[0-4])$/;

export const emptyProfile = (slug: string): Profile => ({ v: 1, slug, lines: [], screens: [], choices: [], endings: [] });

const union = (a: readonly string[], b: readonly string[]): readonly string[] => {
  const held = new Set(a);
  const more = b.filter((x) => !held.has(x));
  return more.length === 0 ? a : [...a, ...new Set(more)];
};

/** Two profiles of one game as one; `a` itself when `b` adds nothing. */
export function mergeProfiles(a: Profile, b: Omit<Profile, "v" | "slug">): Profile {
  const next: Profile = { ...a, lines: union(a.lines, b.lines), screens: union(a.screens, b.screens), choices: union(a.choices, b.choices), endings: union(a.endings, b.endings) };
  return next.lines === a.lines && next.screens === a.screens && next.choices === a.choices && next.endings === a.endings ? a : next;
}
