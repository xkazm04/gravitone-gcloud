"use client";

// DIRECTION C - ATLAS: every game's whole story as its ribbon in miniature, stacked on one beat scale, so the owner
// compares their shapes and lengths - where each branches, where it merges, how deep each act runs, where the endings
// fall. Each ribbon paints left to right on entrance (still under reduced motion); a sliver under the pointer shows
// its picture, and a click opens the room on that screen.
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { PlateMissing, Plate } from "@gt/ui/components/desk/Plate.tsx";

import { palette, type Palette } from "../[slug]/_room/ribbonPaint.ts";
import type { RibbonGeom } from "../[slug]/_room/geometry.ts";
import type { AtlasShape } from "./atlasShape.ts";
import { atlasGeom, hitAtlas, paintAtlas, paintOne, type Img } from "./atlasPaint.ts";
import { EndingKinds } from "./Marks.tsx";
import { gameHref, workHref } from "./facts.ts";
import o from "./overview.module.css";

const REVEAL_MS = 1200;
const TICK = 25;

function Ribbon({ a, beats, i }: { readonly a: AtlasShape; readonly beats: number; readonly i: number }) {
  const router = useRouter();
  const wrap = useRef<HTMLDivElement | null>(null);
  const cv = useRef<HTMLCanvasElement | null>(null);
  const geom = useRef<RibbonGeom | null>(null);
  const pal = useRef<Palette | null>(null);
  const imgs = useRef(new Map<string, Img>());
  const upTo = useRef(a.beats);
  const [tip, setTip] = useState<{ i: number; left: number } | null>(null);

  useEffect(() => {
    const el = wrap.current;
    const c = cv.current;
    if (el === null || c === null) return;
    pal.current = palette(el);
    const crowd = Math.max(1, ...a.cols);
    const draw = (): void => {
      const ctx = c.getContext("2d");
      if (ctx !== null && geom.current !== null && pal.current !== null) paintAtlas(ctx, geom.current, a, imgs.current, pal.current, upTo.current);
    };
    const fit = (): void => {
      const box = el.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(box.width * dpr);
      c.height = Math.round(box.height * dpr);
      c.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
      geom.current = atlasGeom(box.width, box.height, a.beats, crowd);
      draw();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const held = imgs.current;
    a.slivers.forEach((s, k) => {
      if (s.src === undefined || held.has(s.id)) return;
      const im: Img = new Image();
      im.decoding = "async";
      im.onload = () => {
        im.ok = true;
        const ctx = c.getContext("2d");
        if (ctx !== null && geom.current !== null && pal.current !== null && s.b <= upTo.current) paintOne(ctx, geom.current, a, k, im, pal.current);
      };
      im.src = `${s.src}&w=320`;
      held.set(s.id, im);
    });
    let raf = 0;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t0 = performance.now() + i * 120;
      upTo.current = -1;
      const step = (now: number): void => {
        const p = Math.max(0, Math.min(1, (now - t0) / REVEAL_MS));
        upTo.current = Math.round((1 - Math.pow(1 - p, 3)) * a.beats);
        draw();
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      upTo.current = a.beats;
    };
  }, [a, i]);

  const point = (e: MouseEvent<HTMLDivElement>): number | null => {
    const g = geom.current;
    if (g === null) return null;
    const b = e.currentTarget.getBoundingClientRect();
    return hitAtlas(g, a, e.clientX - b.left, e.clientY - b.top);
  };
  const shown = tip === null ? undefined : a.slivers[tip.i];
  return (
    <div
      ref={wrap}
      className={o.atlasCanvas}
      style={{ width: `${(a.beats / beats) * 100}%` }}
      onPointerMove={(e) => {
        const k = point(e);
        const b = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - b.left;
        setTip(k === null ? null : { i: k, left: x + 220 > b.width ? x - 226 : x + 14 });
      }}
      onPointerLeave={() => setTip(null)}
      onClick={(e) => {
        const k = point(e);
        const s = k === null ? undefined : a.slivers[k];
        if (s !== undefined) router.push(`${gameHref(a.slug)}#${s.id}`);
      }}
    >
      <canvas ref={cv} className={o.atlasPaint} aria-hidden="true" />
      {shown !== undefined && tip !== null && (
        <div className={o.atlasTip} style={{ left: tip.left }} aria-hidden="true">
          {shown.src !== undefined ? <Plate src={shown.src} alt="" width={320} className={o.atlasTipPic} /> : <PlateMissing label={`${shown.title}, ${a.elsewhere}`} className={o.atlasTipPic} />}
          <span className={o.atlasTipTitle}>{shown.title}</span>
          <span className={o.atlasTipMeta}>
            {shown.id} · beat {shown.b + 1}
            {shown.end !== undefined && <span data-kind={shown.end}> · {shown.end} ending</span>}
          </span>
        </div>
      )}
    </div>
  );
}

export function Atlas({ shapes }: { readonly shapes: readonly AtlasShape[] }) {
  const beats = Math.max(1, ...shapes.map((a) => a.beats));
  const ticks = Array.from({ length: Math.floor((beats - 1) / TICK) + 1 }, (_, k) => k * TICK);
  return (
    <div className={o.atlas}>
      <div className={o.atlasAxis} aria-hidden="true">
        <span className={o.atlasLeadHead}>beat</span>
        <span className={o.atlasTicks}>
          {ticks.map((t) => (
            <span key={t} className={o.atlasTick} style={{ left: `${(t / beats) * 100}%` }}>
              {t + 1}
            </span>
          ))}
        </span>
      </div>
      <ol className={o.atlasRows}>
        {shapes.map((a, i) => (
          <li key={a.slug} className={o.atlasRow} style={{ "--i": i } as CSSProperties}>
            <div className={o.atlasLead}>
              <Link className={o.atlasThumb} href={workHref(a)} prefetch={false} tabIndex={-1} aria-hidden="true">
                {a.cover !== undefined ? <Plate src={a.cover} alt="" width={320} lazy className={o.posterImg} /> : <PlateMissing label={`${a.title}, ${a.screens === 0 ? "not drawn" : a.elsewhere}`} className={o.posterImg} />}
              </Link>
              <Link className={o.atlasTitle} href={workHref(a)} prefetch={false}>
                {a.title}
              </Link>
              <span className={o.atlasFigures}>
                {a.screens > 0 ? `${a.beats} deep · ${a.screens} screens · ${a.acts.length} acts` : "0 screens"}
              </span>
              <EndingKinds endings={a.endings} />
              {a.owner !== undefined && <span className={o.atlasOwner}>on {a.owner}</span>}
            </div>
            <div className={o.atlasTrack}>{a.screens === 0 ? <span className={o.atlasNone}>no screens yet</span> : <Ribbon a={a} beats={beats} i={i} />}</div>
          </li>
        ))}
      </ol>
    </div>
  );
}
