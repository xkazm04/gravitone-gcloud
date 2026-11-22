"use client";

// ONE STRIP FOR A BEFORE/AFTER (spark audio-compose-unify S2; prototype WP6p look C). The heard version's waveform in
// front, the other faint behind it - what the second version did to the envelope shows as the gap between the two - a
// playhead, and the seek: a click listens from that second, the arrows step five. It draws a useAB handle (./useAB.ts)
// and holds no audio of its own. Before a side is decoded the strip draws a dashed midline, not a hole.
import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";

import { clockOf } from "../audio/mix.ts";
import { Wave } from "../wave/Wave.tsx";
import type { AB, Side } from "./useAB.ts";
import s from "./ABStrip.module.css";

const W = 1600;
const H = 180;
const N = 320;
const STEP_S = 5;

const other = (x: Side): Side => (x === "before" ? "after" : "before");
const TONE = { before: "cyan", after: "emerald" } as const;

export function ABStrip({ ab, name }: { readonly ab: AB; readonly name: string }) {
  const len = ab.duration ?? 0;
  const at = len > 0 ? Math.min(1, ab.clock / len) : 0;
  const front = ab.peaks(ab.side, N);
  const back = ab.paired ? ab.peaks(other(ab.side), N) : null;
  const seekAt = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (len > 0 && r.width > 0) ab.seek(Math.max(0, Math.min(len, ((e.clientX - r.left) / r.width) * len)));
  };
  const step = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === "ArrowRight" ? STEP_S : e.key === "ArrowLeft" ? -STEP_S : 0;
    if (d === 0 || len === 0) return;
    e.preventDefault();
    ab.seek(Math.max(0, Math.min(len, ab.clock + d)));
  };
  return (
    <div
      className={s.strip}
      data-component="ABStrip"
      data-side={ab.side}
      role="slider"
      tabIndex={0}
      aria-label={`position in ${name}`}
      aria-valuemin={0}
      aria-valuemax={Math.round(len)}
      aria-valuenow={Math.round(ab.clock)}
      aria-valuetext={`${clockOf(ab.clock)} of ${clockOf(len)}`}
      onClick={seekAt}
      onKeyDown={step}
      style={{ "--at": at } as CSSProperties}
    >
      {back !== null && (
        <span className={s.back}>
          <Wave peaks={back} width={W} height={H} tone={TONE[other(ab.side)]} stretch />
        </span>
      )}
      <span className={s.front}>{front === null ? <span className={s.flat} /> : <Wave peaks={front} width={W} height={H} tone={TONE[ab.side]} played={at} stretch />}</span>
      {len > 0 && <span className={s.head} aria-hidden="true" />}
    </div>
  );
}
