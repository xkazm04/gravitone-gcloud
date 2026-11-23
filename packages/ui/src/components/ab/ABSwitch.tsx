"use client";

// A | B (spark audio-compose-unify S2; prototype WP6p look C): the two versions as one switch - each side's letter, its
// word and its facts (the caller's: a loudness, "rendering", "failed"), the lit one heard, a `kept` chip on the one the
// person kept. Without an after side B is disabled. It draws a useAB handle (./useAB.ts) and proposes `choose` only.
import { Chip } from "../chip/Chip.tsx";
import type { AB, Side } from "./useAB.ts";
import s from "./ABSwitch.module.css";

export type ABSideWords = { readonly word: string; readonly facts: string };

export function ABSwitch({ ab, before, after, kept }: { readonly ab: AB; readonly before: ABSideWords; readonly after: ABSideWords; readonly kept?: Side | undefined }) {
  const sides = [
    { side: "before" as const, letter: "A", ...before },
    { side: "after" as const, letter: "B", ...after },
  ];
  return (
    <div className={s.switch} role="group" aria-label="hear before or after" data-component="ABSwitch">
      {sides.map((x) => (
        <button
          key={x.side}
          type="button"
          className={s.side}
          data-side={x.side}
          aria-pressed={ab.paired && ab.side === x.side}
          aria-disabled={!ab.paired && x.side === "after" ? true : undefined}
          onClick={() => ab.choose(x.side)}
        >
          <b className={s.letter}>{x.letter}</b>
          <span className={s.words}>
            <span className={s.word}>
              {x.word}
              {kept === x.side && <Chip label="kept" tone="emerald" dot />}
            </span>
            <span className={s.facts}>{x.facts}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
