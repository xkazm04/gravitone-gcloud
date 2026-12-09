"use client";

import type { CSSProperties } from "react";

import { HUD_SAY, rolledWord } from "../words.ts";
import { facesOf, type DiceCue } from "./checks.ts";
import { DICE_CSS } from "./dice.css.ts";

// THE DICE ON STAGE (spark game-mechanics WP-2, idea 4), loaded with the first checked choice: the faces the roll gave, then
// the outcome; a screen reader hears the roll and the outcome as one line. It stands in the stage's shadow root and brings
// its own sheet.

/** The cells of a 3 x 3 grid a face lights, read row by row. */
const PIPS: Readonly<Record<number, readonly number[]>> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Die({ n, pips }: { readonly n: number; readonly pips: boolean }) {
  const lit = PIPS[n];
  if (!pips || lit === undefined) return <span className="die" data-n="">{n}</span>;
  return (
    <span className="die">
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} data-on={lit.includes(i) ? "" : undefined} />
      ))}
    </span>
  );
}

export function DiceRoll({ cue, still, skin }: { readonly cue: DiceCue; readonly still: boolean; readonly skin?: Readonly<Record<string, string>> | undefined }) {
  const faces = facesOf(cue);
  return (
    <div className="dice" data-still={still ? "" : undefined} style={skin as CSSProperties | undefined}>
      <style>{DICE_CSS}</style>
      <p className="row" aria-hidden="true">
        {faces.map((n, i) => (
          <Die key={i} n={n} pips={cue.dice === "2d6"} />
        ))}
      </p>
      <b className="word" data-fail={cue.ok ? undefined : ""} aria-hidden="true">
        {cue.ok ? HUD_SAY.success : HUD_SAY.failure}
      </b>
      <span role="status" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
        {rolledWord(cue.value, cue.ok)}
      </span>
    </div>
  );
}
