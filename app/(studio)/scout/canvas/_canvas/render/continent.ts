// THE CONTINENT (screen space) - every basin and every lane on one screen, under the shared sections (./laneKit.ts).
// A basin is a title row: its name in the gutter and its family's own stations under the sections they belong to. Its
// lanes follow as rows of one height: the lane's name, the same track from start to end, the blocks of what was
// achieved at each station, and on the right what waits. The rows fit the view; the camera's pan does not move them,
// its zoom crossfades into the basin's lanes (./lanes.ts), which a basin's title and a lane's row fly to.

import { laneOf, type Lane } from "../lanes/model.ts";
import { lonU } from "../pipelines.ts";
import { ownerOf } from "../production/model.ts";
import { clamp, cut } from "../scene/geo.ts";
import type { Basin, River } from "../scene/types.ts";
import { vh, vw } from "./camera.ts";
import { colsOf, familyHead, road, SEC_PX, track, type Cols } from "./laneKit.ts";
import { font, isRef, type Frame } from "./prims.ts";

const TITLE_PX = 34;
const GAP_PX = 14;

type Row = { readonly kind: "basin"; readonly b: Basin; readonly y: number } | { readonly kind: "lane"; readonly r: River; readonly y: number };

/** Rows from the top of the band under the header; the lane height shrinks until every lane fits. */
function rowsOf(f: Frame): { rows: Row[]; laneH: number } {
  const basins = f.s.basins.filter((b) => b.rivers.length > 0);
  const lanes = basins.reduce((n, b) => n + b.rivers.length, 0);
  const room = vh(f.st) - SEC_PX - 16 - basins.length * (TITLE_PX + GAP_PX);
  const laneH = clamp(Math.floor(room / Math.max(1, lanes)), 14, 30);
  const rows: Row[] = [];
  let y = SEC_PX + 10;
  for (const b of basins) {
    rows.push({ kind: "basin", b, y });
    y += TITLE_PX;
    for (const r of b.rivers) {
      rows.push({ kind: "lane", r, y: y + laneH / 2 });
      y += laneH;
    }
    y += GAP_PX;
  }
  return { rows, laneH };
}

function basinRow(f: Frame, c: Cols, b: Basin, y: number, hot: boolean): void {
  const { ctx, pal, W } = f;
  const hov = f.hover !== null && f.hover.type === "basin" && f.hover.ref === b;
  ctx.fillStyle = pal.c["hair-2"];
  ctx.fillRect(0, Math.round(y), W, 1);
  ctx.textBaseline = "middle";
  ctx.font = font(pal, 20, "serif");
  ctx.fillStyle = hov ? pal.c.cyan : pal.c["ink-bright"];
  ctx.fillText(cut(b.name, 22), 16, y + TITLE_PX / 2);
  familyHead(f, c, b.fam.stations, y, TITLE_PX);
  if (hot) f.hot.push({ x: 0, y, w: c.gl, h: TITLE_PX, hit: { type: "basin", ref: b } });
}

function waits(ln: Lane): [string, "amber" | "cyan" | "muted"] {
  if (ln.waiting > 0) return [`${ln.waiting} waiting`, "amber"];
  if (ln.making > 0) return [`${ln.making} making`, "cyan"];
  return [`${ln.kept}/${ln.n} kept`, "muted"];
}

function laneRow(f: Frame, c: Cols, r: River, cy: number, h: number, hot: boolean, dup: ReadonlySet<string>): void {
  const { ctx, pal, st } = f;
  const ln = laneOf(r);
  const hov = isRef(f.hover, r);
  if (hov) {
    ctx.fillStyle = pal.c["ink-2"];
    ctx.fillRect(0, cy - h / 2, vw(st), h);
  }
  ctx.textBaseline = "middle";
  ctx.font = font(pal, 12, "sans");
  ctx.fillStyle = hov ? pal.c.cyan : r.paused ? pal.c.faint : pal.c.text;
  const owner = r.prod?.readOnly === true ? `on ${ownerOf(r.prod)}` : null;
  const name = cut(ln.name, Math.floor((c.gl - 40) / 6.4));
  ctx.fillText(name, 28, cy);
  // the lane's group (an audience, the channels, this device), or another device's production's owner
  const tag = owner ?? (dup.has(ln.name) && ln.group !== ln.name ? ln.group : null);
  if (tag !== null) {
    const w = ctx.measureText(name).width;
    ctx.fillStyle = owner !== null ? pal.c.violet : pal.c.muted;
    ctx.font = font(pal, 11, "mono");
    if (28 + w + 8 + ctx.measureText(tag).width < c.gl) ctx.fillText(tag, 28 + w + 8, cy + 0.5);
  }
  const reached = ln.segs[ln.reach];
  track(f, c, cy, reached === undefined ? null : lonU(r.basin, reached.station.x));
  road(f, c, ln.segs, cy, clamp(h * 0.55, 8, 16), true);
  const [word, tone] = waits(ln);
  ctx.font = font(pal, 12, "mono");
  ctx.fillStyle = pal.c[tone];
  ctx.fillText(word, c.x1 + 14, cy);
  if (hot) f.hot.push({ x: 0, y: cy - h / 2, w: vw(st), h, hit: { type: "river", ref: r } });
}

/** The whole map in rows, at alpha k; its rows take the clicks while it is the stronger of the two looks. */
export function drawContinent(f: Frame, k: number): void {
  const { ctx } = f;
  const c = colsOf(f);
  const { rows, laneH } = rowsOf(f);
  const hot = k >= 0.5;
  // a lane name two basins or provinces share carries its group
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const r of f.s.rivers) (seen.has(r.name) ? dup : seen).add(r.name);
  ctx.globalAlpha = k;
  for (const row of rows) {
    if (row.kind === "basin") basinRow(f, c, row.b, row.y, hot);
    else laneRow(f, c, row.r, row.y, laneH, hot, dup);
  }
  ctx.globalAlpha = 1;
}

