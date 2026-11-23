// WHERE EVERYTHING SITS, pure (spark games S2 WP5): the act stage's columns and card boxes, the window of columns a
// scroll position mounts, an edge's curve, and the ribbon's sliver grid. The numbers are the winner's geometry
// (games-story-tree-r2 C/1 room.js 196-212 the ribbon, 357-378 the stage), kept as it measured them: a 176 px card
// at scale 1, 64 px between columns, a 16:9 picture, 42 px over the first card and 20 under the last.
//
// DENSITY TIERS. A beat holding few screens gives each the full card (picture, id, title, first line, faces and
// pips: `m-rich`); as a beat crowds, a card drops the first line (`m-full`), then the production row (`m-mid`),
// then everything but its picture, which shrinks to fit (`m-pic`). The tier is per beat, so one crowded merge does
// not thin the cards around it.

export const Z_MIN = 0.6;
export const Z_MAX = 1.45;
export const Z_STEP = 0.15;

export const clampZoom = (z: number): number => Math.max(Z_MIN, Math.min(Z_MAX, Math.round(z * 100) / 100));

export type Tier = "m-rich" | "m-full" | "m-mid" | "m-pic";
export type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly ph: number; readonly tier: Tier };

export type StageGeom = {
  readonly tw: number;
  readonly cw: number;
  readonly padL: number;
  readonly width: number;
  readonly height: number;
  readonly boxes: ReadonlyMap<string, Box>;
  readonly maxBeat: number;
};

const PAD_L = 36;
const PAD_R = 120;
const TOP = 42;
const BOTTOM = 20;
const CAP_MID = 46;
const CAP_FULL = 74;
const CAP_RICH = 136;

export function layoutStage(cols: readonly (readonly string[])[], z: number, height: number): StageGeom {
  const tw = Math.round(176 * z);
  const cw = tw + Math.round(64 * z);
  const picH = (tw * 9) / 16;
  const avail = height - TOP - BOTTOM;
  const gap = Math.round(12 * Math.min(1, z + 0.1));
  const boxes = new Map<string, Box>();
  cols.forEach((c, d) => {
    const n = c.length;
    const fits = (h: number): boolean => n * h + (n - 1) * gap <= avail;
    let tier: Tier;
    let w = tw;
    let ph = picH;
    let h: number;
    if (fits(picH + CAP_RICH)) [tier, h] = ["m-rich", picH + CAP_RICH];
    else if (fits(picH + CAP_FULL)) [tier, h] = ["m-full", picH + CAP_FULL];
    else if (fits(picH + CAP_MID)) [tier, h] = ["m-mid", picH + CAP_MID];
    else {
      tier = "m-pic";
      ph = Math.max(24, Math.min(picH, (avail - (n - 1) * gap) / n));
      w = (ph * 16) / 9;
      h = ph;
    }
    const total = n * h + (n - 1) * gap;
    const y0 = TOP + Math.max(0, (avail - total) / 2);
    const cx = PAD_L + d * cw + cw / 2;
    c.forEach((id, i) => boxes.set(id, { x: cx - w / 2, y: y0 + i * (h + gap), w, h, ph, tier }));
  });
  return { tw, cw, padL: PAD_L, width: PAD_L + cols.length * cw + PAD_R, height, boxes, maxBeat: Math.max(0, cols.length - 1) };
}

/** The beats a scroll position shows, as fractions (the ribbon's window and the stage-act pill read it). */
export function viewBeats(g: StageGeom, scrollLeft: number, viewW: number): { readonly a: number; readonly b: number } {
  const a = (scrollLeft - g.padL) / g.cw;
  const b = (scrollLeft + viewW - g.padL) / g.cw - 1;
  return { a: Math.max(0, a), b: Math.min(g.maxBeat, b) };
}

/** The beats to mount: the ones in view and two either side. Everything else is unmounted. */
export function mountWindow(g: StageGeom, scrollLeft: number, viewW: number): { readonly a: number; readonly b: number } {
  const a = Math.max(0, Math.floor((scrollLeft - g.padL) / g.cw) - 2);
  const b = Math.min(g.maxBeat, Math.ceil((scrollLeft + viewW - g.padL) / g.cw) + 2);
  return { a, b };
}

/** The beat at the middle of the view. */
export const centreBeat = (g: StageGeom, scrollLeft: number, viewW: number): number => Math.round((scrollLeft + viewW / 2 - g.padL) / g.cw - 0.5);

/** The scroll position that centres beat `d` (fractional). */
export const scrollForBeat = (g: StageGeom, d: number, viewW: number): number => Math.max(0, g.padL + d * g.cw + g.cw / 2 - viewW / 2);

/** One edge, from the right side of a card's picture to the left side of the next: a horizontal-tangent bezier. */
export function edgePath(from: Box, to: Box): string {
  const x1 = from.x + from.w;
  const y1 = from.y + from.ph / 2;
  const x2 = to.x;
  const y2 = to.y + to.ph / 2;
  const dx = Math.max(24, (x2 - x1) * 0.5);
  const f = (n: number): string => n.toFixed(1);
  return `M${f(x1)} ${f(y1)}C${f(x1 + dx)} ${f(y1)} ${f(x2 - dx)} ${f(y2)} ${f(x2)} ${f(y2)}`;
}

export type RibbonGeom = {
  readonly w: number;
  readonly h: number;
  /** One beat's pitch, a sliver's width and height, the gap between slivers. */
  readonly pw: number;
  readonly sw: number;
  readonly th: number;
  readonly gap: number;
  readonly spineH: number;
  readonly voiceY: number;
  readonly voiceH: number;
  readonly midY: number;
};

export function ribbonGeom(w: number, h: number, beats: number, crowd: number): RibbonGeom {
  const pw = w / Math.max(1, beats);
  const voiceH = Math.max(16, Math.round(h * 0.15));
  const spineH = h - voiceH - 8;
  const gap = 2;
  const th = Math.max(4, Math.min(14, (spineH - 8 - (crowd - 1) * gap) / Math.max(1, crowd)));
  // A short game's beats are wide; its slivers stay pictures (16:9 at most), not bars.
  const sw = Math.min(Math.max(1.5, pw - (pw > 5 ? 1.2 : 0.6)), (th * 16) / 9);
  return { w, h, pw, sw, th, gap, spineH, voiceY: spineH + 8, voiceH, midY: spineH / 2 };
}

export const sliverX = (r: RibbonGeom, beat: number): number => beat * r.pw;
export const sliverY = (r: RibbonGeom, row: number, colLen: number): number => r.midY + (row - (colLen - 1) / 2) * (r.th + r.gap) - r.th / 2;
