"use client";

// THE CAMERA, LIVE - holds the one Cam (./camera.ts does every conversion) and writes it to the
// one world element imperatively: a pan or a wheel notch touches one transform and one custom
// property (`--inv`, the reciprocal zoom labels counter-scale by), and React hears only the band
// flipping and, once the gesture rests, the visible rectangle culling reads (render-budget rungs
// 1, 2 and 4). A flight eases log-zoom and centre; under reduced motion it lands at once.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import { bandOf, between, easeInOut, fitRect, limitsFor, panBy, visibleRect, zoomAt, type Band, type Cam, type Rect, type Size } from "./camera.ts";

export type CameraApi = {
  readonly viewport: RefObject<HTMLDivElement | null>;
  readonly world: RefObject<HTMLDivElement | null>;
  readonly band: Band;
  /** The visible world rectangle (with overscan) at the last rest; null before the viewport is measured. */
  readonly view: Rect | null;
  readonly fly: (r: Rect, cap?: number) => void;
  readonly zoom: (factor: number) => void;
  readonly fit: () => void;
  /** Slide the camera by a world delta (the selected track moved under a re-place). */
  readonly follow: (dx: number, dy: number) => void;
  /** Pan by screen px (the arrow keys). */
  readonly nudge: (dx: number, dy: number) => void;
};

const FLIGHT_MS = 650;
const DRAG_SLOP = 4;
const still = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const FIELD = "input, textarea, select, [role='listbox'], [role='option']";

export function useCamera(worldRect: Rect): CameraApi {
  const viewport = useRef<HTMLDivElement | null>(null);
  const world = useRef<HTMLDivElement | null>(null);
  const cam = useRef<Cam>({ tx: 0, ty: 0, z: 0.2 });
  const vp = useRef<Size | null>(null);
  const bounds = useRef(worldRect);
  const flight = useRef<number | null>(null);
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [band, setBand] = useState<Band>("far");
  const [view, setView] = useState<Rect | null>(null);

  const apply = useCallback((c: Cam): void => {
    cam.current = c;
    const el = world.current;
    if (el !== null) {
      el.style.transform = `translate(${c.tx}px, ${c.ty}px) scale(${c.z})`;
      el.style.setProperty("--inv", String(1 / c.z));
    }
    setBand(bandOf(c.z));
    if (rest.current !== null) clearTimeout(rest.current);
    rest.current = setTimeout(() => {
      if (vp.current !== null) setView(visibleRect(cam.current, vp.current, 200));
    }, 120);
  }, []);

  useEffect(() => {
    bounds.current = worldRect;
  }, [worldRect]);

  const lim = useCallback(() => limitsFor(bounds.current, vp.current ?? { w: 1, h: 1 }), []);

  const stop = (): void => {
    if (flight.current !== null) cancelAnimationFrame(flight.current);
    flight.current = null;
  };

  const flyCam = useCallback(
    (b: Cam): void => {
      stop();
      const size = vp.current;
      if (size === null || still()) return apply(b);
      const a = cam.current;
      const t0 = performance.now();
      const step = (now: number): void => {
        const t = Math.min(1, (now - t0) / FLIGHT_MS);
        apply(between(a, b, easeInOut(t), size));
        flight.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      flight.current = requestAnimationFrame(step);
    },
    [apply],
  );

  const fly = useCallback((r: Rect, cap?: number) => vp.current !== null && flyCam(fitRect(r, vp.current, 48, lim(), cap)), [flyCam, lim]);
  const fit = useCallback(() => fly(bounds.current), [fly]);
  const zoom = useCallback((f: number) => vp.current !== null && flyCam(zoomAt(cam.current, f, { x: vp.current.w / 2, y: vp.current.h / 2 }, lim())), [flyCam, lim]);
  const follow = useCallback((dx: number, dy: number) => flyCam(panBy(cam.current, -dx * cam.current.z, -dy * cam.current.z)), [flyCam]);

  const nudge = useCallback((dx: number, dy: number) => flyCam(panBy(cam.current, dx, dy)), [flyCam]);

  // Measure; the first size frames the whole world.
  useEffect(() => {
    const el = viewport.current;
    if (el === null) return;
    const ro = new ResizeObserver(() => {
      const first = vp.current === null;
      vp.current = { w: el.clientWidth, h: el.clientHeight };
      if (first) apply(fitRect(bounds.current, vp.current, 32, lim()));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [apply, lim]);

  // Wheel zooms about the pointer; a drag anywhere but a field pans (a drag that moved swallows its click).
  useEffect(() => {
    const el = viewport.current;
    if (el === null) return;
    let down: { x: number; y: number; id: number; panning: boolean } | null = null;
    let swallow = false;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      stop();
      const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
      apply(zoomAt(cam.current, Math.exp(-d * 0.0015), local(e), lim()));
    };
    const pdown = (e: PointerEvent): void => {
      if (e.button !== 0 || (e.target as Element).closest(FIELD) !== null) return;
      down = { x: e.clientX, y: e.clientY, id: e.pointerId, panning: false };
    };
    const pmove = (e: PointerEvent): void => {
      if (down === null || e.pointerId !== down.id) return;
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      if (!down.panning) {
        if (Math.hypot(dx, dy) < DRAG_SLOP) return;
        down.panning = true;
        stop();
        el.setPointerCapture(e.pointerId);
        el.dataset.panning = "1";
      }
      down.x = e.clientX;
      down.y = e.clientY;
      apply(panBy(cam.current, dx, dy));
    };
    const pup = (e: PointerEvent): void => {
      if (down?.panning === true) {
        swallow = true;
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      }
      delete el.dataset.panning;
      down = null;
    };
    const click = (e: MouseEvent): void => {
      if (!swallow) return;
      swallow = false;
      e.stopPropagation();
      e.preventDefault();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", pdown);
    el.addEventListener("pointermove", pmove);
    el.addEventListener("pointerup", pup);
    el.addEventListener("pointercancel", pup);
    el.addEventListener("click", click, true);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", pdown);
      el.removeEventListener("pointermove", pmove);
      el.removeEventListener("pointerup", pup);
      el.removeEventListener("pointercancel", pup);
      el.removeEventListener("click", click, true);
    };
  }, [apply, lim]);

  useEffect(
    () => () => {
      stop();
      if (rest.current !== null) clearTimeout(rest.current);
    },
    [],
  );

  return { viewport, world, band, view, fly, zoom, fit, follow, nudge };
}
