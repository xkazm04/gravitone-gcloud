// THE LANES' COMMON PARTS (screen space) - one set of columns for every level and every family: the shared SECTIONS
// (../pipelines.ts) split the width between a title gutter on the left and a state gutter on the right, and every
// family's stations sit inside their section's column. So a lane always starts at the same x and ends at the same x,
// whatever it carries; how far its work got is drawn along that one track.

import { SECTIONS, stationU, type Station } from "../pipelines.ts";
import type { Seg } from "../lanes/achieved.ts";
import { clamp, cut } from "../scene/geo.ts";
import { vw } from "./camera.ts";
import { font, rr, type Frame } from "./prims.ts";

/** The sticky header: the shared sections, then the family's own stations under them. */
export const SEC_PX = 26;
export const FAM_PX = 22;
export const HEAD_PX = SEC_PX + FAM_PX;

export type Cols = {
  /** Width of the title gutter, and of the state gutter on the right. */
  readonly gl: number;
  readonly gr: number;
  /** The track's ends: every lane starts at x0 and ends at x1. */
  readonly x0: number;
  readonly x1: number;
  readonly ux: (u: number) => number;
  readonly secW: number;
};

export function colsOf(f: Frame): Cols {
  const w = vw(f.st);
  const gl = clamp(w * 0.16, 170, 300);
  const gr = 120;
  const x0 = gl + 12;
  const x1 = Math.max(x0 + 200, w - gr - 12);
  return { gl, gr, x0, x1, ux: (u) => x0 + u * (x1 - x0), secW: (x1 - x0) / SECTIONS.length };
}

export const stationX = (c: Cols, s: Station): number => c.ux(stationU(s));

/** One station's block, coloured by what was achieved there (../lanes/achieved.ts); a planned station is an outline. */
export function block(f: Frame, sg: Seg, cx: number, cy: number, w: number, h: number, count: number | null): void {
  const { ctx, pal } = f;
  const x = cx - w / 2;
  const y = cy - h / 2;
  if (sg.tone === "planned") {
    ctx.strokeStyle = pal.c.faint;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.setLineDash([]);
    return;
  }
  rr(ctx, x, y, w, h, Math.min(4, h / 3));
  if (sg.tone === "faint") {
    ctx.fillStyle = pal.c["ink-3"];
    ctx.fill();
    ctx.strokeStyle = pal.c.faint;
    ctx.lineWidth = 1;
    ctx.stroke();
    return;
  }
  ctx.fillStyle = pal.c[sg.tone];
  ctx.fill();
  if (count !== null && count > 0 && h >= 13 && w >= 14) {
    ctx.fillStyle = pal.c.ink;
    ctx.font = font(pal, Math.min(12, Math.floor(h * 0.7)), "mono", "600");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(count), cx, cy + 0.5);
    ctx.textAlign = "left";
  }
}

/** A road: one block per station, at its place under the shared header. */
export function road(f: Frame, c: Cols, segs: readonly Seg[], cy: number, h: number, counts: boolean): void {
  const per = c.secW / 2.2;
  const w = clamp(per, 8, counts ? 46 : 30);
  for (const sg of segs) block(f, sg, stationX(c, sg.station), cy, Math.min(w, Math.max(h, 8)), h, counts ? sg.passed + sg.making + sg.waiting + sg.failed : null);
}

/** The lane's track: the same line from start to end for every lane, and over it how far its work reached. */
export function track(f: Frame, c: Cols, cy: number, reachU: number | null): void {
  const { ctx, pal } = f;
  ctx.fillStyle = pal.c["hair-2"];
  ctx.fillRect(c.x0, Math.round(cy), c.x1 - c.x0, 1);
  if (reachU === null) return;
  ctx.fillStyle = pal.a("emerald", 0.55);
  ctx.fillRect(c.x0, Math.round(cy) - 1, Math.max(2, c.ux(reachU) - c.x0), 3);
}

/** Column rules at the sections' edges, from y down, with every other column faintly lit. */
export function sectionRules(f: Frame, c: Cols, y: number): void {
  const { ctx, pal, H } = f;
  SECTIONS.forEach((_, k) => {
    const x = c.ux(k / SECTIONS.length);
    if (k % 2 === 1) {
      ctx.fillStyle = pal.a("ink-bright", 0.018);
      ctx.fillRect(x, y, c.secW, H - y);
    }
    ctx.fillStyle = pal.c.hair;
    ctx.fillRect(Math.round(x), y, 1, H - y);
  });
  ctx.fillStyle = pal.c.hair;
  ctx.fillRect(Math.round(c.x1), y, 1, H - y);
}

/** The shared sections across the top. */
export function sectionHead(f: Frame, c: Cols, label: string | null): void {
  const { ctx, pal, W } = f;
  ctx.fillStyle = pal.c.ink;
  ctx.fillRect(0, 0, W, SEC_PX);
  ctx.fillStyle = pal.c["hair-2"];
  ctx.fillRect(0, SEC_PX - 1, W, 1);
  ctx.textBaseline = "middle";
  ctx.font = font(pal, 12, "mono", "600");
  ctx.textAlign = "center";
  ctx.fillStyle = pal.c.text;
  SECTIONS.forEach((s, k) => ctx.fillText(s.name.toUpperCase(), c.ux((k + 0.5) / SECTIONS.length), SEC_PX / 2));
  ctx.textAlign = "left";
  if (label !== null) {
    ctx.fillStyle = pal.c.muted;
    ctx.fillText(cut(label, Math.floor((c.gl - 24) / 7.4)).toUpperCase(), 16, SEC_PX / 2);
  }
}

/** The text cut to a width, measured in the context's current font. */
export function fit(ctx: CanvasRenderingContext2D, s: string, w: number): string {
  if (ctx.measureText(s).width <= w) return s;
  let n = s.length - 1;
  while (n > 2 && ctx.measureText(`${s.slice(0, n)}…`).width > w) n--;
  return `${s.slice(0, n).trimEnd()}…`;
}

/** A family's own stations, each under its section, trimmed to the room it has there. */
export function familyHead(f: Frame, c: Cols, stations: readonly Station[], y: number, h: number, alpha = 1): void {
  const { ctx, pal } = f;
  ctx.font = font(pal, 11, "mono");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const s of stations) {
    const n = stations.filter((o) => o.sec === s.sec).length;
    const room = c.secW / n - 6;
    const name = n === 1 && ctx.measureText(s.name).width <= room ? s.name : s.short;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = s.exists ? pal.c.muted : pal.c.faint;
    ctx.fillText(fit(ctx, name, room), stationX(c, s), y + h / 2);
  }
  ctx.textAlign = "left";
}
