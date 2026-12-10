// A CARD ON THE KEY COLOUR, KEYED TO ALPHA - the image seat draws one whole figure on a flat ground; the stage
// needs the figure alone. Grown from the film kit's two working keyers (the paper film's key.mjs and the wall
// film's prep.mts): the ground is MEASURED from the border ring, never assumed, because the seat's green is
// never exactly #00ff00 (measured on those films: a ring median a few levels off on every plate).
//
// THE ORDER IS THE ALGORITHM
//   1. the ground: the median of the outer ring, accepted when it is near the asked key;
//   2. alpha: the smaller of two reads - distance from the ground (the soft edge) and how key-coloured the
//      pixel is (a darker patch of ground, a drawn shadow, still goes);
//   3. spill: on the edge band only, the key's excess over the other channels is taken out. The inside keeps
//      its colour, so a lime prop survives - and a prop as green as the ground does not, which is the measured
//      collision (green eyes, a green prop on a green key): ask the seat for magenta and key with `#ff00ff`;
//   4. specks under 0.05% of the picture go;
//   5. a figure on the picture's edge is REFUSED: a card with a missing foot must not reach the kit;
//   6. trim to the figure with a 2 px margin.

import sharp from "sharp";

import { RepError } from "./types.ts";

export const KEY_COLOUR = "#00ff00";

/** How far the ring's median may sit from the asked key and still be that key (RGB distance; the off-greens the
 *  seat has drawn sit within ~60). Past it the picture was not drawn on the key at all. */
const GROUND_TOLERANCE = 110;
/** Distance from the ground where a pixel starts to show, and where it is solid. */
const EDGE_FROM = 40;
const EDGE_TO = 110;
/** Share of the ground's own key excess at which a pixel starts to go, and is gone (a shadow on the ground). */
const KEYED_FROM = 0.45;
const KEYED_TO = 0.8;
/** Alpha under this is nothing: a haze of 1-9 would widen the trimmed box by the ground's noise. */
const ALPHA_FLOOR = 10;
/** The band, in pixels from any not-solid pixel, where spill is taken out. */
const SPILL_BAND = 3;
const SPECK_SHARE = 0.0005;
const MARGIN = 2;

type Rgb = readonly [number, number, number];

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function parseKey(key: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(key.trim());
  if (m === null) throw new RepError(`"${key}" is not a key colour: write it as #00ff00 or #ff00ff.`);
  return [parseInt(m[1]!, 16), parseInt(m[2]!, 16), parseInt(m[3]!, 16)];
}

const hex = (c: Rgb): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** The median colour of the outer two-pixel ring. */
function ringMedian(data: Buffer, w: number, h: number): Rgb {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const take = (x: number, y: number): void => {
    const i = (y * w + x) * 4;
    r.push(data[i]!);
    g.push(data[i + 1]!);
    b.push(data[i + 2]!);
  };
  for (let x = 0; x < w; x++) for (const y of [0, 1, h - 2, h - 1]) take(x, y);
  for (let y = 2; y < h - 2; y++) for (const x of [0, 1, w - 2, w - 1]) take(x, y);
  const med = (a: number[]): number => a.sort((p, q) => p - q)[a.length >> 1]!;
  return [med(r), med(g), med(b)];
}

/** Pixels within `radius` (a square) of a marked pixel: two passes, rows then columns. */
function dilate(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const rows = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) last = x;
      if (x - last <= radius) rows[y * w + x] = 1;
    }
    last = Infinity;
    for (let x = w - 1; x >= 0; x--) {
      if (mask[y * w + x]) last = x;
      if (last - x <= radius) rows[y * w + x] = 1;
    }
  }
  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) {
    let last = -Infinity;
    for (let y = 0; y < h; y++) {
      if (rows[y * w + x]) last = y;
      if (y - last <= radius) out[y * w + x] = 1;
    }
    last = Infinity;
    for (let y = h - 1; y >= 0; y--) {
      if (rows[y * w + x]) last = y;
      if (last - y <= radius) out[y * w + x] = 1;
    }
  }
  return out;
}

/** Clears every connected piece (4-neighbour, any alpha) smaller than `min` pixels. */
function dropSpecks(data: Buffer, w: number, h: number, min: number): void {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || data[s * 4 + 3] === 0) continue;
    const piece: number[] = [];
    seen[s] = 1;
    stack.push(s);
    while (stack.length > 0) {
      const p = stack.pop()!;
      piece.push(p);
      const x = p % w;
      const y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && !seen[q] && data[q * 4 + 3] !== 0) {
          seen[q] = 1;
          stack.push(q);
        }
      }
    }
    if (piece.length < min) for (const p of piece) data[p * 4 + 3] = 0;
  }
}

/** A card drawn on the key colour, keyed to alpha, spill removed, trimmed to the figure. */
export async function keyCard(png: Buffer, o: { readonly key?: string } = {}): Promise<{ readonly png: Buffer; readonly width: number; readonly height: number }> {
  const asked = parseKey(o.key ?? KEY_COLOUR);
  // The key's channels are the ones it is bright in (green: g; magenta: r and b); the rest are what a figure
  // may be made of. A grey or a white has no such split and cannot be keyed by excess.
  const keyCh = [0, 1, 2].filter((c) => asked[c]! >= 128);
  const restCh = [0, 1, 2].filter((c) => asked[c]! < 128);
  if (keyCh.length === 0 || restCh.length === 0) throw new RepError(`${hex(asked)} cannot be a key colour: a key is bright in one or two channels and dark in the rest.`);

  let decoded: { data: Buffer; info: { width: number; height: number } };
  try {
    decoded = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  } catch (e) {
    throw new RepError(`the card could not be read as a picture: ${e instanceof Error ? e.message : String(e)}`);
  }
  const { data } = decoded;
  const w = decoded.info.width;
  const h = decoded.info.height;
  if (w < 8 || h < 8) throw new RepError(`a ${w}x${h} picture is too small to key.`);

  const ground = ringMedian(data, w, h);
  const off = Math.hypot(ground[0] - asked[0], ground[1] - asked[1], ground[2] - asked[2]);
  if (off > GROUND_TOLERANCE) throw new RepError(`the picture's border is ${hex(ground)}, not the key ${hex(asked)}: it was not drawn on the key colour.`);

  /** How much brighter the key's channels are than the rest: the ground's is large, a figure's is small or negative. */
  const excess = (r: number, g: number, b: number): number => {
    const c = [r, g, b];
    return Math.min(...keyCh.map((k) => c[k]!)) - Math.max(...restCh.map((k) => c[k]!));
  };
  const groundExcess = excess(ground[0], ground[1], ground[2]);

  const soft = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4]!;
    const g = data[i * 4 + 1]!;
    const b = data[i * 4 + 2]!;
    const far = smooth(EDGE_FROM, EDGE_TO, Math.hypot(r - ground[0], g - ground[1], b - ground[2]));
    const keyed = groundExcess > 0 ? 1 - smooth(KEYED_FROM, KEYED_TO, excess(r, g, b) / groundExcess) : 1;
    let a = Math.round(Math.min(far, keyed) * (data[i * 4 + 3]! / 255) * 255);
    if (a < ALPHA_FLOOR) a = 0;
    data[i * 4 + 3] = a;
    if (a < 255) soft[i] = 1;
  }

  const band = dilate(soft, w, h, SPILL_BAND);
  for (let i = 0; i < w * h; i++) {
    if (!band[i] || data[i * 4 + 3] === 0) continue;
    const over = excess(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    if (over > 0) for (const k of keyCh) data[i * 4 + k] = data[i * 4 + k]! - over;
  }

  dropSpecks(data, w, h, Math.ceil(w * h * SPECK_SHARE));

  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  const touched = { top: false, bottom: false, left: false, right: false };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3]!;
      if (a === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      // Solid pixels only: a faint rim on the last row is the ground's noise, a solid one is a cut limb.
      if (a > 127) {
        if (y === 0) touched.top = true;
        if (y === h - 1) touched.bottom = true;
        if (x === 0) touched.left = true;
        if (x === w - 1) touched.right = true;
      }
    }
  }
  if (x1 < 0) throw new RepError("the picture holds no figure: everything on it is the key colour.");
  const edges = (["top", "bottom", "left", "right"] as const).filter((e) => touched[e]);
  if (edges.length > 0) throw new RepError(`the figure is cut off at the ${edges.length === 1 ? `${edges[0]} edge` : `${edges.slice(0, -1).join(", ")} and ${edges.at(-1)} edges`}.`);

  const left = Math.max(0, x0 - MARGIN);
  const top = Math.max(0, y0 - MARGIN);
  const width = Math.min(w - 1, x1 + MARGIN) - left + 1;
  const height = Math.min(h - 1, y1 + MARGIN) - top + 1;
  const out = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).extract({ left, top, width, height }).png().toBuffer();
  return { png: out, width, height };
}
