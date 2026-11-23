// THE GAMES BASIN'S WORDS (spark games S2 WP7) - pure: what a game's lane prints beside its name, under it on its row
// and in its tip, so the three never say a game two ways. The figures are ../../../games/_list/facts.ts's.

import type { CanvasGame } from "../_port/contract.ts";

const of = (n: number, m: number, what: string): string => `${what} ${n}/${m}`;

/** `art`, or `on studio-pc · art` for a game another device owns. */
export const gameStageLine = (g: CanvasGame): string => `${g.owner === undefined ? "" : `on ${g.owner} · `}${g.stage}`;

/** `The Tide Clock · art` and `8 screens · pictured 2/8 · cast 1/2 · voiced 1/9 · 0 findings`. */
export function gameLines(g: CanvasGame): string[] {
  return [
    `${g.title} · ${gameStageLine(g)}`,
    `${g.screens} screens · ${of(g.pictured, g.screens, "pictured")} · ${of(g.cast, g.roles, "cast")} · ${of(g.voiced, g.lines, "voiced")} · ${g.findings} finding${g.findings === 1 ? "" : "s"}`,
  ];
}

/** The line under a game's row: its figures without its name. */
export const gameRiverLine = (g: CanvasGame): string => gameLines(g)[1] ?? "";
