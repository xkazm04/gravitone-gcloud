"use client";

// The deck (./deck.ts) as React holds it: what sounds and what failed are state; how far a clip is in goes to the caller
// by the tick, for the cell to draw without a render. Leaving the board lets go of every element.
import { useCallback, useEffect, useRef, useState } from "react";

import type { EarState } from "../audio/useEar.ts";
import type { Stop } from "./board.ts";
import { openDeck, type Deck, type Sound } from "./deck.ts";

export type DeckHook = {
  /** The clip sounding or about to. */
  readonly key: string | null;
  readonly state: EarState;
  readonly failed: string | null;
  readonly seconds: Readonly<Record<string, number>>;
  readonly play: (s: Stop) => void;
  readonly stop: () => void;
};

export type DeckCalls = { readonly ended: (s: Stop) => void; readonly clock: (key: string, share: number) => void };

const browserSound = (): Sound => new Audio();

export function useDeck(primed: readonly Stop[], calls: DeckCalls, make: () => Sound = browserSound): DeckHook {
  const deck = useRef<Deck | null>(null);
  const latest = useRef(calls);
  const [at, setAt] = useState<{ readonly key: string | null; readonly state: EarState }>({ key: null, state: "idle" });
  const [failed, setFailed] = useState<string | null>(null);
  const [seconds, setSeconds] = useState<Readonly<Record<string, number>>>({});
  useEffect(() => {
    latest.current = calls;
  });
  useEffect(() => {
    const d = openDeck(make, {
      state: (key, state) => setAt({ key, state }),
      ended: (s) => latest.current.ended(s),
      failed: setFailed,
      clock: (key, share) => latest.current.clock(key, share),
      length: (key, n) => setSeconds((was) => (was[key] === n ? was : { ...was, [key]: n })),
    });
    deck.current = d;
    return () => {
      deck.current = null;
      d.release();
    };
  }, [make]);
  // After the deck's own effect, so the first round is primed as the board opens.
  const wanted = primed.map((s) => `${s.key} ${s.href}`).join("\n");
  const stops = useRef(primed);
  useEffect(() => {
    stops.current = primed;
  });
  useEffect(() => {
    if (wanted !== "") deck.current?.prime(stops.current);
  }, [wanted, make]);
  const play = useCallback((s: Stop): void => deck.current?.play(s), []);
  const stop = useCallback((): void => deck.current?.stop(), []);
  return { ...at, failed, seconds, play, stop };
}
