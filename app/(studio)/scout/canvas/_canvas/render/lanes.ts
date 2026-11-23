// THE LANES (screen space) - the whole canvas (prototype scout-canvas-nesting). At the continent every lane is one row
// (./continent.ts); below it every river is a lane in the world's y: a header row with its road of achieved blocks
// (../lanes/achieved.ts), and under it one row per pipeline that opens as the zoom grows. Rows follow the camera's y
// and zoom; columns never move: the shared sections fit the view's width (./laneKit.ts), so every lane starts and ends
// at the same x at every level.
//
// Basin zoom: lanes as header rows with each pipeline's progress. Town zoom: a lane's pipelines as rows, each with its
// own road and state (a production's or a game's lane is one row: its street, its room). Street zoom: a row fills the
// band above the docked timeline (../lanes/TimelineDock.tsx). Hit boxes go into the frame's hot list, which ./hit.ts
// answers.

import { lonU } from "../pipelines.ts";
import { gamePipe, laneOf, pipeOf, prodPipe, type Pipe } from "../lanes/model.ts";
import { ownerOf } from "../production/model.ts";
import { markOf } from "../lanes/achieved.ts";
import { clamp, cut, smooth } from "../scene/geo.ts";
import { LANE_HEAD, ROW_H, rowY } from "../scene/lanes.ts";
import { REEL_RIVER, reelHead, reelLook, reelTally } from "../scene/reels.ts";
import type { Basin, River } from "../scene/types.ts";
import { STATE } from "../tables.ts";
import { toS, toW, vh, vw } from "./camera.ts";
import { drawContinent } from "./continent.ts";
import { colsOf, familyHead, fit, FAM_PX, HEAD_PX, road, SEC_PX, sectionHead, sectionRules, track, type Cols } from "./laneKit.ts";
import { font, isRef, Z, type Frame } from "./prims.ts";

const sy = (f: Frame, y: number): number => toS(f.st, 0, y)[1];

function laneHeader(f: Frame, c: Cols, r: River, hot: boolean, band: boolean): void {
  const { ctx, pal, z, st } = f;
  const ln = laneOf(r);
  const hPx = LANE_HEAD * z;
  const cy = sy(f, r.y0 + LANE_HEAD / 2);
  const hov = isRef(f.hover, r);
  if (hov) {
    ctx.fillStyle = pal.c["ink-2"];
    ctx.fillRect(0, cy - hPx / 2, vw(st), hPx);
  }
  ctx.textBaseline = "middle";
  ctx.fillStyle = hov ? pal.c.cyan : pal.c.text;
  ctx.font = font(pal, 14, "sans", "600");
  const owner = r.prod?.readOnly === true ? ` · on ${ownerOf(r.prod)}` : r.game?.owner !== undefined ? ` · on ${r.game.owner}` : "";
  ctx.fillText(cut(ln.name + owner + (r.paused ? "  ‖" : ""), Math.floor((c.gl - 24) / 7.6)), 16, cy);
  const reached = ln.segs[ln.reach];
  track(f, c, cy, reached === undefined ? null : lonU(r.basin, reached.station.x));
  road(f, c, ln.segs, cy, clamp(hPx * 0.55, 12, 24), true);
  // The device's reels are counted as /reels counts them (lib/reel/stageLook.ts tallyReels), not in item states.
  const rt = r.key === REEL_RIVER ? reelTally(r) : null;
  // A game's lane says the stage it is at (gameStageOf), lit as its road lights it.
  const g = r.game;
  const word = rt !== null ? reelHead(rt) : g !== null ? g.stage : ln.waiting > 0 ? `${ln.waiting} waiting` : `${ln.kept}/${ln.n} kept`;
  ctx.font = font(pal, 12, "mono");
  ctx.fillStyle = g !== null ? pal.c[g.stage === "playable" ? "emerald" : "cyan"] : (rt !== null ? rt.yours : ln.waiting) > 0 ? pal.c.amber : pal.c.muted;
  ctx.fillText(word, c.x1 + 14, cy);
  // while its rows are closed the whole lane is its header's to click
  if (hot) f.hot.push({ x: 0, y: cy - hPx / 2, w: vw(st), h: band ? r.h * z : hPx, hit: { type: "river", ref: r } });
}

function pipeRow(f: Frame, c: Cols, p: Pipe, cy: number, k: number, hot: boolean): void {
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
  const room = c.x0 - 28 - 16;
  const two = hPx >= 38;
  ctx.fillText(fit(ctx, p.label, room), 28, two ? cy - fs * 0.6 : cy);
  if (two) {
    ctx.font = font(pal, 12, "mono");
    ctx.fillStyle = pal.c.muted;
    ctx.fillText(fit(ctx, p.sub, room), 28, cy + fs * 0.75);
  }
  track(f, c, cy, null);
  road(f, c, p.segs, cy, clamp(hPx * 0.42, 6, 18), false);
  const rl = it !== null ? reelLook(it) : null;
  const word = rl !== null ? rl.word : it !== null ? STATE[it.state].word : p.game !== null ? "room ›" : "timeline ›";
  ctx.font = font(pal, 12, "mono", "600");
  ctx.fillStyle = rl !== null ? pal.c[rl.tone] : it !== null ? pal.c[STATE[it.state].tone] : pal.c.cyan;
  ctx.fillText(word, c.x1 + 14, cy);
  if (hot) f.hot.push({ x: 0, y: cy - hPx / 2, w: vw(st), h: hPx, hit: it !== null ? { type: "item", ref: it } : { type: "river", ref: f.s.rivers.find((r) => (p.game !== null ? r.game === p.game : r.prod?.id === p.production)) as River } });
  ctx.globalAlpha = 1;
}

/** Basin zoom: each pipeline as a line from the start of the track to the station it reached, in its state's colour,
 *  so a closed lane still reads as how far its work got. */
function progress(f: Frame, c: Cols, r: River, k: number): void {
  const { ctx, pal, z } = f;
  const t = clamp(ROW_H * z * 0.4, 1.5, 6);
  if (r.prod !== null) return;
  for (const it of r.items) {
    const y = sy(f, rowY(r, it.lane));
    const m = markOf(it);
    const x1 = c.ux(lonU(r.basin, m.x));
    ctx.globalAlpha = k * (m.kind === "failed" ? 0.75 : 0.6);
    ctx.fillStyle = pal.c[reelLook(it)?.tone ?? STATE[it.state].tone];
    ctx.fillRect(c.x0, y - t / 2, Math.max(2, x1 - c.x0), t);
    ctx.globalAlpha = k;
    ctx.beginPath();
    ctx.arc(x1, y, t * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** A basin's title row: its name in the gutter and its stations under their sections (the sticky band repeats them
 *  for the basin under the view's top). */
function basinBand(f: Frame, c: Cols, b: Basin, hot: boolean): void {
  const { ctx, pal, H, W } = f;
  const y0 = sy(f, b.y0);
  const y1 = sy(f, b.y1);
  if (y1 < HEAD_PX || y0 > H) return;
  const ty = y0 + 40;
  if (ty < HEAD_PX + 10) return;
  ctx.fillStyle = pal.c["hair-2"];
  ctx.fillRect(0, Math.round(ty - 22), W, 1);
  ctx.textBaseline = "middle";
  ctx.fillStyle = f.hover !== null && f.hover.type === "basin" && f.hover.ref === b ? pal.c.cyan : pal.c["ink-bright"];
  ctx.font = font(pal, 22, "serif");
  ctx.fillText(b.name, 16, ty);
  familyHead(f, c, b.fam.stations, ty - 12, 24, ctx.globalAlpha);
  if (hot) f.hot.push({ x: 0, y: ty - 16, w: c.gl, h: 32, hit: { type: "basin", ref: b } });
}

function drawWorldLanes(f: Frame, c: Cols, k: number, hot: boolean): Basin | undefined {
  const { ctx, pal, W, z, st } = f;
  const top = toW(st, 0, HEAD_PX + 30)[1];
  const here = f.s.basins.find((b) => top >= b.y0 && top <= b.y1);
  const kRows = smooth(z, Z.town * 0.9, Z.town * 1.06);
  const viewH = vh(st);
  for (const r of f.s.rivers) {
    const y0 = sy(f, r.y0);
    const y1 = sy(f, r.y0 + r.h);
    if (y1 < HEAD_PX || y0 > viewH) continue;
    ctx.globalAlpha = k;
    ctx.fillStyle = pal.c["hair-2"];
    ctx.fillRect(0, Math.round(y1), W, 1);
    laneHeader(f, c, r, hot, kRows < 0.5);
    if (kRows < 1) progress(f, c, r, (1 - kRows) * k);
    if (kRows <= 0 || ROW_H * z < 4) continue;
    if (r.prod !== null || r.game !== null) {
      const p = r.prod !== null ? prodPipe(r) : gamePipe(r);
      if (p !== null) pipeRow(f, c, p, sy(f, rowY(r, 0)), kRows * k, hot);
      continue;
    }
    for (const it of r.items) {
      const cy = sy(f, rowY(r, it.lane));
      if (cy < HEAD_PX - 10 || cy > viewH + 10) continue;
      pipeRow(f, c, pipeOf(it), cy, kRows * k, hot);
    }
  }
  ctx.globalAlpha = k;
  for (const b of f.s.basins) basinBand(f, c, b, hot);
  ctx.globalAlpha = 1;
  return here;
}

/** The canvas: the continent's rows and the world's lanes crossfade on the zoom; the header is shared. */
export function drawLanes(f: Frame): void {
  const { ctx, pal, W, H, kCont } = f;
  const c = colsOf(f);
  ctx.fillStyle = pal.c.ink;
  ctx.fillRect(0, 0, W, H);
  sectionRules(f, c, SEC_PX);
  if (kCont > 0) drawContinent(f, kCont);
  const here = kCont < 1 ? drawWorldLanes(f, c, 1 - kCont, kCont < 0.5) : undefined;
  sectionHead(f, c, kCont < 0.5 ? (here?.name ?? null) : null);
  if (here !== undefined && kCont < 0.5) {
    ctx.globalAlpha = 1 - kCont;
    ctx.fillStyle = pal.a("ink", 0.96);
    ctx.fillRect(0, SEC_PX, W, FAM_PX);
    ctx.fillStyle = pal.c["hair-2"];
    ctx.fillRect(0, HEAD_PX - 1, W, 1);
    familyHead(f, c, here.fam.stations, SEC_PX, FAM_PX, 1 - kCont);
    ctx.globalAlpha = 1;
  }
  ctx.textBaseline = "alphabetic";
}
