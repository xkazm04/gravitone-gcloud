// THE RIBBON'S HEAT STRIP (tiger S3): under the voice track, per beat, how much of that beat's dialogue random plays hear -
// the characters heard per play over the characters written there. A beat with no line shows its likeliest screen's share
// instead. Painted from ./ribbonPaint.ts's palette, so every colour is a token: the cyan mark is as tall as the share, from a floor alpha
// that still holds 3:1 on the ribbon's ink, and a beat no play reaches keeps a muted tick, never a hole. It lives apart from
// ./ribbonPaint.ts because only the lazily loaded ./ReachStrip.tsx paints it.
import type { RibbonGeom } from "./geometry.ts";
import type { RoomModel } from "./model.ts";
import type { Palette } from "./ribbonPaint.ts";

type ScreenReach = { readonly screenId: string; readonly share: number; readonly heard: number; readonly chars: number };

/** Per beat, 0..1: heard over written characters, or the likeliest screen's share where nothing is written. */
export function beatHeat(m: RoomModel, screens: readonly ScreenReach[]): readonly number[] {
  const by = new Map(screens.map((s) => [s.screenId, s]));
  return m.cols.map((ids) => {
    let written = 0;
    let heard = 0;
    let top = 0;
    for (const id of ids) {
      const s = by.get(id);
      if (s === undefined) continue;
      heard += s.heard;
      written += s.chars;
      top = Math.max(top, s.share);
    }
    return written > 0 ? Math.min(1, heard / written) : top;
  });
}

/** The floor a reached beat's mark starts from: below it the cyan stops reading against the ink. */
const FLOOR = 0.55;

export function paintReach(ctx: CanvasRenderingContext2D, r: Pick<RibbonGeom, "w" | "pw" | "sw">, h: number, heat: readonly number[], pal: Palette): void {
  ctx.clearRect(0, 0, r.w, h);
  heat.forEach((v, d) => {
    const x = d * r.pw;
    if (v <= 0) {
      ctx.fillStyle = pal("muted", 0.6);
      ctx.fillRect(x, h - 1, r.sw, 1);
      return;
    }
    ctx.fillStyle = pal("cyan", FLOOR + (1 - FLOOR) * v);
    const bar = Math.max(2, Math.round(h * v));
    ctx.fillRect(x, h - bar, r.sw, bar);
  });
}
