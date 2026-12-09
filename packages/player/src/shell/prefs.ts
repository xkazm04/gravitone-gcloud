import { isRecorded, NARRATOR } from "@gt/domain/game";
import type { GameMechanics } from "@gt/domain/gameMechanics";
import type { HudFontId, HudStyle } from "@gt/domain/gameLook";
import { PREFS_DEFAULTS, type Prefs } from "@gt/domain/gameSave";

import type { PlayerGame } from "../game.ts";
import { waitsForVoice } from "../state/waits.ts";

// THE PREFERENCES AS STEPS (spark game-engine WP-B2), pure: each one is a name and the few words or levels it can be, so a
// shell draws it as type, as a level or as marks, and a pad moves it one step at a time.
//
// THE SETTINGS GAPS (spark game-mechanics WP-4): a voice per speaking role, auto that need not wait for a take, the text
// box's opacity, a plain face, and the consequence notices. Each is an optional key of Prefs (still v1): a save made
// before them has none, and every row reads an absent key as PREFS_DEFAULTS says - so nothing is migrated, and a row
// put back at its default drops its key again rather than writing the default down.
//
// A ROW THAT WOULD MOVE NOTHING IN THIS GAME IS NOT DRAWN: a voice row only for a role with a recorded take, the wait for a
// voice only in a game that has one, the notices only with counters or trust on. Every shell lays the rows across a
// frame it does not scroll (Doors shares its width among them), so a dead row costs every other row its room.

export type PrefRow = {
  readonly id: string;
  readonly name: string;
  readonly steps: readonly string[];
  readonly at: number;
};
type Row = {
  readonly id: string;
  readonly name: string;
  readonly steps: readonly string[];
  readonly read: (p: Prefs) => number;
  readonly write: (p: Prefs, at: number) => Prefs;
};

/** Over numbers the nearest step is where it stands: a save from elsewhere may hold a value between two. */
function nearest<V>(of: readonly V[], v: V): number {
  const exact = of.indexOf(v);
  if (exact >= 0 || typeof v !== "number") return Math.max(0, exact);
  let best = 0;
  of.forEach((x, i) => {
    if (typeof x === "number" && Math.abs(x - v) < Math.abs(Number(of[best]) - v)) best = i;
  });
  return best;
}

function words<V>(id: string, name: string, of: readonly (readonly [string, V])[], read: (p: Prefs) => V, write: (p: Prefs, v: V) => Prefs): Row {
  const values = of.map(([, v]) => v);
  return {
    id,
    name,
    steps: of.map(([w]) => w),
    read: (p) => nearest(values, read(p)),
    write: (p, at) => {
      const v = of[at];
      return v === undefined ? p : write(p, v[1]);
    },
  };
}

/** The preferences with an optional key set, or dropped when it is set back to what its absence means. */
type Loose = { -readonly [K in keyof Prefs]: Prefs[K] };
function optional<K extends "waitVoice" | "plainFont" | "notices" | "box">(p: Prefs, key: K, v: Loose[K], absent: Loose[K]): Prefs {
  const out: Loose = { ...p };
  delete out[key];
  if (v !== absent && v !== undefined) out[key] = v;
  return out;
}

const LEVELS = Array.from({ length: 11 }, (_, i) => String(i));
const volume = (id: keyof Prefs["volumes"], name: string): Row => ({
  id,
  name,
  steps: LEVELS,
  read: (p) => Math.round(p.volumes[id] * 10),
  write: (p, at) => ({ ...p, volumes: { ...p.volumes, [id]: at / 10 } }),
});

/** The first step is the game's own box; then 0..10. */
const BOX_STEPS = ["Game", ...LEVELS];
const box: Row = {
  id: "box",
  name: "Text box",
  steps: BOX_STEPS,
  read: (p) => (p.box === undefined ? 0 : 1 + Math.min(10, Math.max(0, Math.round(p.box)))),
  write: (p, at) => optional(p, "box", at === 0 ? undefined : at - 1, undefined),
};

const ROWS_BEFORE_VOICES: readonly Row[] = [volume("main", "Sound"), volume("music", "Music"), volume("voice", "Voices")];
const ROWS_AFTER_VOICES: readonly Row[] = [
  volume("sfx", "Effects"),
  words(
    "duck",
    "Music under voices",
    [
      ["Full", false],
      ["Low", true],
    ],
    (p) => p.duck,
    (p, duck) => ({ ...p, duck }),
  ),
  words(
    "textSpeed",
    "Text speed",
    [
      ["Slow", 25],
      ["Steady", 45],
      ["Quick", 90],
      ["At once", 0],
    ],
    (p) => p.textSpeed,
    (p, textSpeed) => ({ ...p, textSpeed }),
  ),
  words(
    "textSize",
    "Text size",
    [
      ["Small", 0.85],
      ["Normal", 1],
      ["Large", 1.25],
      ["Huge", 1.5],
    ],
    (p) => p.textSize,
    (p, textSize) => ({ ...p, textSize }),
  ),
  words<Prefs["contrast"]>(
    "contrast",
    "Contrast",
    [
      ["Normal", "normal"],
      ["High", "high"],
    ],
    (p) => p.contrast,
    (p, contrast) => ({ ...p, contrast }),
  ),
  box,
  words(
    "plainFont",
    "Font",
    [
      ["Game", false],
      ["Plain", true],
    ],
    (p) => p.plainFont ?? PREFS_DEFAULTS.plainFont,
    (p, v) => optional(p, "plainFont", v, PREFS_DEFAULTS.plainFont),
  ),
  words(
    "auto",
    "Auto-play",
    [
      ["Off", 0],
      ["Slow", 0.7],
      ["Steady", 1],
      ["Quick", 1.5],
    ],
    (p) => (p.auto ? p.autoSpeed : 0),
    (p, v) => (v === 0 ? { ...p, auto: false } : { ...p, auto: true, autoSpeed: v }),
  ),
  words(
    "skipUnseen",
    "Skip",
    [
      ["Read text", false],
      ["All text", true],
    ],
    (p) => p.skipUnseen,
    (p, skipUnseen) => ({ ...p, skipUnseen }),
  ),
  words(
    "noTimeLimit",
    "Timed choices",
    [
      ["Off", true],
      ["On", false],
    ],
    (p) => p.noTimeLimit,
    (p, noTimeLimit) => ({ ...p, noTimeLimit }),
  ),
  words<Prefs["motion"]>(
    "motion",
    "Motion",
    [
      ["Still", "reduced"],
      ["System", "system"],
      ["Full", "full"],
    ],
    (p) => p.motion,
    (p, motion) => ({ ...p, motion }),
  ),
];
const waitRow = words(
  "waitVoice",
  "Auto waits for voice",
  [
    ["No", false],
    ["Yes", true],
  ],
  waitsForVoice,
  (p, v) => optional(p, "waitVoice", v, PREFS_DEFAULTS.waitVoice),
);
const noticeRow = words(
  "notices",
  "Notices",
  [
    ["Hidden", false],
    ["Shown", true],
  ],
  noticesShown,
  (p, v) => optional(p, "notices", v, PREFS_DEFAULTS.notices),
);

/* ── a voice per role ─────────────────────────────────────────────────────── */

/** A role's voice row: `role:<role id>`, the narrator's included. */
export const ROLE_ROW = "role:";
export const NARRATOR_NAME = "Narrator";
export type Voice = { readonly id: string; readonly name: string };

const spoken = new WeakMap<object, readonly Voice[]>();
/** What the rows read of a game: who speaks, and which mechanics are on. */
export type PrefsGame = Pick<PlayerGame, "roles" | "screens"> & {
  readonly mechanics?: GameMechanics;
};

/** The roles heard: those with a recorded take, in the game's order, the narrator first when it has one. */
export function voicesOf(g: Pick<PlayerGame, "roles" | "screens">): readonly Voice[] {
  const held = spoken.get(g);
  if (held !== undefined) return held;
  const speaks = new Set(g.screens.flatMap((s) => s.lines.filter((l) => l.takes.some(isRecorded)).map((l) => l.roleId)));
  const out: readonly Voice[] = [
    ...(speaks.has(NARRATOR) ? [{ id: NARRATOR, name: NARRATOR_NAME }] : []),
    ...g.roles.filter((r) => speaks.has(r.id)).map((r) => ({ id: r.id, name: r.name })),
  ];
  spoken.set(g, out);
  return out;
}

/** A role's voice, 0..1, on top of the voice volume; a role no row has moved speaks at full. */
export const roleLevel = (p: Pick<Prefs, "roleVolumes">, roleId: string | undefined): number =>
  roleId === undefined ? 1 : (p.roleVolumes?.[roleId] ?? PREFS_DEFAULTS.roleVolume) / 10;

/** The door (gameSave.schema.ts `roleVolumes`) holds at most this many: past it the whole Prefs would be refused. */
export const ROLE_VOLUMES_MAX = 24;

/** Prefs are the person's, over every game, so role ids from many games share one record: the one moved last goes in,
 *  the one moved longest ago goes out, and the record never passes what the door admits. */
function withRole(p: Prefs, roleId: string, level: number): Prefs {
  const { [roleId]: _was, ...others } = p.roleVolumes ?? {};
  const kept = level === PREFS_DEFAULTS.roleVolume ? Object.entries(others) : [...Object.entries(others), [roleId, level] as const];
  const roleVolumes = Object.fromEntries(kept.slice(Math.max(0, kept.length - ROLE_VOLUMES_MAX)));
  const { roleVolumes: _all, ...rest } = p;
  return Object.keys(roleVolumes).length === 0 ? rest : { ...rest, roleVolumes };
}

const roleRow = (v: Voice): Row => ({
  id: `${ROLE_ROW}${v.id}`,
  name: v.name,
  steps: LEVELS,
  read: (p) => Math.round(roleLevel(p, v.id) * 10),
  write: (p, at) => withRole(p, v.id, at),
});

/** Every row with no game, so a preference can be moved by id; with one, only the rows that move something in it. */
function rowsOf(game: PrefsGame | undefined): readonly Row[] {
  const voices = game === undefined ? [] : voicesOf(game);
  const m = game?.mechanics;
  const keep = (r: Row): boolean =>
    game === undefined || ((r !== waitRow || voices.length > 0) && (r !== noticeRow || m?.counters !== undefined || m?.trust !== undefined));
  return [...ROWS_BEFORE_VOICES, ...voices.map(roleRow), ...ROWS_AFTER_VOICES.flatMap((r) => (r.id === "auto" ? [r, waitRow] : [r])), noticeRow].filter(keep);
}

/** The rows this game's player can move: a voice row per role heard, under "Voices". */
export const prefRows = (p: Prefs, game?: PrefsGame): readonly PrefRow[] =>
  rowsOf(game).map((r) => ({
    id: r.id,
    name: r.name,
    steps: r.steps,
    at: r.read(p),
  }));

/** The preferences with one moved to a step it has; the same object when it has no such step. A role row needs no game:
 *  the role id is in its row id. */
export function withPref(p: Prefs, id: string, at: number): Prefs {
  const roleId = id.startsWith(ROLE_ROW) ? id.slice(ROLE_ROW.length) : undefined;
  const r = roleId === undefined || roleId === "" ? rowsOf(undefined).find((x) => x.id === id) : roleRow({ id: roleId, name: roleId });
  return r === undefined || at < 0 || at >= r.steps.length ? p : r.write(p, at);
}

/* ── what the rest of the player reads ────────────────────────────────────── */

/** Counter and trust notices are drawn. */
export function noticesShown(p: Pick<Prefs, "notices">): boolean {
  return p.notices ?? PREFS_DEFAULTS.notices;
}

/** A plain readable face for every shell's custom properties: the system's own, which every target has. */
export const PLAIN_FACE = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
/** The plain face among the bundled HUD faces, for a HUD that names its faces by id. */
export const PLAIN_HUD_FONT: HudFontId = "space-grotesk";

const hex2 = (a: number): string =>
  Math.round(Math.min(1, Math.max(0, a)) * 255)
    .toString(16)
    .padStart(2, "0");

/** The shell's custom properties with the player's face and box: `--display`/`--body` swapped for the plain face, and
 *  `--box` (0..1) set only when the player chose an opacity, so a sheet's own stands otherwise. */
export function dressSkin(skin: Readonly<Record<string, string>>, p: Pick<Prefs, "plainFont" | "box">): Readonly<Record<string, string>> {
  const plain = p.plainFont ?? PREFS_DEFAULTS.plainFont;
  if (!plain && p.box === undefined) return skin;
  return {
    ...skin,
    ...(plain ? { "--display": PLAIN_FACE, "--body": PLAIN_FACE } : {}),
    ...(p.box === undefined ? {} : { "--box": String(p.box / 10) }),
  };
}

/** The HUD with the player's face and box: the panel's alpha at the chosen opacity (a panel with no shape gets a box to
 *  carry it), both faces the plain one. High contrast has already made the panel opaque; a lower box does not undo it. */
export function dressHud<H extends HudStyle>(h: H | undefined, p: Pick<Prefs, "plainFont" | "box" | "contrast">): H | undefined {
  if (h === undefined) return undefined;
  const plain = p.plainFont ?? PREFS_DEFAULTS.plainFont;
  const boxed = p.box !== undefined && p.contrast !== "high";
  if (!plain && !boxed) return h;
  const panel = boxed
    ? {
        colors: {
          ...h.colors,
          panel: `${h.colors.panel.slice(0, 7)}${hex2((p.box ?? 0) / 10)}`,
        },
        panel: {
          ...h.panel,
          shape: h.panel.shape === "none" && (p.box ?? 0) > 0 ? "box" : h.panel.shape,
        },
      }
    : {};
  return {
    ...h,
    ...panel,
    ...(plain ? { fonts: { display: PLAIN_HUD_FONT, text: PLAIN_HUD_FONT } } : {}),
  };
}
