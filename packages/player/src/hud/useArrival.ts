import { hereOf } from "@gt/domain/gamePlay";
import { useState } from "react";

import type { PlayerState } from "../state/state.ts";
import { diceOf, type DiceCue } from "./checks.ts";
import { noticesOf } from "./counters.ts";

// WHAT AN ARRIVAL BRINGS THE HUD (spark game-mechanics WP-2): the notices of what the move changed, the dice of a checked
// choice, and a live moment's turn to speak. Each belongs to arriving by play, once: back, forward, skip and a load show the
// screen as it is, with nothing to announce and no dice to throw again.

export type Arrival = {
  readonly arrived: number;
  readonly notices: readonly string[];
  readonly dice?: DiceCue;
  /** A live moment may still be played here; false once it handed over to the choices. */
  readonly live: boolean;
};

/** What arrived with the screen the play stands on, held until the next arrival. */
export function arrivalOf(s: Pick<PlayerState, "arrived" | "how" | "replay" | "play" | "game" | "prefs">): Arrival {
  const step = s.play === undefined ? undefined : hereOf(s.play.walk);
  if (s.how !== "play" || s.replay || step === undefined) return { arrived: s.arrived, notices: [], live: false };
  const dice = diceOf(s.game, step, s.arrived);
  return { arrived: s.arrived, notices: noticesOf(s.game, s.play?.walk.at(-2)?.flags, step.flags, s.prefs), ...(dice === undefined ? {} : { dice }), live: true };
}

export function useArrival(s: PlayerState): { readonly at: Arrival; readonly liveDone: () => void } {
  const [at, setAt] = useState<Arrival>(() => ({ arrived: s.arrived, notices: [], live: false }));
  // Read while drawing, the moment the count moves: an effect would draw the new screen once without them.
  if (at.arrived !== s.arrived) setAt(arrivalOf(s));
  return { at, liveDone: () => setAt((a) => (a.arrived === s.arrived ? { ...a, live: false } : a)) };
}
