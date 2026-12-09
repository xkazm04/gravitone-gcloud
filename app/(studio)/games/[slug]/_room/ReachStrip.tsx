"use client";

// THE RIBBON'S HEAT STRIP (tiger S3): under the voice track, per beat, how much of the dialogue random plays hear
// (./ribbonReach.ts paints it). Loaded lazily by ./Ribbon.tsx, so the room's first load carries none of it; it reads the
// reach the lines department reads (./reachHeld.ts), and draws nothing until there is one.
import { useEffect, useMemo, useRef } from "react";

import { ribbonGeom } from "./geometry.ts";
import { pct, useReach } from "./reachHeld.ts";
import { palette } from "./ribbonPaint.ts";
import { beatHeat, paintReach } from "./ribbonReach.ts";
import { useRoom } from "./RoomContext.tsx";
import r from "./reach.module.css";

export function ReachStrip() {
  const { m } = useRoom();
  const g = m.view.game;
  const held = useReach(g.slug, g.updatedAt);
  const reach = held.reach;
  const cv = useRef<HTMLCanvasElement | null>(null);
  const heat = useMemo(() => (reach === undefined ? [] : beatHeat(m, reach.screens)), [m, reach]);

  useEffect(() => {
    const el = cv.current;
    if (el === null || heat.length === 0) return;
    const pal = palette(el);
    const crowd = Math.max(1, ...m.cols.map((c) => c.length));
    const fit = (): void => {
      const box = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(box.width * dpr);
      el.height = Math.round(box.height * dpr);
      const ctx = el.getContext("2d");
      if (ctx === null) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintReach(ctx, ribbonGeom(box.width, box.height, m.maxBeat + 1, crowd), box.height, heat, pal);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [m, heat]);

  if (reach === undefined) return null;
  const half = reach.stops.find((s) => s.of === 0.5);
  const name = `share of random plays per beat, ${reach.runs.toLocaleString("en-US")} plays${half === undefined ? "" : `; ${pct(half.of)} of listening on ${half.screens} screens`}`;
  return (
    <>
      <div className={r.strip} data-role="ribbon-reach">
        <canvas ref={cv} className={r.canvas} role="img" aria-label={name} />
      </div>
      <span className={r.stripLabel} aria-hidden="true">
        reach · random plays
      </span>
    </>
  );
}
