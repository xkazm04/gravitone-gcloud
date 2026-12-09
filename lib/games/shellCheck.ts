// WHAT IS MEASURED ON A DRAWN MENU (spark game-engine WP-B3), pure: pixels in, numbers out, and the findings they make. The
// browser that draws the pages is pipeline/game-shell; nothing here knows of it.
//
// TEXT IS READ FROM THE RENDER, not from computed colours: a menu writes over the game's own pictures, under masks, shadows
// and whatever else a stylesheet lays over it. The same words are photographed three times - as drawn (`a`), with their
// fill taken out (`b`: the pixels behind them), and filled with a key colour (`k`). Where k differs from b is where ink
// lands, whatever its colour, so "is it painted" and "does it read" are two separate answers.

/** Opaque RGB, row by row. `there` is 0 where the picture had nothing to give (off the glass); absent = all of it is. */
export type Pixels = { readonly width: number; readonly height: number; readonly data: Uint8Array; readonly there?: Uint8Array };
export type Rect = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
/** A character: where it stands in the shot and how much ink its face gives it, in the shot's pixels. */
export type Glyph = { readonly c: string; readonly box: Rect; readonly ink: number };

/** What a menu is held to. `painted` is the share of a character's ink that must be there, `apart` the contrast of what
 *  tells the item in hand from the rest, and its area is `edge` pixels along the item's short side; `over` is the ink other words may lay on a character, as a share of its own. */
export const FLOOR = { type: 12, contrast: 4.5, touch: 44, painted: 0.6, apart: 3, edge: 2, grown: 0.1, over: 0.25 } as const;

const LIN = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const lum = (r: number, g: number, b: number): number => 0.2126 * (LIN[byte(r)] ?? 0) + 0.7152 * (LIN[byte(g)] ?? 0) + 0.0722 * (LIN[byte(b)] ?? 0);
const ratio = (x: number, y: number): number => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
const at = (p: Pixels, i: number): number => p.data[i] ?? 0;
const lumAt = (p: Pixels, i: number): number => lum(at(p, i), at(p, i + 1), at(p, i + 2));

export type Ink = {
  readonly painted: { readonly c: string; readonly share: number };
  readonly contrast?: { readonly c: string; readonly ratio: number };
  /** The character most written over by other words: their ink in its box as a share of its own. */
  readonly written?: { readonly c: string; readonly share: number };
};

/** How much of a pixel some ink covers, 0 to 1. Asked pixel by pixel: the words are a small part of the photograph. */
export type Cover = (pixel: number) => number;

/** How far a pixel went from what is behind it towards the key colour. */
export const coverage =
  (b: Pixels, k: Pixels, key: readonly [number, number, number]): Cover =>
  (p) => {
    let dot = 0;
    let len = 0;
    for (let ch = 0; ch < 3; ch += 1) {
      const way = (key[ch] ?? 0) - at(b, p * 3 + ch);
      dot += (at(k, p * 3 + ch) - at(b, p * 3 + ch)) * way;
      len += way * way;
    }
    // A ground that is the key colour itself says nothing here: the caller takes the other key's answer.
    return len < 2500 ? 0 : Math.max(0, Math.min(1, dot / len));
  };
export const either =
  (x: Cover, y: Cover): Cover =>
  (p) =>
    Math.max(x(p), y(p));

/** The worst character of a run of words: the one with the least of its ink there, and of those that are there the one that
 *  reads worst against what is behind it. `others` is the ink of every other word on the page. */
export function readInk(a: Pixels, b: Pixels, cover: Cover, glyphs: readonly Glyph[], others?: Cover): Ink | undefined {
  const real = glyphs.filter((g) => g.ink >= 2);
  if (real.length === 0) return undefined;
  const inked = real.map((g) => ({ g, spots: within(a, g).flatMap((p) => { const c = cover(p); return c < 0.02 ? [] : [{ p, c }]; }) }));
  // Under an opacity the key covers less of every pixel: full cover is the most there is anywhere in the words, but for the
  // odd pixel.
  const steps = new Uint32Array(101);
  let total = 0;
  for (const s of inked.flatMap((x) => x.spots)) {
    const i = Math.round(s.c * 100);
    steps[i] = (steps[i] ?? 0) + 1;
    total += 1;
  }
  let top = 100;
  let above = steps[top] ?? 0;
  while (top > 0 && above <= total / 1000) {
    top -= 1;
    above += steps[top] ?? 0;
  }
  const full = top / 100;
  if (full < 0.06) return { painted: { c: real[0]?.c ?? "", share: 0 } };
  const shares = inked.map(({ g, spots }) => spots.reduce((sum, s) => sum + s.c, 0) / full / g.ink);
  const least = shares.reduce((worst, s, i) => (s < (shares[worst] ?? 0) ? i : worst), 0);
  // Beside a cut the last character stands on the edge that cut it, and where one is missing others may stand: both are the
  // cut's doing, so the words are judged where they are whole.
  const whole = (i: number): boolean => [i - 1, i, i + 1].every((k) => (shares[k] ?? 1) >= FLOOR.painted);
  let contrast: { c: string; ratio: number } | undefined;
  let written: { c: string; share: number } | undefined;
  for (const [i, { g, spots }] of inked.entries()) {
    if (!whole(i)) continue;
    const core = spots.filter((s) => s.c / full >= 0.5);
    // A hairline at a small size covers no pixel by half: its best ones stand for it.
    const used = core.length >= 3 ? core : [...spots].sort((x, y) => y.c - x.c).slice(0, 4);
    const r = median(used.map((s) => againstBehind(a, b, s.p * 3, Math.max(0.2, Math.min(1, s.c / full)))));
    if (contrast === undefined || r < contrast.ratio) contrast = { c: g.c, ratio: r };
    const over = others === undefined ? 0 : inside(a, g.box, 0).reduce((sum, p) => sum + others(p), 0) / g.ink;
    if (over > (written?.share ?? 0)) written = { c: g.c, share: over };
  }
  return { painted: { c: inked[least]?.g.c ?? "", share: shares[least] ?? 0 }, ...(contrast === undefined ? {} : { contrast }), ...(written === undefined ? {} : { written }) };
}
/** The ink's own colour, with the edge's mixing taken out, against the pixel behind it. */
function againstBehind(a: Pixels, b: Pixels, i: number, cover: number): number {
  const ink = (ch: number): number => at(b, i + ch) + (at(a, i + ch) - at(b, i + ch)) / cover;
  return ratio(lum(ink(0), ink(1), ink(2)), lumAt(b, i));
}
const median = (xs: readonly number[]): number => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] ?? 0;

/** The pixels a character may ink: its box and a little round it, for faces that lean out of theirs. */
const within = (p: Pixels, g: Glyph): readonly number[] => inside(p, g.box, 1 + 0.12 * Math.min(g.box.width, g.box.height));
function inside(p: Pixels, box: Rect, more: number): readonly number[] {
  const [x0, x1] = [Math.max(0, Math.floor(box.left - more)), Math.min(p.width, Math.ceil(box.left + box.width + more))];
  const [y0, y1] = [Math.max(0, Math.floor(box.top - more)), Math.min(p.height, Math.ceil(box.top + box.height + more))];
  const out: number[] = [];
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) out.push(y * p.width + x);
  return out;
}

/** How many pixels of `x` stand apart from every pixel of `y` near the same place, at FLOOR.apart. Nearness is one pixel each
 *  way, so the same words half a pixel over are the same words. */
export function apart(x: Pixels, y: Pixels): number {
  const [w, h] = [Math.min(x.width, y.width), Math.min(x.height, y.height)];
  let n = 0;
  for (let r = 0; r < h; r += 1) {
    for (let c = 0; c < w; c += 1) {
      if (x.there?.[r * x.width + c] === 0 || y.there?.[r * y.width + c] === 0) continue;
      const mine = lumAt(x, (r * x.width + c) * 3);
      let near = Number.POSITIVE_INFINITY;
      for (let dr = -1; dr <= 1 && near >= FLOOR.apart; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const [rr, cc] = [r + dr, c + dc];
          if (rr < 0 || cc < 0 || rr >= h || cc >= w || y.there?.[rr * y.width + cc] === 0) continue;
          near = Math.min(near, ratio(mine, lumAt(y, (rr * y.width + cc) * 3)));
        }
      }
      if (near >= FLOOR.apart) n += 1;
    }
  }
  return n;
}

/* ── findings ────────────────────────────────────────────────────────────── */

export const KINDS = ["reach", "back", "glass", "touch", "covered", "unpainted", "overprint", "type", "contrast", "in-hand", "sideways", "motion"] as const;
export type Kind = (typeof KINDS)[number];
export type View = { readonly page: string; readonly device: string; readonly size: number };
/** `value` against `floor`, both in `unit`; `worse` says which way is worse. */
export type Finding = View & { readonly kind: Kind; readonly element: string; readonly say: string; readonly value: number; readonly worse: "less" | "more"; readonly box?: Rect };
export type Found = Finding & { readonly times: number };

/** One row per kind, view and part, with its worst case and how many items share it. */
export function grouped(all: readonly Finding[]): readonly Found[] {
  const rows = new Map<string, Found>();
  for (const f of all) {
    const id = [f.kind, f.page, f.device, f.size, partOf(f.element)].join(" ");
    const was = rows.get(id);
    const worse = was === undefined || (f.worse === "less" ? f.value < was.value : f.value > was.value);
    rows.set(id, { ...(worse ? f : was), times: (was?.times ?? 0) + 1 });
  }
  return [...rows.values()];
}
/** `.label "Continue"` is the part `.label`. */
const partOf = (element: string): string => element.split(" \"")[0] ?? element;

export const viewName = (v: View): string => `${v.page}-${v.device}${v.size === 1 ? "" : `-text${v.size}`}`;
export const lineOf = (f: Found): string => `${f.kind.padEnd(9)} ${viewName(f).padEnd(22)} ${f.element}: ${f.say}${f.times > 1 ? ` (worst of ${f.times})` : ""}`;
