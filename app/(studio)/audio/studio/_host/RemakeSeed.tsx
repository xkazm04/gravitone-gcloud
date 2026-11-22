"use client";

// THE REMAKE'S ARRIVAL (spark audio-compose-unify WP3b): `/audio?s=compose&remake=<store>:<id>` names a new
// conversation and files ONE user turn in it (./remakeText.ts), then moves to that conversation's address - which
// does not carry `remake` (../url.ts studioHref), so a refresh of the page it lands on sends nothing again. The
// send happens once per arrival: a ref holds it across React's double effect in development, and a second render
// with the same seed is the same arrival.
//
// Kept out of ./rooms.tsx (which drives a conversation already open, and sits at the 400-line cap): an arrival is
// not a room. A refusal - the record could not be read, the conversation not named, the turn not filed - stays as
// the banner's line, in its own words.
import { useEffect, useRef, useState } from "react";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { RemakeSeed as Seed } from "./remakeText.ts";
import type { StudioActs } from "./rooms.tsx";
import { newTurnId, userTurn } from "./turns.ts";

export type RemakeArrival = { readonly seed: Seed } | { readonly refused: string };

type Props = {
  readonly arrival: RemakeArrival;
  readonly acts: Pick<StudioActs, "say" | "newSession">;
  readonly onSession: (id: string) => void;
};

export function RemakeSeed({ arrival, acts, onSession }: Props) {
  const sent = useRef(false);
  const [refused, setRefused] = useState<string | null>("refused" in arrival ? arrival.refused : null);
  useEffect(() => {
    if (!("seed" in arrival) || sent.current) return;
    sent.current = true;
    const { seed } = arrival;
    void (async () => {
      const made = await acts.newSession();
      if (!made.ok) return setRefused(`The remake was not started: ${made.error.error}`);
      const now = Date.now();
      const turn = userTurn({ text: seed.text, ...(seed.takeId !== undefined ? { takeId: seed.takeId } : {}) }, newTurnId(now), 0, new Date(now).toISOString());
      const r = await acts.say({ session: made.value.session, turn });
      if (!r.ok) return setRefused(`The remake was not sent: ${r.error.error}`);
      onSession(made.value.session);
    })().catch((e: unknown) => setRefused(`The remake was not sent: ${e instanceof Error ? e.message : String(e)}`));
  }, [arrival, acts, onSession]);
  return refused === null ? null : <ErrorLine message={refused} live />;
}
