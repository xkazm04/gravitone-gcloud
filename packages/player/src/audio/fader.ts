import type { ContextLike, ParamLike } from "./context.ts";

// ONE GAIN, MOVED WITHOUT A CLICK (spark game-engine WP-C). A browser forgets where an automation stood the moment it is
// cancelled, and refuses a curve laid over another, so a fade interrupted half way has to know its own value: it is worked
// out here from the clock, and the next curve starts from it.
//
// `power` moves along a quarter sine: at any moment of a crossfade the two gains' squares add to 1, so two unlike tracks
// hold one loudness. It moves the ANGLE, so a fade turned back half way retraces its own path.

export type Shape = "linear" | "power";
const POINTS = 33;
const unit = (x: number): number => Math.min(1, Math.max(0, x));

function between(shape: Shape, from: number, to: number, x: number): number {
  if (shape === "linear") return from + (to - from) * x;
  const a = Math.asin(unit(from));
  return Math.sin(a + (Math.asin(unit(to)) - a) * x);
}

export class Fader {
  private readonly ctx: Pick<ContextLike, "currentTime">;
  private readonly param: ParamLike;
  private readonly shape: Shape;
  /** What 1 is worth: a track's own gain. */
  private readonly scale: number;
  private from: number;
  private to: number;
  private at = 0;
  private seconds = 0;

  constructor(ctx: Pick<ContextLike, "currentTime">, param: ParamLike, start: number, shape: Shape = "linear", scale = 1) {
    this.ctx = ctx;
    this.param = param;
    this.shape = shape;
    this.scale = scale;
    this.from = start;
    this.to = start;
    param.value = start * scale;
  }

  /** Where the gain stands now, before its scale. */
  now(): number {
    const x = this.seconds === 0 ? 1 : unit((this.ctx.currentTime - this.at) / this.seconds);
    return between(this.shape, this.from, this.to, x);
  }

  /** On to `to` from wherever it stands. Already there or on its way: the move under way is left alone, and `false`. */
  go(to: number, seconds: number): boolean {
    if (to === this.to) return false;
    const from = this.now();
    const at = this.ctx.currentTime;
    const curve = new Float32Array(POINTS);
    for (let i = 0; i < POINTS; i += 1) curve[i] = between(this.shape, from, to, i / (POINTS - 1)) * this.scale;
    this.param.cancelScheduledValues(at);
    this.param.setValueCurveAtTime(curve, at, seconds);
    this.from = from;
    this.to = to;
    this.at = at;
    this.seconds = seconds;
    return true;
  }
}
