// THE PART OF WEB AUDIO THE MIXER USES (spark game-engine WP-C), as a shape a browser's AudioContext fits and a test's fake
// can: the mixer is handed one and never makes its own. Methods, not function properties, so the browser's wider
// overloads are accepted.

export interface ParamLike {
  value: number;
  cancelScheduledValues(at: number): unknown;
  setValueCurveAtTime(curve: Float32Array<ArrayBuffer>, at: number, seconds: number): unknown;
}
export interface NodeLike {
  connect(to: NodeLike): unknown;
  disconnect(): void;
}
export interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}
export interface BufferLike {
  readonly duration: number;
  readonly length: number;
  readonly numberOfChannels: number;
}
export interface SourceLike extends NodeLike {
  buffer: BufferLike | null;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  start(at?: number): void;
  stop(at?: number): void;
  addEventListener(type: "ended", fn: () => void): void;
}
export interface ContextLike {
  readonly currentTime: number;
  /** `running`, `suspended`, `closed`, and Safari's `interrupted`. */
  readonly state: string;
  readonly destination: NodeLike;
  createGain(): GainLike;
  createBufferSource(): SourceLike;
  decodeAudioData(bytes: ArrayBuffer): Promise<BufferLike>;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  close(): Promise<void>;
  addEventListener(type: "statechange", fn: () => void): void;
}

/** The browser's own. Before a gesture it comes up suspended: the mixer's `locked`. */
export const browserContext = (): ContextLike => new AudioContext();
