// THE ATLAS'S PAINT: one game's ribbon in miniature on a canvas, on a beat scale shared by every game in the atlas, so
// a longer game is a longer ribbon. The room's ribbon (../[slug]/_room/ribbonPaint.ts) paints from the room's whole
// model; this paints from the atlas's reduced shape (./atlasShape.ts) and reuses what is shape-free: the token
// palette (`palette`) and the sliver grid (`sliverX`, `sliverY`). Acts alternate their grounds, threads join screens,
// each screen is a sliver of its picture (the ink while it is not here), an ending is boxed in its kind's colour and
// marked with a diamond over it.
import { sliverX, sliverY, type RibbonGeom } from "../[slug]/_room/geometry.ts";
import type { Palette } from "../[slug]/_room/ribbonPaint.ts";
import type { AtlasShape } from "./atlasShape.ts";

const END_TOKEN = { bad: "rose", good: "emerald", neutral: "reference-text" } as const;
const GAP = 2;
const TOP = 10;

/** The sliver grid for a row `w` x `h` holding `beats` of the atlas's shared scale. */
export function atlasGeom(w: number, h: number, beats: number, crowd: number): RibbonGeom {
  const pw = w / Math.max(1, beats);
  const spineH = h;
  const th = Math.max(3, Math.min(18, (spineH - TOP - 4 - (crowd - 1) * GAP) / Math.max(1, crowd)));
  const sw = Math.min(Math.max(1.5, pw - (pw > 5 ? 1.2 : 0.6)), (th * 16) / 9);
  return { w, h, pw, sw, th, gap: GAP, spineH, voiceY: h, voiceH: 0, midY: TOP / 2 + spineH / 2 };
}

export type Img = HTMLImageElement & { ok?: boolean };

const at = (r: RibbonGeom, a: AtlasShape, i: number): { x: number; y: number } => {
  const s = a.slivers[i];
  if (s === undefined) return { x: 0, y: 0 };
  return { x: sliverX(r, s.b), y: sliverY(r, s.r, a.cols[s.b] ?? 1) };
};

export function paintAtlas(ctx: CanvasRenderingContext2D, r: RibbonGeom, a: AtlasShape, imgs: ReadonlyMap<string, Img>, pal: Palette, upTo: number): void {
  ctx.clearRect(0, 0, r.w, r.h);
  a.acts.forEach((act, k) => {
    if (act.first > upTo) return;
    ctx.fillStyle = pal("ink-bright", k % 2 === 1 ? 0.02 : 0.045);
    ctx.fillRect(act.first * r.pw, 0, (Math.min(act.last, upTo) - act.first + 1) * r.pw, r.h);
  });
  ctx.lineWidth = 1;
  ctx.strokeStyle = pal("text", 0.2);
  ctx.beginPath();
  for (const [f, t] of a.edges) {
    const sf = a.slivers[f];
    const st = a.slivers[t];
    if (sf === undefined || st === undefined || sf.b > upTo || st.b > upTo) continue;
    const p1 = at(r, a, f);
    const p2 = at(r, a, t);
    const x1 = p1.x + r.sw;
    const y1 = p1.y + r.th / 2;
    const y2 = p2.y + r.th / 2;
    if (y1 === y2 && st.b === sf.b + 1) continue;
    const dx = Math.max(2, (p2.x - x1) * 0.5);
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + dx, y1, p2.x - dx, y2, p2.x, y2);
  }
  ctx.stroke();
  a.slivers.forEach((s, i) => {
    if (s.b <= upTo) paintOne(ctx, r, a, i, imgs.get(s.id), pal);
  });
}

/** One screen's sliver; called alone when its picture lands after the first paint. */
export function paintOne(ctx: CanvasRenderingContext2D, r: RibbonGeom, a: AtlasShape, i: number, im: Img | undefined, pal: Palette): void {
  const s = a.slivers[i];
  if (s === undefined) return;
  const { x, y } = at(r, a, i);
  if (im?.ok === true && im.naturalWidth > 0) {
    const cut = Math.min(im.naturalWidth, (im.naturalHeight * r.sw) / r.th);
    ctx.drawImage(im, im.naturalWidth / 2 - cut / 2, 0, cut, im.naturalHeight, x, y, r.sw, r.th);
  } else {
    ctx.fillStyle = pal("ink-4");
    ctx.fillRect(x, y, r.sw, r.th);
  }
  if (s.end === undefined) return;
  const col = pal(END_TOKEN[s.end]);
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x - 1, y - 1, r.sw + 2, r.th + 2);
  ctx.fillStyle = col;
  const cx = x + r.sw / 2;
  ctx.beginPath();
  ctx.moveTo(cx, y - 9);
  ctx.lineTo(cx + 4, y - 5);
  ctx.lineTo(cx, y - 1);
  ctx.lineTo(cx - 4, y - 5);
  ctx.closePath();
  ctx.fill();
}

/** The sliver under a point, within a sliver's reach. */
export function hitAtlas(r: RibbonGeom, a: AtlasShape, x: number, y: number): number | null {
  const beat = Math.floor(x / r.pw);
  let best: number | null = null;
  let bd = Infinity;
  a.slivers.forEach((s, i) => {
    if (s.b !== beat) return;
    const d = Math.abs(at(r, a, i).y + r.th / 2 - y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return bd <= r.th + r.gap ? best : null;
}
