// THE CONTINENT (screen space) - one line per family under the shared sections (./laneKit.ts): the basin's title in the
// gutter, its own stations under the sections they belong to, and one road summed over every lane it holds (the
// blocks count what stands at each station, the track how far the furthest work got), with what waits on the right.
// The lanes themselves (a genre, an audience, a channel) open one level down (./lanes.ts): a basin with twenty-three
// house genres is still one line here. The rows fit the view; the camera's pan does not move them, its zoom
// crossfades into the basin's lanes, which a row's click and a wheel over it fly to.

import { laneOf } from "../lanes/model.ts";
import { riverMarks, reachOf, segments } from "../lanes/achieved.ts";
import { lonU } from "../pipelines.ts";
import { clamp } from "../scene/geo.ts";
import type { Basin } from "../scene/types.ts";
import { vh, vw } from "./camera.ts";
import { colsOf, familyHead, fit, road, SEC_PX, track, type Cols } from "./laneKit.ts";
import { font, type Frame } from "./prims.ts";

const FAM_ROW = 20;

/** The basins that hold anything, each a row of one height that fits the view. */
function rowsOf(f: Frame): { basins: Basin[]; y0: number; h: number } {
  const basins = f.s.basins.filter((b) => b.rivers.length > 0);
  const h = clamp(Math.floor((vh(f.st) - SEC_PX - 24) / Math.max(1, basins.length)), 64, 128);
  return { basins, y0: SEC_PX + 8, h };
}

type Sum = { n: number; kept: number; waiting: number; making: number; failed: number };

function sumOf(b: Basin): Sum {
  const s: Sum = { n: 0, kept: 0, waiting: 0, making: 0, failed: 0 };
  for (const r of b.rivers) {
    const ln = laneOf(r);
    s.n += ln.n;
    s.kept += ln.kept;
    s.waiting += ln.waiting;
    s.making += ln.making;
    s.failed += ln.failed;
  }
  return s;
}

function waits(s: Sum): [string, "amber" | "cyan" | "muted"] {
  if (s.waiting > 0) return [`${s.waiting} waiting`, "amber"];
  if (s.making > 0) return [`${s.making} making`, "cyan"];
  return [`${s.kept}/${s.n} kept`, "muted"];
}

function basinRow(f: Frame, c: Cols, b: Basin, y: number, h: number, hot: boolean): void {
  const { ctx, pal, st } = f;
  const hov = f.hover !== null && f.hover.type === "basin" && f.hover.ref === b;
  if (hov) {
    ctx.fillStyle = pal.c["ink-2"];
    ctx.fillRect(0, y, vw(st), h);
  }
  ctx.fillStyle = pal.c["hair-2"];
  ctx.fillRect(0, Math.round(y), vw(st), 1);
  const cy = y + FAM_ROW + (h - FAM_ROW) / 2;
  ctx.textBaseline = "middle";
  ctx.font = font(pal, 22, "serif");
  ctx.fillStyle = hov ? pal.c.cyan : pal.c["ink-bright"];
  ctx.fillText(fit(ctx, b.name, c.gl - 28), 16, cy);
  familyHead(f, c, b.fam.stations, y + 4, FAM_ROW, ctx.globalAlpha);
  const segs = segments(b.fam.key, b.rivers.flatMap(riverMarks));
  const reach = reachOf(segs);
  const reached = segs[reach];
  track(f, c, cy, reached === undefined ? null : lonU(b.fam.key, reached.station.x));
  road(f, c, segs, cy, clamp(h * 0.3, 14, 24), true);
  const [word, tone] = waits(sumOf(b));
  ctx.font = font(pal, 12, "mono");
  ctx.fillStyle = pal.c[tone];
  ctx.fillText(word, c.x1 + 14, cy);
  if (hot) f.hot.push({ x: 0, y, w: vw(st), h, hit: { type: "basin", ref: b } });
}

/** Every family on one line each, at alpha k; its rows take the clicks while it is the stronger of the two looks. */
export function drawContinent(f: Frame, k: number): void {
  const { ctx } = f;
  const c = colsOf(f);
  const { basins, y0, h } = rowsOf(f);
  ctx.globalAlpha = k;
  basins.forEach((b, i) => basinRow(f, c, b, y0 + i * h, h, k >= 0.5));
  ctx.globalAlpha = 1;
}
