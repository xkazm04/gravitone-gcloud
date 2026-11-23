// THE FRAME - one draw of the canvas: the lanes at every level, the continent's rows crossfading into the world's lanes
// on the zoom (./lanes.ts). Answers the frame's hit boxes, which ./hit.ts tests.

import { levelOf } from "../tables.ts";
import { smooth, SRC_X } from "../scene/geo.ts";
import type { CanvasStore } from "../store.ts";
import type { Palette } from "../tokens.ts";
import { toW } from "./camera.ts";
import { drawLanes } from "./lanes.ts";
import { Z, type Frame } from "./prims.ts";
import { hoverOf, type Hot } from "./state.ts";

export function draw(st: CanvasStore, ctx: CanvasRenderingContext2D, pal: Palette, now: number): Hot[] {
  const { W, H, dpr, cam } = st.ui;
  const z = cam.z;
  const s = st.scene;
  const WORLD = s.world;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = pal.c.ink;
  ctx.fillRect(0, 0, W, H);
  const [vx0, vy0] = toW(st, 0, 0);
  const [vx1, vy1] = toW(st, W, H);
  const kBlock = smooth(z, 1.25, 1.75);
  const f: Frame = {
    st, s, ctx, pal, now, z, L: levelOf(z), W, H,
    vis: (x0, y0, x1, y1) => x1 > vx0 && x0 < vx1 && y1 > vy0 && y0 < vy1,
    view: { x0: vx0, y0: vy0, x1: vx1, y1: vy1 },
    revealX: SRC_X + (WORLD.x1 + 200 - SRC_X) * st.ui.reveal,
    kBlock,
    kCard: smooth(z, 3.4, 4.4),
    kCircle: 1 - kBlock,
    kCont: 1 - smooth(z, Z.basin * 0.85, Z.basin * 1.05),
    hover: hoverOf(st),
    boxes: [],
    hot: [],
  };

  drawLanes(f);
  return f.hot;
}
