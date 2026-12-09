// WHICH STORE A PLAY WRITES (tiger games-making S1): the whole game keeps its saves where the player keeps them, in the browser;
// a test from a screen keeps them in a test store laid over it, so a test's saves never reach the real slots. An as-if game
// (an audition, a revision's flip - ../_room/AsIfPlay.tsx) is a game nobody wrote, so it is ALWAYS a test, from wherever it
// opens and whatever the rail asks: it never plays as the whole game and never writes the real save store. The test store
// passes the preferences through (volume, text speed are the player's, not the game's).
import type { Game } from "@gt/domain/game";
import { testStore, type SaveStore } from "@gt/player/state/store";

import { originOf, type Origin, type WalkTo } from "./origin.ts";

/** The store a play writes: the real one only for the whole game of a real game. */
export const storeFor = (origin: Origin | undefined, asIf: boolean, real: () => SaveStore): SaveStore => (origin === undefined && !asIf ? real() : testStore(real()));

export type Opening = { readonly whole: boolean; readonly origin: Origin | undefined };

/** How a play opens: the whole game from the start with no walk, a test from anywhere else - and an as-if game always a test. */
export const openingOf = (g: Game, from: string, walk: WalkTo | undefined, asIf: boolean): Opening =>
  !asIf && from === g.start && walk === undefined ? { whole: true, origin: undefined } : { whole: false, origin: originOf(g, from, walk) };

/** The rail's "whole game" asked for: refused on an as-if game. */
export const switchedTo = (g: Game, from: string, walk: WalkTo | undefined, whole: boolean, asIf: boolean): Opening =>
  whole && !asIf ? { whole: true, origin: undefined } : { whole: false, origin: originOf(g, from, walk) };
