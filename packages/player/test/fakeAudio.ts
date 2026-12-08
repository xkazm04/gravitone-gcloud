import type { BufferLike, ContextLike, GainLike, NodeLike, ParamLike, SourceLike } from "../src/audio/context.ts";

// A WEB AUDIO THAT MAKES NO SOUND: it keeps the graph, the automation and a clock the test moves. It holds to the rules a
// browser would refuse a call by - a curve laid over another throws, a source starts once - and sources end when the clock
// passes their end. It proves which calls were made and what they add up to; nobody hears anything here.

type Curve = { readonly values: Float32Array; readonly at: number; readonly seconds: number };

class FakeNode implements NodeLike {
  to: NodeLike | undefined;
  connect(to: NodeLike): unknown {
    this.to = to;
    return to;
  }
  disconnect(): void {
    this.to = undefined;
  }
}

class FakeParam implements ParamLike {
  value = 1;
  curves: Curve[] = [];
  private readonly ctx: FakeContext;
  constructor(ctx: FakeContext) {
    this.ctx = ctx;
  }
  cancelScheduledValues(at: number): void {
    this.curves = this.curves.filter((c) => c.at + c.seconds <= at && c.at < at);
  }
  setValueCurveAtTime(values: Float32Array<ArrayBuffer>, at: number, seconds: number): void {
    if (this.curves.some((c) => at < c.at + c.seconds && c.at < at + seconds)) throw new Error("NotSupportedError: a curve overlaps another");
    this.curves.push({ values, at, seconds });
  }
  /** The value heard now. */
  get heard(): number {
    const c = this.curves.findLast((x) => x.at <= this.ctx.currentTime);
    if (c === undefined) return this.value;
    const x = Math.min(1, (this.ctx.currentTime - c.at) / c.seconds) * (c.values.length - 1);
    const a = c.values[Math.floor(x)] ?? 0;
    const b = c.values[Math.ceil(x)] ?? a;
    return a + (b - a) * (x - Math.floor(x));
  }
}

export class FakeGain extends FakeNode implements GainLike {
  readonly gain: FakeParam;
  constructor(ctx: FakeContext) {
    super();
    this.gain = new FakeParam(ctx);
  }
}

export class FakeSource extends FakeNode implements SourceLike {
  buffer: FakeBuffer | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  startedAt: number | undefined;
  stopAt = Infinity;
  over = false;
  private readonly fns: (() => void)[] = [];
  start(at = 0): void {
    if (this.startedAt !== undefined) throw new Error("InvalidStateError: started twice");
    this.startedAt = at;
  }
  stop(at = 0): void {
    if (this.startedAt === undefined) throw new Error("InvalidStateError: stopped before it started");
    this.stopAt = at;
  }
  addEventListener(_type: "ended", fn: () => void): void {
    this.fns.push(fn);
  }
  endBy(now: number): void {
    if (this.over || this.startedAt === undefined) return;
    if (now < Math.min(this.stopAt, this.loop ? Infinity : this.startedAt + (this.buffer?.duration ?? 0))) return;
    this.over = true;
    for (const f of this.fns) f();
  }
}

export type FakeBuffer = BufferLike & { readonly name: string };

export class FakeContext implements ContextLike {
  currentTime = 0;
  state = "suspended";
  readonly destination = new FakeNode();
  readonly gains: FakeGain[] = [];
  readonly sources: FakeSource[] = [];
  /** The browser lets sound start: a press was made. */
  gesture = false;
  private readonly fns: (() => void)[] = [];

  createGain(): FakeGain {
    const g = new FakeGain(this);
    this.gains.push(g);
    return g;
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  /** The bytes are a name and a length, `name:seconds`; anything else does not decode. */
  decodeAudioData(bytes: ArrayBuffer): Promise<FakeBuffer> {
    const [name = "", s] = new TextDecoder().decode(bytes).split(":");
    const duration = Number(s);
    if (!(duration > 0)) return Promise.reject(new Error("EncodingError: unable to decode audio data"));
    return Promise.resolve({ name, duration, length: duration * 100, numberOfChannels: 1 });
  }
  /** As a browser's: the answer, and the state with it, come later. */
  async resume(): Promise<void> {
    await Promise.resolve();
    if (!this.gesture) throw new Error("NotAllowedError: play() needs a gesture");
    return this.become("running");
  }
  suspend(): Promise<void> {
    return this.become("suspended");
  }
  close(): Promise<void> {
    return this.become("closed");
  }
  addEventListener(_type: "statechange", fn: () => void): void {
    this.fns.push(fn);
  }
  private become(state: string): Promise<void> {
    this.state = state;
    for (const f of this.fns) f();
    return Promise.resolve();
  }

  /** Time passes, if the context runs. */
  pass(seconds: number): void {
    if (this.state !== "running") return;
    this.currentTime += seconds;
    for (const s of [...this.sources]) s.endBy(this.currentTime);
  }
  /** The sources sounding now, by name. */
  get on(): readonly string[] {
    return this.sources.filter((s) => s.startedAt !== undefined && !s.over).map((s) => s.buffer?.name ?? "?");
  }
  /** The newest source of a name. */
  named(name: string): FakeSource {
    const s = this.sources.findLast((x) => x.buffer?.name === name);
    if (s === undefined) throw new Error(`${name} was never put on`);
    return s;
  }
  /** The gains from a source to the way out, in order. */
  chain(s: FakeSource): readonly number[] {
    const out: number[] = [];
    let at = s.to;
    while (at instanceof FakeGain) {
      out.push(at.gain.heard);
      at = at.to;
    }
    if (at !== this.destination) throw new Error("the chain does not reach the way out");
    return out;
  }
}

/** Every promise under way has landed. */
export const settled = (): Promise<void> => new Promise((r) => setImmediate(r));
