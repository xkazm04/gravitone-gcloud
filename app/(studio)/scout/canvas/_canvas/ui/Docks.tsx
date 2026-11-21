"use client";

// THE DOCKS OVER THE MAP (port of the winner's chrome.js Ladder, Minimap and the projection dock). The ladder is the
// four levels with zoom out / in and the whole studio, drawn compact at the right end of the composer row (spark
// canvas-agent: the row is the conversation's line in now); the minimap is the continent with the viewport, dragged
// to move; the projection dock holds the two illustrative assumptions the fans are drawn from. The minimap moves aside
// for the sheet and rises over a desk, and says its measured size to the store (st.ui.mini) so the composer row
// and the conversation column end where it begins. The winner's legend became the header's lens chips (./Lenses.tsx).

import { useEffect, useRef, useState } from "react";

import { Field } from "@gt/ui/components/field/Field.tsx";

import { LEVELS, levelOf, type LevelIx } from "../tables.ts";
import { readPalette } from "../tokens.ts";
import { useCanvas } from "../useCanvas.ts";
import { goLevel, home, zoomBy } from "../render/camera.ts";
import { drawMini, miniGo, newMini } from "../render/minimap.ts";
import { onFrame } from "../render/state.ts";
import { deskOpen } from "./chat/layout.ts";
import { cx } from "./kit.tsx";
import d from "./docks.module.css";

/* ---------- Ladder: the four levels, compact at the composer row's right end ---------- */

export function Ladder() {
  const st = useCanvas();
  const L = levelOf(st.ui.cam.z);
  return (
    <div className={d.ladder} role="group" aria-label="Zoom level" data-role="ladder">
      <button type="button" className={d.zb} aria-label="Zoom out" onClick={() => zoomBy(st, 1 / 1.8)}>
        −
      </button>
      {LEVELS.map((l, i) => (
        <button key={l.key} type="button" className={cx(L === i && d.on)} aria-pressed={L === i} aria-label={`${i + 1} ${l.name}`} onClick={() => goLevel(st, i as LevelIx)}>
          {i + 1}
        </button>
      ))}
      <button type="button" className={d.zb} aria-label="Zoom in" onClick={() => zoomBy(st, 1.8)}>
        +
      </button>
      <span className={d.div} />
      <button type="button" className={d.zb} aria-label="Whole studio" onClick={() => home(st)}>
        ⌂
      </button>
    </div>
  );
}

/* ---------- Minimap: the continent, the viewport, where work waits ---------- */

export function MiniMap() {
  const st = useCanvas();
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    const say = (): void => {
      const m = st.ui.mini;
      if (m.w !== el.offsetWidth || m.h !== el.offsetHeight) st.set("mini", { w: el.offsetWidth, h: el.offsetHeight });
    };
    say();
    const ro = new ResizeObserver(say);
    ro.observe(el);
    return () => ro.disconnect();
  }, [st]);
  useEffect(() => {
    const cv = ref.current;
    if (cv === null) return;
    const pal = readPalette();
    const mini = newMini();
    const off = onFrame(st, () => drawMini(st, cv, pal, mini));
    let drag = false;
    const down = (e: PointerEvent): void => {
      drag = true;
      cv.setPointerCapture(e.pointerId);
      miniGo(st, cv, mini, e.clientX, e.clientY);
    };
    const move = (e: PointerEvent): void => {
      if (drag) miniGo(st, cv, mini, e.clientX, e.clientY);
    };
    const up = (): void => {
      drag = false;
    };
    cv.addEventListener("pointerdown", down);
    cv.addEventListener("pointermove", move);
    cv.addEventListener("pointerup", up);
    return () => {
      off();
      cv.removeEventListener("pointerdown", down);
      cv.removeEventListener("pointermove", move);
      cv.removeEventListener("pointerup", up);
    };
  }, [st]);
  return (
    <div ref={box} className={cx(d.dock, d.mini, st.ui.sheetOpen && d.sheetOpen, deskOpen(st) && d.deskOpen)} data-role="minimap">
      <canvas ref={ref} aria-label="Overview" />
    </div>
  );
}

/* ---------- Projection: the two assumptions the fans are drawn from (illustrative) ---------- */

export function ProjDock() {
  const st = useCanvas();
  return st.ui.projOpen ? <ProjForm /> : null;
}

/** The two assumptions as typed text (a half-typed "0." stays on screen), each number written through on change. */
function ProjForm() {
  const st = useCanvas();
  const [views, setViews] = useState(String(st.ui.assume.views));
  const [rpm, setRpm] = useState(String(st.ui.assume.rpm));
  const set = (k: "views" | "rpm", v: string): void => {
    (k === "views" ? setViews : setRpm)(v);
    st.set("assume", { ...st.ui.assume, [k]: Math.max(0, Number(v) || 0) });
  };
  return (
    <div className={cx(d.dock, d.projDock, d.on)} role="dialog" aria-label="Projection assumptions">
      <h4>Projected · illustrative</h4>
      <label>
        Views per published episode
        <Field skin="" type="number" min={0} step={100} label="Views per published episode" value={views} autoFocus onChange={(v) => set("views", v)} />
      </label>
      <label>
        Revenue per 1,000 views ($)
        <Field skin="" type="number" min={0} step={0.01} label="Revenue per 1,000 views" value={rpm} onChange={(v) => set("rpm", v)} />
      </label>
      <div className={d.basis}>kept + ½ made episodes per port · YouTube Analytics planned</div>
    </div>
  );
}
