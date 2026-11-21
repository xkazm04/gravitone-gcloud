"use client";

// THE TIMELINE DOCK - street zoom on a pipeline's row docks its timeline under the map, the way a production's street
// docks (../production/Street.tsx): the map's bottom inset is its height, so the camera keeps the row framed above it.
// Arriving at street zoom over a row opens it once; closed there, it stays closed until the camera leaves the row or
// street zoom. A production's row opens its own street instead (../render/lanes.ts, ./acts.ts openProd).

import { useEffect, useRef } from "react";

import { clampCam } from "../render/camera.ts";
import { LANE_HEAD, ROW_H } from "../scene/lanes.ts";
import type { Item } from "../scene/types.ts";
import type { CanvasStore } from "../store.ts";
import { levelOf } from "../tables.ts";
import { Gl } from "../ui/kit.tsx";
import { useCanvas } from "../useCanvas.ts";
import { frameRow, timelineOf } from "./acts.ts";
import { Detail } from "./Detail.tsx";
import s from "../production/street.module.css";

/** The map's bottom inset follows the dock's height (outside the component: the store is written, not React state). */
function setInset(st: CanvasStore, h: number): void {
  if (st.ui.inset.b === h) return;
  st.ui.inset.b = h;
  st.changed("camera");
}

/** The dock's row is the selection, framed above the dock. */
function frameOpen(st: CanvasStore, id: string): void {
  const row = st.scene.itemBy.get(id);
  if (row === undefined) return;
  st.ui.sel = { type: "item", ref: row };
  frameRow(st, row);
}

/** The pipeline whose row is under the view's centre, at street zoom. */
function rowHere(st: CanvasStore): Item | null {
  if (levelOf(st.ui.cam.z) < 3) return null;
  const y = st.ui.cam.y;
  const r = st.scene.rivers.find((x) => x.prod === null && y >= x.y0 && y <= x.y0 + x.h);
  if (r === undefined) return null;
  const i = Math.floor((y - r.y0 - LANE_HEAD) / ROW_H);
  return r.items.find((it) => it.lane === i) ?? null;
}

function useArrival(st: CanvasStore): void {
  const dismissed = useRef<string | null>(null);
  const here = rowHere(st)?.id ?? null;
  const open = st.ui.surface;
  useEffect(() => {
    if (here === null) {
      dismissed.current = null;
      return;
    }
    if (open?.kind === "timeline") {
      dismissed.current = here;
      return;
    }
    if (open === null && dismissed.current !== here) st.openSurface({ kind: "timeline", item: here });
  }, [st, here, open]);
}

export function TimelineDock() {
  const st = useCanvas();
  useArrival(st);
  const it = timelineOf(st);
  const ref = useRef<HTMLElement>(null);
  const open = it?.id ?? null;

  useEffect(() => {
    const el = ref.current;
    if (open === null || el === null) return;
    const fit = (): void => setInset(st, el.offsetHeight);
    fit();
    frameOpen(st, open);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => {
      ro.disconnect();
      setInset(st, 0);
      clampCam(st);
    };
  }, [st, open]);

  if (it === null) return null;
  return (
    <section ref={ref} data-role="timeline-dock" aria-label={`${it.label}, timeline`} className={s.street}>
      <div className={s.bar}>
        <h2>{it.short ?? it.label}</h2>
        <span className={s.grow} />
        <button type="button" className={s.iconbtn} onClick={() => st.closeSurface()} aria-label="Close timeline" aria-keyshortcuts="Escape">
          <Gl name="x" />
        </button>
      </div>
      <div className={s.body}>
        <Detail it={it} />
      </div>
    </section>
  );
}
