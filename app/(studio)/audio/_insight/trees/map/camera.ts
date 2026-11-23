// THE MAP'S CAMERA - the one screen<->world authority (registry canvas-graph/viewport-transform:
// one conversion module, zoom-to-point written once, the scale clamped here and nowhere else).
// screen = world * z + (tx, ty). Pure: the hook (./useCamera.ts) holds the live value and writes
// it to the one world element; nodes never see the pan, they read only the zoom BAND
// (render-budget rung 1 and 4: a detail level that flips at a few thresholds).

export type Cam = { readonly tx: number; readonly ty: number; readonly z: number };
export type Pt = { readonly x: number; readonly y: number };
export type Rect = { readonly x: number; readonly y: number; readonly w: number; readonly h: number };
export type Size = { readonly w: number; readonly h: number };
export type Limits = { readonly min: number; readonly max: number };

/** far: songs as rated discs · mid: tracks as pills with the how on each edge · near: cards to score. */
export type Band = "far" | "mid" | "near";
export const BAND_MID = 0.3;
export const BAND_NEAR = 0.8;
export const MAX_Z = 1.6;

export const bandOf = (z: number): Band => (z < BAND_MID ? "far" : z < BAND_NEAR ? "mid" : "near");

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export const toScreen = (c: Cam, p: Pt): Pt => ({ x: p.x * c.z + c.tx, y: p.y * c.z + c.ty });
export const toWorld = (c: Cam, p: Pt): Pt => ({ x: (p.x - c.tx) / c.z, y: (p.y - c.ty) / c.z });

/** The world rectangle the viewport shows, grown by `over` screen px on every side (culling's overscan). */
export function visibleRect(c: Cam, vp: Size, over = 0): Rect {
  const a = toWorld(c, { x: -over, y: -over });
  const b = toWorld(c, { x: vp.w + over, y: vp.h + over });
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

export const meets = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Zoom by `factor` keeping the world point under `at` (screen) still. */
export function zoomAt(c: Cam, factor: number, at: Pt, lim: Limits): Cam {
  const w = toWorld(c, at);
  const z = clamp(c.z * factor, lim.min, lim.max);
  return { z, tx: at.x - w.x * z, ty: at.y - w.y * z };
}

export const panBy = (c: Cam, dx: number, dy: number): Cam => ({ ...c, tx: c.tx + dx, ty: c.ty + dy });

/** The camera that frames `r` inside the viewport with `margin` screen px, its zoom capped at `cap`. */
export function fitRect(r: Rect, vp: Size, margin: number, lim: Limits, cap = lim.max): Cam {
  const z = clamp(Math.min((vp.w - margin * 2) / Math.max(1, r.w), (vp.h - margin * 2) / Math.max(1, r.h)), lim.min, Math.min(cap, lim.max));
  return { z, tx: vp.w / 2 - (r.x + r.w / 2) * z, ty: vp.h / 2 - (r.y + r.h / 2) * z };
}

/** Limits for a world: never smaller than 0.8 of its fit, never past MAX_Z. */
export function limitsFor(world: Rect, vp: Size): Limits {
  const fit = Math.min(vp.w / Math.max(1, world.w), vp.h / Math.max(1, world.h));
  return { min: Math.max(0.02, fit * 0.8), max: MAX_Z };
}

/** A flight's frame at eased time `e` in [0, 1]: log-zoom and the viewport centre interpolate, not the offsets. */
export function between(a: Cam, b: Cam, e: number, vp: Size): Cam {
  const mid = { x: vp.w / 2, y: vp.h / 2 };
  const ca = toWorld(a, mid);
  const cb = toWorld(b, mid);
  const z = Math.exp(Math.log(a.z) + (Math.log(b.z) - Math.log(a.z)) * e);
  const cx = ca.x + (cb.x - ca.x) * e;
  const cy = ca.y + (cb.y - ca.y) * e;
  return { z, tx: mid.x - cx * z, ty: mid.y - cy * z };
}

export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
