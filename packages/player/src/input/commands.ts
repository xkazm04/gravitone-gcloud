import type { Dir } from "./nav.ts";

// WHAT A PERSON CAN ASK OF THE PLAYER (spark game-engine WP-B2), one list for the keyboard and the pad, so whatever one can do
// the other can. ../components/GamePlayer.tsx answers them by what is on the glass.

export type Command = Dir | "take" | "back" | "pause" | "forward" | "auto" | "skip" | "hide" | "quick" | { readonly choice: number };

const KEYS: Readonly<Record<string, Command>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  Enter: "take",
  " ": "take",
  Escape: "pause",
  Backspace: "back",
  PageUp: "back",
  PageDown: "forward",
  a: "auto",
  f: "skip",
  h: "hide",
  q: "quick",
};

export type KeyPress = { readonly key: string; readonly ctrlKey: boolean; readonly metaKey: boolean; readonly altKey: boolean };

/** A key as a command; undefined leaves it to whoever is around the player. */
export function commandOf(e: KeyPress): Command | undefined {
  if (e.ctrlKey || e.metaKey || e.altKey) return undefined;
  if (/^[1-9]$/.test(e.key)) return { choice: Number(e.key) };
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  return Object.hasOwn(KEYS, key) ? KEYS[key] : undefined;
}

/** A command a held key may repeat. */
export const repeats = (c: Command): boolean => c === "left" || c === "right" || c === "up" || c === "down" || c === "back" || c === "forward";
