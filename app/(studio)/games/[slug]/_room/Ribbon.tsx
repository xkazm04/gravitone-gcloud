"use client";

// THE RIBBON - the whole game, small and readable, and where the stage stands in it (the owner's first reason:
// "high level full timeline is small but readable to see where am I in the story"). Act labels over a canvas of
// picture slivers by beat, the place marker on a second canvas, a tip on hover, the endings listed beside it. A
// press or a drag scrubs the stage; a click on a sliver takes that screen in hand.
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

import { pictureUrl } from "../../_port/types.ts";
import { ribbonGeom, viewBeats, type RibbonGeom } from "./geometry.ts";
import { Picture } from "./Parts.tsx";
import { hitSliver, paintBase, paintMarks, paintSliver, palette, type Marks, type Palette, type Sliver } from "./ribbonPaint.ts";
import { useRoom } from "./RoomContext.tsx";
import type { ViewStore } from "./viewStore.ts";
import { roman } from "./words.ts";
import r from "./ribbon.module.css";

const REVEAL_MS = 1400;
// The heat strip under the voice track (tiger S3) loads after the room, with the reach it draws.
const ReachStrip = dynamic(() => import("./ReachStrip.tsx").then((x) => x.ReachStrip), { ssr: false });

export const Ribbon = memo(function Ribbon({ view, hereAct, onAct }: { readonly view: ViewStore; readonly hereAct: number; readonly onAct: (act: number) => void }) {
  const { m, s, select, stage, picture } = useRoom();
  const wrap = useRef<HTMLDivElement | null>(null);
  const base = useRef<HTMLCanvasElement | null>(null);
  const marks = useRef<HTMLCanvasElement | null>(null);
  const geom = useRef<RibbonGeom | null>(null);
  const pal = useRef<Palette | null>(null);
  const imgs = useRef(new Map<string, Sliver>());
  const srcs = useRef(new Map<string, string>());
  const revealed = useRef(false);
  const upTo = useRef(m.maxBeat);
  const drag = useRef<{ x0: number; moved: boolean } | null>(null);
  const [g, setG] = useState<RibbonGeom | null>(null);
  const [hover, setHover] = useState<{ id: string; x: number } | null>(null);
  const [hotEnd, setHotEnd] = useState<string | null>(null);
  const live = useRef<Pick<Marks, "sel" | "filter" | "hover" | "hotEnd">>({ sel: s.sel, filter: s.filter, hover: null, hotEnd: null });

  const drawMarks = useCallback((): void => {
    const c = marks.current?.getContext("2d");
    if (c == null || geom.current === null || pal.current === null) return;
    const v = view.get();
    paintMarks(c, geom.current, m, pal.current, { ...live.current, window: v.geom === null ? null : viewBeats(v.geom, v.x, v.w) });
  }, [m, view]);
  const drawBase = useCallback((): void => {
    const c = base.current?.getContext("2d");
    if (c == null || geom.current === null || pal.current === null) return;
    paintBase(c, geom.current, m, imgs.current, pal.current, upTo.current);
  }, [m]);

  // Size both canvases to the box at the device's ratio; repaint on every resize.
  useEffect(() => {
    const el = wrap.current;
    if (el === null) return;
    pal.current = palette(el);
    const crowd = Math.max(1, ...m.cols.map((c) => c.length));
    const fit = (): void => {
      const box = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      for (const cv of [base.current, marks.current]) {
        if (cv === null) continue;
        cv.width = Math.round(box.width * dpr);
        cv.height = Math.round(box.height * dpr);
        cv.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      geom.current = ribbonGeom(box.width, box.height, m.maxBeat + 1, crowd);
      setG(geom.current);
      drawBase();
      drawMarks();
    };
    // The observer answers once on observe, with the box as laid out: the first paint.
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [m, drawBase, drawMarks]);

  // The slivers: each screen's picture at its smallest variant, painted as it lands, left to right on first load
  // only. A game that moved afterwards (a picture landed, a screen added) repaints in place: a sliver whose picture
  // is unchanged keeps its image, and the reveal does not play again.
  useEffect(() => {
    // A picture landing after the reveal paints its own sliver; during the reveal the next frame paints it.
    const landed = (id: string, im: Sliver): void => {
      const c = base.current?.getContext("2d");
      if (c == null || geom.current === null || pal.current === null || (m.beat.get(id) ?? 0) > upTo.current) return;
      paintSliver(c, geom.current, m, im, pal.current, id);
    };
    const held = imgs.current;
    for (const id of m.depthOrder) {
      const src = pictureUrl(picture(id), 320);
      if (src === undefined) {
        held.delete(id);
        srcs.current.delete(id);
        continue;
      }
      if (srcs.current.get(id) === src) continue;
      srcs.current.set(id, src);
      const im: Sliver = new Image();
      im.decoding = "async";
      // Held once it decodes, so a changed picture keeps the old sliver until the new one is ready.
      im.onload = () => {
        if (srcs.current.get(id) !== src) return;
        im.ok = true;
        held.set(id, im);
        landed(id, im);
      };
      im.src = src;
    }
    const still = revealed.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let reveal = 0;
    if (still) drawBase();
    else {
      const t0 = performance.now();
      const step = (now: number): void => {
        const p = Math.min(1, (now - t0) / REVEAL_MS);
        upTo.current = Math.round((1 - Math.pow(1 - p, 3)) * m.maxBeat);
        drawBase();
        if (p < 1) reveal = requestAnimationFrame(step);
        else revealed.current = true;
      };
      upTo.current = 0;
      reveal = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(reveal);
      upTo.current = m.maxBeat;
    };
  }, [m, picture, drawBase]);

  useEffect(() => view.subscribe(drawMarks), [view, drawMarks]);
  useEffect(() => {
    live.current = { sel: s.sel, filter: s.filter, hover: hover?.id ?? null, hotEnd };
    drawMarks();
  }, [s.sel, s.filter, hover, hotEnd, drawMarks]);

  const at = (e: PointerEvent<HTMLDivElement>): { x: number; y: number } => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const tipped = hover === null ? undefined : m.screen.get(hover.id);
  const pw = g?.pw ?? 0;
  return (
    <section className={r.ribbon} data-role="ribbon" aria-label="The whole game, left to right">
      <div className={r.acts}>
        {m.view.acts.map((a) => (
          <button
            key={a.act}
            type="button"
            className={r.act}
            data-role="ribbon-act"
            aria-current={a.act === hereAct ? "true" : undefined}
            style={{ left: a.firstBeat * pw, width: (a.lastBeat - a.firstBeat + 1) * pw }}
            onClick={() => onAct(a.act)}
          >
            <b>ACT {roman(a.act)}</b>
            <span>{a.screens} screens</span>
            <span>· {a.lastBeat - a.firstBeat + 1} deep</span>
          </button>
        ))}
      </div>
      <div
        ref={wrap}
        className={r.wrap}
        data-role="ribbon-canvas"
        onPointerMove={(e) => {
          if (g === null) return;
          const p = at(e);
          if (drag.current !== null) {
            drag.current.moved = drag.current.moved || Math.abs(e.clientX - drag.current.x0) > 3;
            stage.toBeat(p.x / g.pw, false);
          }
          const hit = hitSliver(g, m, p.x, p.y);
          setHover(hit.id === null ? null : { id: hit.id, x: p.x });
        }}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => {
          if (g === null) return;
          drag.current = { x0: e.clientX, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
          stage.toBeat(at(e).x / g.pw, true);
        }}
        onPointerUp={(e) => {
          const moved = drag.current?.moved === true;
          drag.current = null;
          if (moved || g === null) return;
          const p = at(e);
          const hit = hitSliver(g, m, p.x, p.y);
          if (hit.id !== null) select(hit.id, "centre");
        }}
      >
        <canvas ref={base} className={r.canvas} aria-hidden="true" />
        <canvas ref={marks} className={r.canvas} aria-hidden="true" />
        {tipped !== undefined && hover !== null && g !== null && (
          <div className={r.tip} style={{ left: hover.x + 14 + 200 > g.w ? hover.x - 214 : hover.x + 14, top: Math.max(-40, g.spineH / 2 - 70) }} aria-hidden="true">
            <Picture pic={picture(tipped.id)} width={320} alt="" className={r.tipPic} lazy={false} />
            <div className={r.tipTitle}>{tipped.title}</div>
            <div className={r.tipMeta}>
              {tipped.id} · act {roman(m.room.get(tipped.id)?.act ?? 1)} · {m.locationName(tipped.locationId)}
              {tipped.ending !== undefined && (
                <span data-kind={tipped.ending.kind}>
                  {" "}
                  · {tipped.ending.kind} ending
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      <ReachStrip />
      <div className={r.ends} data-role="ribbon-ends">
        <div className={r.endsHead}>
          <span>Endings</span>
          <span className={r.endsCount}>{m.endings.length}</span>
        </div>
        {m.endings.map((id) => {
          const e = m.screen.get(id)?.ending;
          if (e === undefined) return null;
          return (
            <button
              key={id}
              type="button"
              className={r.ending}
              data-role="ribbon-ending"
              data-hot={hotEnd === id ? "" : undefined}
              aria-label={`${e.kind} ending: ${e.name}`}
              onMouseEnter={() => setHotEnd(id)}
              onMouseLeave={() => setHotEnd(null)}
              onClick={() => select(id, "centre")}
            >
              <span className={r.diamond} data-kind={e.kind} aria-hidden="true" />
              <span className={r.endName} data-part="name">
                {e.name}
              </span>
              <span className={r.endMeta}>
                <span data-kind={e.kind}>{e.kind}</span> · {(m.beat.get(id) ?? 0) + 1}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
});
