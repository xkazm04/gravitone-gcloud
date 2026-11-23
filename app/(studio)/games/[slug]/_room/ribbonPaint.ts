// THE RIBBON'S PAINT (winner room.js 214-280): the whole game on one canvas, a sliver of each screen's own picture
// placed by beat, the acts' alternating grounds, the threads between screens, the endings boxed and marked in their
// kind's colour, and the voice track under it (dialogue per beat, hatched while nothing is recorded). A second canvas
// holds what moves: the stage's window, the screen in hand, a hovered screen, a filter's veil and its marks.
//
// Every colour is a token read off the page at paint time (`palette`), so a re-themed token repaints the ribbon; an
// alpha is applied to the token's own channels, never typed as a literal.
import { sliverX, sliverY, type RibbonGeom } from "./geometry.ts";
import { matches, type Filter, type RoomModel } from "./model.ts";

type Rgba = readonly [number, number, number, number];

function parse(raw: string): Rgba {
  const v = raw.trim();
  if (v.startsWith("#")) {
    const h = v.length === 4 ? [...v.slice(1)].map((c) => c + c).join("") : v.slice(1, 7);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const n = v.match(/[\d.]+/g)?.map(Number) ?? [];
  return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1];
}

export type Palette = (token: string, alpha?: number) => string;

/** The page's tokens as canvas colours: `pal("cyan", .75)` is --cyan at 75% of its own alpha. */
export function palette(el: Element): Palette {
  const cs = getComputedStyle(el);
  const memo = new Map<string, Rgba>();
  return (token, alpha = 1) => {
    let c = memo.get(token);
    if (c === undefined) {
      c = parse(cs.getPropertyValue(`--${token}`));
      memo.set(token, c);
    }
    return `rgba(${c[0]},${c[1]},${c[2]},${Math.round(c[3] * alpha * 1000) / 1000})`;
  };
}

const END_TOKEN = { bad: "rose", good: "emerald", neutral: "reference-text" } as const;

export type Sliver = HTMLImageElement & { ok?: boolean };

const x0 = (r: RibbonGeom, m: RoomModel, id: string): number => sliverX(r, m.beat.get(id) ?? 0);
const y0 = (r: RibbonGeom, m: RoomModel, id: string): number => {
  const b = m.beat.get(id) ?? 0;
  return sliverY(r, m.row.get(id) ?? 0, m.cols[b]?.length ?? 1);
};

function hatchOf(ctx: CanvasRenderingContext2D, pal: Palette): CanvasPattern | string {
  const c = document.createElement("canvas");
  c.width = 6;
  c.height = 6;
  const x = c.getContext("2d");
  if (x === null) return pal("muted", 0.4);
  x.strokeStyle = pal("muted", 0.55);
  x.lineWidth = 1.2;
  x.beginPath();
  x.moveTo(0, 6);
  x.lineTo(6, 0);
  x.moveTo(-3, 3);
  x.lineTo(3, -3);
  x.moveTo(3, 9);
  x.lineTo(9, 3);
  x.stroke();
  return ctx.createPattern(c, "repeat") ?? pal("muted", 0.4);
}

/** The still layer, painted through beat `upTo` (the load reveal paints left to right). */
export function paintBase(ctx: CanvasRenderingContext2D, r: RibbonGeom, m: RoomModel, imgs: ReadonlyMap<string, Sliver>, pal: Palette, upTo: number): void {
  ctx.clearRect(0, 0, r.w, r.h);
  m.view.acts.forEach((a, k) => {
    ctx.fillStyle = pal("ink-bright", k % 2 === 1 ? 0.018 : 0.035);
    ctx.fillRect(a.firstBeat * r.pw, 0, (a.lastBeat - a.firstBeat + 1) * r.pw, r.spineH);
  });
  ctx.lineWidth = 1;
  ctx.strokeStyle = pal("text", 0.17);
  ctx.beginPath();
  for (const e of m.edges) {
    const bf = m.beat.get(e.from) ?? 0;
    const bt = m.beat.get(e.to) ?? 0;
    if (bf > upTo || bt > upTo) continue;
    const x1 = x0(r, m, e.from) + r.sw;
    const y1 = y0(r, m, e.from) + r.th / 2;
    const x2 = x0(r, m, e.to);
    const y2 = y0(r, m, e.to) + r.th / 2;
    if (y1 === y2 && bt === bf + 1) continue;
    const dx = Math.max(2, (x2 - x1) * 0.5);
    ctx.moveTo(x1, y1);
    ctx.bezierCurveTo(x1 + dx, y1, x2 - dx, y2, x2, y2);
  }
  ctx.stroke();
  for (const [id, b] of m.beat) if (b <= upTo) paintSliver(ctx, r, m, imgs.get(id), pal, id);
  ctx.fillStyle = pal("ink-bright", 0.03);
  ctx.fillRect(0, r.voiceY, r.w, r.voiceH);
  ctx.fillStyle = hatchOf(ctx, pal);
  m.colChars.forEach((chars, d) => {
    if (d > upTo || chars === 0) return;
    const h = Math.max(1, (chars / m.maxColChars) * (r.voiceH - 2));
    ctx.fillRect(d * r.pw, r.voiceY + r.voiceH - h, r.sw, h);
  });
}

/** One screen's sliver - its picture, or the ink while the picture is not here - and, on an ending, its kind's box
 *  and diamond. A picture that lands after the first paint is drawn alone, never the whole ribbon again. */
export function paintSliver(ctx: CanvasRenderingContext2D, r: RibbonGeom, m: RoomModel, im: Sliver | undefined, pal: Palette, id: string): void {
  const x = x0(r, m, id);
  const y = y0(r, m, id);
  if (im?.ok === true && im.naturalWidth > 0) {
    const iw = im.naturalWidth;
    const ih = im.naturalHeight;
    const cut = Math.min(iw, (ih * r.sw) / r.th);
    ctx.drawImage(im, iw / 2 - cut / 2, 0, cut, ih, x, y, r.sw, r.th);
  } else {
    ctx.fillStyle = pal("ink-4");
    ctx.fillRect(x, y, r.sw, r.th);
  }
  const end = m.screen.get(id)?.ending;
  if (end === undefined) return;
  const col = pal(END_TOKEN[end.kind]);
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x - 1, y - 1, r.sw + 2, r.th + 2);
  ctx.fillStyle = col;
  const cx = x + r.sw / 2;
  ctx.beginPath();
  ctx.moveTo(cx, y - 8);
  ctx.lineTo(cx + 4, y - 4);
  ctx.lineTo(cx, y);
  ctx.lineTo(cx - 4, y - 4);
  ctx.closePath();
  ctx.fill();
}

export type Marks = {
  readonly filter: Filter;
  /** The stage's window in beats (fractions), or null before the stage has measured. */
  readonly window: { readonly a: number; readonly b: number } | null;
  readonly sel: string;
  readonly hover: string | null;
  readonly hotEnd: string | null;
};

/** The moving layer: the filter's veil and marks, the stage's window, a hot ending, the hovered and selected screens. */
export function paintMarks(ctx: CanvasRenderingContext2D, r: RibbonGeom, m: RoomModel, pal: Palette, k: Marks): void {
  ctx.clearRect(0, 0, r.w, r.h);
  const f = k.filter;
  if (f !== null) {
    ctx.fillStyle = pal("ink", 0.74);
    ctx.fillRect(0, 0, r.w, r.spineH);
    for (const id of m.beat.keys()) if (matches(m, f, id)) ctx.clearRect(x0(r, m, id) - 0.5, y0(r, m, id) - 0.5, r.sw + 1, r.th + 1);
    if (f.kind === "voice") {
      ctx.fillStyle = pal("cyan", 0.9);
      m.cols.forEach((c, d) => {
        const ch = c.reduce((a, id) => a + (m.screen.get(id)?.lines.filter((l) => l.roleId === f.id).reduce((b, l) => b + l.text.length, 0) ?? 0), 0);
        if (ch === 0) return;
        const h = Math.max(1.5, (ch / m.maxColChars) * (r.voiceH - 2));
        ctx.fillRect(d * r.pw, r.voiceY + r.voiceH - h, r.sw, h);
      });
    } else {
      const use = m.flags.get(f.id);
      ctx.fillStyle = pal("cyan");
      for (const u of use?.writes ?? []) {
        ctx.beginPath();
        ctx.arc(x0(r, m, u.screen) + r.sw / 2, y0(r, m, u.screen) + r.th + 4, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = pal("cyan");
      ctx.lineWidth = 1.2;
      for (const u of use?.reads ?? []) {
        ctx.beginPath();
        ctx.arc(x0(r, m, u.screen) + r.sw / 2, y0(r, m, u.screen) - 5, 2.6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  if (k.window !== null) {
    const xa = Math.max(0, k.window.a * r.pw);
    const xb = Math.min(r.w, (k.window.b + 1) * r.pw);
    ctx.fillStyle = pal("cyan", 0.07);
    ctx.fillRect(xa, 0, xb - xa, r.spineH);
    ctx.strokeStyle = pal("cyan", 0.75);
    ctx.lineWidth = 1.5;
    ctx.strokeRect(xa + 0.75, 0.75, xb - xa - 1.5, r.spineH - 1.5);
  }
  const ring = (id: string, col: string, w: number): void => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.strokeRect(x0(r, m, id) - 2, y0(r, m, id) - 2, r.sw + 4, r.th + 4);
  };
  if (k.hotEnd !== null) {
    ctx.fillStyle = pal("ink-bright", 0.12);
    ctx.fillRect(x0(r, m, k.hotEnd) - 2, 0, r.sw + 4, r.spineH);
    ring(k.hotEnd, pal("ink-bright"), 2);
  }
  if (k.hover !== null) ring(k.hover, pal("ink-bright", 0.9), 1.5);
  if (m.beat.has(k.sel)) {
    ctx.fillStyle = pal("cyan", 0.9);
    ctx.fillRect(x0(r, m, k.sel) + r.sw / 2 - 0.75, r.spineH + 2, 1.5, 6);
    ring(k.sel, pal("cyan"), 2);
  }
}

/** The screen under a point, if one is within a sliver's reach; the beat under it always. */
export function hitSliver(r: RibbonGeom, m: RoomModel, x: number, y: number): { readonly beat: number; readonly id: string | null } {
  const beat = Math.max(0, Math.min(m.maxBeat, Math.floor(x / r.pw)));
  let best: string | null = null;
  let bd = Infinity;
  for (const id of m.cols[beat] ?? []) {
    const d = Math.abs(y0(r, m, id) + r.th / 2 - y);
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  return { beat, id: bd <= r.th + r.gap ? best : null };
}
