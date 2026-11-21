"use client";

// A ROAD'S ACHIEVED SEGMENTS as blocks - the continent's blocks (../render/labels.ts drawSegs) in the DOM, shared by
// the three looks. One block per station in road order, its tone what was achieved there (./achieved.ts). `names`
// writes each station's short name under its block; `counts` writes how many stand past it inside the block.

import { cx } from "../ui/kit.tsx";
import { SEG_WORD, segLabel, type Seg } from "./achieved.ts";
import d from "./lanes.module.css";

const TONE: Readonly<Record<Seg["tone"], string | undefined>> = { emerald: d.sEmerald, cyan: d.sCyan, amber: d.sAmber, rose: d.sRose, faint: d.sFaint, planned: d.sPlanned };

export const stationShort = (name: string): string => (name.split(" · ")[0] ?? name).split(" (")[0] ?? name;

export function Segs({ segs, size = "sm", names = false, counts = false }: { readonly segs: readonly Seg[]; readonly size?: "sm" | "md" | "lg"; readonly names?: boolean; readonly counts?: boolean }) {
  const done = segs.filter((s) => s.tone === "emerald").length;
  return (
    <span className={cx(d.segs, d[size], names && d.named)} role="img" aria-label={`${done} of ${segs.length} stations achieved: ${segs.map(segLabel).join("; ")}`}>
      {segs.map((s) => {
        const n = s.passed + s.making + s.waiting + s.failed;
        return (
          <span key={s.station.id} className={d.seg} title={`${s.station.name} · ${SEG_WORD[s.tone]}${n > 0 ? ` · ${s.passed} past` : ""}`}>
            <i className={cx(d.blk, TONE[s.tone])}>{counts && n > 0 ? s.passed || n : ""}</i>
            {names && <small>{stationShort(s.station.name)}</small>}
          </span>
        );
      })}
    </span>
  );
}

/** The legend for the blocks: each tone and its word, in the order the tone is chosen. */
export function SegKey() {
  const tones: Seg["tone"][] = ["emerald", "cyan", "amber", "rose", "faint", "planned"];
  return (
    <span className={d.segKey}>
      {tones.map((t) => (
        <span key={t}>
          <i className={cx(d.blk, TONE[t])} />
          {SEG_WORD[t]}
        </span>
      ))}
    </span>
  );
}
