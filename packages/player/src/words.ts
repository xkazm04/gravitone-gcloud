import type { EndingKind } from "@gt/domain/game";
import type { ShellPage } from "@gt/domain/gameShell";
import type { SaveChange } from "@gt/domain/gameReconcile";

import type { SlotKind } from "./state/slots.ts";

// THE ENGINE'S WORDS (spark game-engine WP-B2), in one place so they can be translated once. A stylesheet cannot write any.

export const PAGE_NAMES: Readonly<Record<ShellPage, string>> = { title: "Title", menu: "Paused", load: "Load", save: "Save", history: "History", prefs: "Preferences", endings: "Endings", gallery: "Gallery" };

/** What a press on the item in hand does; a menu's own word says it. */
export const TAKES: Readonly<Partial<Record<ShellPage, string>>> = { load: "Load", save: "Save", history: "Return here", endings: "Play", gallery: "Play" };

export const MENU = {
  continue: "Continue",
  new: "New game",
  load: "Load",
  endings: "Endings",
  gallery: "Gallery",
  prefs: "Preferences",
  resume: "Resume",
  save: "Save",
  history: "History",
  title: "Title page",
} as const;
export type MenuId = keyof typeof MENU;

const SLOTS: Readonly<Record<Exclude<SlotKind, "hand">, string>> = { auto: "Auto", quick: "Quick" };
export const slotWord = (slot: string, kind: SlotKind): string => (kind === "hand" ? slot : SLOTS[kind]);

export const KIND_NAMES: Readonly<Record<EndingKind, string>> = { good: "Good", bad: "Bad", neutral: "Neutral" };

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"] as const;
export const actWord = (n: number): string => `Act ${ROMAN[n] ?? n}`;

const two = (n: number): string => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
/** A save's moment on the player's own clock. */
export function whenWord(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.getDate()} ${MONTHS[d.getMonth()] ?? ""} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
/** Minutes and seconds, with hours once there is one. */
export function playedWord(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  return h === 0 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

const quoted = (title: string): string => `“${title}”`;

/**
 * What became of a save whose story was edited since, for the one who plays: scenes by their titles, never an id or a flag's
 * name. Every kind of change is said; the flags are one sentence however many moved.
 */
export function changeWords(changes: readonly SaveChange[], titleOf: (screenId: string) => string | undefined): readonly string[] {
  const at = (id: string): string => quoted(titleOf(id) ?? id);
  const out: string[] = [];
  for (const c of changes) {
    if (c.kind === "restarted") out.push("The scene this story began on is gone. It begins again from the start.");
    else if (c.kind === "walk-cut") out.push(`${c.steps === 1 ? "The scene you stood on is" : `The last ${c.steps} scenes you played are`} no longer part of the story. You stand at ${at(c.at)}, the last one that is.`);
    else if (c.kind === "line-lost") out.push(`The line you had reached in ${at(c.screen)} was rewritten. The scene starts from its first line.`);
    else if (c.kind === "future-cut") out.push(`The way you had already walked on from ${at(c.screen)} is closed.`);
  }
  if (changes.some((c) => "flag" in c)) out.push("Some of what you did earlier counts differently now.");
  return out;
}

export type Question = { readonly text: string; readonly yes: string; readonly no: string };

export const ASKS = {
  overwrite: (slot: string, title: string, when: string): Question => ({ text: `Slot ${slot} holds ${quoted(title)}, ${when}. Saving here replaces it.`, yes: "Replace", no: "Keep it" }),
  unreadable: (slot: string): Question => ({ text: `Slot ${slot} holds a save from a newer version of the game. Saving here replaces it.`, yes: "Replace", no: "Keep it" }),
  leave: (title: string, yes: string): Question => ({ text: `${quoted(title)} is in no save of your own, and autosaves are written over as the story goes on.`, yes, no: "Stay" }),
  bring: (n: number): Question => ({ text: n === 1 ? "The file replaces 1 save you have." : `The file replaces ${n} saves you have.`, yes: "Replace", no: "Keep mine" }),
} as const;

export const SAY = {
  saved: "Saved",
  goOn: "Go on",
  back: "Back",
  next: "Next line",
  pause: "Pause",
  stepBack: "Step back",
  auto: "Auto-play",
  skip: "Skip",
  quick: "Quick save",
  hide: "Hide the words",
  dismiss: "Dismiss",
  again: "Start again",
  titlePage: "Title page",
  empty: "empty",
  newer: "From a newer version",
  notMet: "not met yet",
  toFile: "To a file",
  fromFile: "From a file",
  timed: "Time left",
} as const;

/* ── the game's mechanics (spark game-mechanics WP-2): counters, trust, checks ── */

/** The pause and title entries a mechanic adds; never a MENU id, so the player's own menu never opens them as a page. */
export const HUD_MENU = { trust: "Trust", routes: "Routes" } as const;
export type HudMenuId = keyof typeof HUD_MENU;

export const HUD_SAY = {
  counters: "Standing",
  success: "Success",
  failure: "Failure",
  yes: "yes",
  no: "no",
} as const;

/** What a shown number did, when its flag has no words of its own for it. */
export const movedWord = (label: string, up: boolean): string => `${label} ${up ? "rises" : "falls"}`;
/** A meter for a screen reader: "Hale's suspicion: 2 of 5". */
export const meterWord = (label: string, value: string, of?: number): string => `${label}: ${of === undefined ? value : `${value} of ${of}`}`;
/** A roll for a screen reader. */
export const rolledWord = (value: number, ok: boolean): string => `${value}: ${ok ? HUD_SAY.success : HUD_SAY.failure}`;
