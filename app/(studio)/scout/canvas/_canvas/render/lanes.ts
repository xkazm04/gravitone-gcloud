// THE LANES (screen space) - what the canvas draws below the continent (prototype scout-canvas-nesting, round 2), in
// place of the rivers' towns and lots. Every river is a lane: a header row with its road of achieved blocks
// (../lanes/achieved.ts), and under it one row per pipeline that opens as the zoom grows. Rows follow the camera's y and
// zoom; columns do not: the family's stations always fit the view's width, so a road is read whole at every zoom.
//
// Basin zoom: lanes as header rows. Town zoom: a lane's pipelines as rows, each with its own road and state. Street
// zoom: a row fills the band above the docked timeline (../lanes/TimelineDock.tsx). Hit boxes go into the frame's hot
// list, which ./hit.ts answers before the world.

import { FAMILIES, type Station } from "../pipelines.ts";
import { laneOf, pipeOf, prodPipe, type Pipe } from "../lanes/model.ts";
import { ownerOf } from "../production/model.ts";
import { markOf, type Seg } from "../lanes/achieved.ts";
import { clamp, cut, smooth } from "../scene/geo.ts";
import { LANE_HEAD, ROW_H, rowY } from "../scene/lanes.ts";
import type { Basin, River } from "../scene/types.ts";
import { STATE } from "../tables.ts";
import { toS, toW, vh, vw } from "./camera.ts";
import { font, isRef, rr, Z, type Frame } from "./prims.ts";

const LON_MAX = 6.5;
const HEAD_PX = 30;

/** Below the continent the lanes answer clicks (./hit.ts, ./mount.ts). */
export const lanesOn = (z: number): boolean => z >= Z.basin;

type Cols = { readonly gl: number; readonly gr: number; readonly x: (lon: number) => number; readonly colW: number };

function colsOf(f: Frame): Cols {
  const w = vw(f.st);
  const gl = clamp(w * 0.22, 220, 380);
  const gr = 130;
  const span = Math.max(200, w - gl - gr - 40);
  return { gl, gr, x: (lon) => gl + 20 + (lon / LON_MAX) * span, colW: span / LON_MAX };
}

const sy = (f: Frame, y: number): number => toS(f.st, 0, y)[1];

function block(f: Frame, sg: Seg, cx: number, cy: number, w: number, h: number, count: number | null): void {
  const { ctx, pal } = f;
  const x = cx - w / 2;
  const y = cy - h / 2;
  if (sg.tone === "planned") {
    ctx.strokeStyle = pal.c.faint;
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
  if (count !== null && count > 0 && h >= 13) {
    ctx.fillStyle = pal.c.ink;
    ctx.font = font(pal, Math.min(12, Math.floor(h * 0.7)), "mono", "600");
    ctx.textAlign = "center";
    ctx.fillText(String(count), cx, cy + 0.5);
    ctx.textAlign = "left";
  }
}

function road(f: Frame, c: Cols, segs: readonly Seg[], cy: number, h: number, counts: boolean): void {
  const w = Math.min(c.colW * 0.42, counts ? 58 : 40);
  for (const sg of segs) block(f, sg, c.x(sg.station.x), cy, w, h, counts ? sg.passed + sg.making + sg.waiting + sg.failed : null);
}

function laneHeader(f: Frame, c: Cols, r: River): void {
  const { ctx, pal, z, st } = f;
  const ln = laneOf(r);
  const hPx = LANE_HEAD * z;
  const cy = sy(f, r.y0 + LANE_HEAD / 2);
  const hov = isRef(f.hover, r);
  if (hov) {
    ctx.fillStyle = pal.c["ink-2"];
    ctx.fillRect(0, cy - hPx / 2, vw(st), hPx);
  }
  const two = hPx >= 40;
  ctx.textBaseline = "middle";
  ctx.fillStyle = hov ? pal.c.cyan : pal.c.text;
  ctx.font = font(pal, 14, "sans", "600");
  const owner = r.prod?.readOnly === true ? ` · on ${ownerOf(r.prod)}` : "";
  const name = cut(ln.name, 30) + owner + (r.paused ? "  ‖ paused" : "");
  ctx.fillText(name, 16, two ? cy - 8 : cy);
  const tally = `${ln.kept}/${ln.n} kept${ln.waiting > 0 ? ` · ${ln.waiting} waiting` : ""}`;
  ctx.fillStyle = pal.c.muted;
  ctx.font = font(pal, 12, "mono");
  if (two) ctx.fillText(cut(`${ln.group} · ${tally}`, 44), 16, cy + 10);
  else {
    ctx.font = font(pal, 14, "sans", "600");
    const w = ctx.measureText(name).width;
    ctx.font = font(pal, 12, "mono");
    if (w + 30 + ctx.measureText(tally).width < c.gl) ctx.fillText(tally, 16 + w + 12, cy + 1);
  }
  road(f, c, ln.segs, cy, clamp(hPx * 0.6, 14, 26), true);
  f.hot.push({ x: 0, y: cy - hPx / 2, w: vw(st), h: hPx, hit: { type: "river", ref: r } });
}

function pipeRow(f: Frame, c: Cols, p: Pipe, cy: number, k: number): void {
  const { ctx, pal, z, st } = f;
  const hPx = ROW_H * z;
  const it = p.item;
  const sel = it !== null && f.st.ui.sel?.type === "item" && f.st.ui.sel.ref === it;
  const hov = it !== null ? isRef(f.hover, it) : false;
  ctx.globalAlpha = k;
  if (sel || hov) {
    ctx.fillStyle = pal.c[sel ? "ink-3" : "ink-2"];
    ctx.fillRect(0, cy - hPx / 2, vw(st), hPx);
    if (sel) {
      ctx.fillStyle = pal.c.cyan;
      ctx.fillRect(0, cy - hPx / 2, 3, hPx);
    }
  }
  const fs = clamp(Math.floor(hPx * 0.42), 11, 14);
  ctx.textBaseline = "middle";
  ctx.font = font(pal, fs, "sans");
  ctx.fillStyle = pal.c.text;
  const maxCh = Math.max(12, Math.floor((c.gl - 44) / (fs * 0.52)));
  const two = hPx >= 38;
  ctx.fillText(cut(p.label, maxCh), 34, two ? cy - fs * 0.6 : cy);
  if (two) {
    ctx.font = font(pal, 12, "mono");
    ctx.fillStyle = pal.c.muted;
    ctx.fillText(cut(p.sub, maxCh + 6), 34, cy + fs * 0.75);
  }
  road(f, c, p.segs, cy, clamp(hPx * 0.42, 6, 18), false);
  const word = it !== null ? STATE[it.state].word : "timeline ›";
  ctx.font = font(pal, 12, "mono", "600");
  ctx.fillStyle = it !== null ? pal.c[STATE[it.state].tone] : pal.c.cyan;
  ctx.fillText(word, vw(st) - c.gr + 12, cy);
  f.hot.push({ x: 0, y: cy - hPx / 2, w: vw(st), h: hPx, hit: it !== null ? { type: "item", ref: it } : { type: "river", ref: p.item?.river ?? (f.s.rivers.find((r) => r.prod?.id === p.production) as River) } });
  ctx.globalAlpha = 1;
}

/** Basin zoom: each pipeline as a line from the first station to the furthest one it reached, in its state's colour,
 *  so a closed lane still reads as how far its work got. */
function progress(f: Frame, c: Cols, r: River, k: number): void {
  const { ctx, pal, z } = f;
  const t = clamp(ROW_H * z * 0.4, 1.5, 6);
  const marks = r.prod !== null ? [] : r.items;
  const x0 = c.x(FAMILIES[r.basin].stations[0]?.x ?? 0);
  for (const it of marks) {
    const y = sy(f, rowY(r, it.lane));
    const m = markOf(it);
    const x1 = c.x(Math.min(m.x, LON_MAX));
    ctx.globalAlpha = k * (m.kind === "failed" ? 0.75 : 0.6);
    ctx.fillStyle = pal.c[STATE[it.state].tone];
    ctx.fillRect(x0, y - t / 2, Math.max(2, x1 - x0), t);
    ctx.globalAlpha = k;
    ctx.beginPath();
    ctx.arc(x1, y, t * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function stationHead(f: Frame, c: Cols, stations: readonly Station[], y: number, h: number): void {
  const { ctx, pal, W } = f;
  ctx.fillStyle = pal.a("ink", 0.96);
  ctx.fillRect(0, y, W, h);
  ctx.fillStyle = pal.c["hair-2"];
  ctx.fillRect(0, y + h - 1, W, 1);
  ctx.font = font(pal, 11, "mono", "600");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  stations.forEach((s, i) => {
    ctx.fillStyle = s.exists ? pal.c.muted : pal.c.faint;
    const name = (s.name.split(" · ")[0] ?? s.name).split(" (")[0] ?? s.name;
    const gap = Math.min(i > 0 ? s.x - (stations[i - 1]?.x ?? 0) : 1, i < stations.length - 1 ? (stations[i + 1]?.x ?? LON_MAX) - s.x : 1) * c.colW;
    ctx.fillText(cut(name, Math.max(4, Math.floor(gap / 7.2))).toUpperCase(), c.x(s.x), y + h / 2);
  });
  ctx.textAlign = "left";
}

function basinBand(f: Frame, c: Cols, b: Basin, sticky: boolean): void {
  const { ctx, pal, H } = f;
  const y0 = sy(f, b.y0);
  const y1 = sy(f, b.y1);
  if (y1 < 0 || y0 > H) return;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = pal.c["ink-bright"];
  ctx.font = font(pal, 24, "serif");
  const ty = y0 + 40;
  if (ty < HEAD_PX + 20) return;
  ctx.fillText(b.name, 16, ty);
  if (!sticky) stationHead(f, c, b.fam.stations, Math.max(ty + 8, HEAD_PX), 24);
}

export function drawLanes(f: Frame): void {
  const k = 1 - f.kCont;
  if (k <= 0) return;
  const { ctx, pal, W, H, z, st } = f;
  ctx.globalAlpha = k;
  ctx.fillStyle = pal.c.ink;
  ctx.fillRect(0, 0, W, H);
  const c = colsOf(f);
  // column rules: the stations of the basin under the view's top edge
  const top = toW(st, 0, HEAD_PX + 30)[1];
  const here = f.s.basins.find((b) => top >= b.y0 && top <= b.y1);
  ctx.fillStyle = pal.c.hair;
  for (const s of (here ?? f.s.basins[0])?.fam.stations ?? []) ctx.fillRect(Math.round(c.x(s.x)), 0, 1, H);
  const kRows = smooth(z, Z.town * 0.9, Z.town * 1.06);
  const viewH = vh(st);
  for (const r of f.s.rivers) {
    const y0 = sy(f, r.y0);
    const y1 = sy(f, r.y0 + r.h);
    if (y1 < HEAD_PX || y0 > viewH) continue;
    ctx.globalAlpha = k;
    ctx.fillStyle = pal.c["hair-2"];
    ctx.fillRect(0, Math.round(y1), W, 1);
    laneHeader(f, c, r);
    if (kRows < 1) progress(f, c, r, (1 - kRows) * k);
    if (kRows <= 0 || ROW_H * z < 4) continue;
    if (r.prod !== null) {
      const p = prodPipe(r);
      if (p !== null) pipeRow(f, c, p, sy(f, rowY(r, 0)), kRows * k);
      continue;
    }
    for (const it of r.items) {
      const cy = sy(f, rowY(r, it.lane));
      if (cy < HEAD_PX - 10 || cy > viewH + 10) continue;
      pipeRow(f, c, pipeOf(it), cy, kRows * k);
    }
  }
  ctx.globalAlpha = k;
  // the basin under the view's top edge names its stations in a sticky band; every basin names itself at its top
  for (const b of f.s.basins) basinBand(f, c, b, b === here);
  if (here !== undefined) {
    stationHead(f, c, here.fam.stations, 0, HEAD_PX);
    ctx.fillStyle = pal.c.text;
    ctx.font = font(pal, 12, "mono", "600");
    ctx.textBaseline = "middle";
    ctx.fillText(here.name.toUpperCase(), 16, HEAD_PX / 2);
  }
  ctx.globalAlpha = 1;
  ctx.textBaseline = "alphabetic";
}
