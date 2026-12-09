import { errorMessage } from "@gt/domain/errors";

import type { MediaKind, MediaResolver } from "../media.ts";
import type { BufferLike, ContextLike } from "./context.ts";

// BYTES INTO SOUND (spark game-engine WP-C): fetched once, decoded once, and the least recently used let go past a limit - a
// decoded minute of stereo is about 23 MB, so a long game cannot keep them all.
//
// A sound that will not come is told apart by where it stopped. `absent` (its bytes are not in this build) and `load` (the
// fetch failed) are tried again the next time it is asked for; `decode` is the file's own fault and is not.

export type SoundKind = Extract<MediaKind, "voice" | "track">;
export type SoundProblem = { readonly blobSha: string; readonly kind: SoundKind; readonly stage: "absent" | "load" | "decode"; readonly message: string };
export type Loaded = { readonly buffer: BufferLike } | { readonly problem: SoundProblem };
/** The bytes at an address; rejects when they do not come. */
export type FetchBytes = (url: string) => Promise<ArrayBuffer>;

export const fetchBytes: FetchBytes = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`.trim());
  return r.arrayBuffer();
};

const sizeOf = (b: BufferLike): number => b.length * b.numberOfChannels * 4;

export class Sounds {
  private readonly ctx: Pick<ContextLike, "decodeAudioData">;
  private readonly media: MediaResolver;
  private readonly bytes: FetchBytes;
  private readonly limit: number;
  /** In order of use, the oldest first. */
  private readonly held = new Map<string, { readonly loaded: Promise<Loaded>; size: number }>();

  constructor(ctx: Pick<ContextLike, "decodeAudioData">, media: MediaResolver, bytes: FetchBytes, limit: number) {
    this.ctx = ctx;
    this.media = media;
    this.bytes = bytes;
    this.limit = limit;
  }

  /** Never rejects: a sound that will not come is an answer. */
  get(blobSha: string, kind: SoundKind): Promise<Loaded> {
    const had = this.held.get(blobSha);
    if (had !== undefined) {
      this.held.delete(blobSha);
      this.held.set(blobSha, had);
      return had.loaded;
    }
    const entry = { loaded: this.load(blobSha, kind), size: 0 };
    this.held.set(blobSha, entry);
    return entry.loaded.then((l) => {
      if ("buffer" in l) {
        entry.size = sizeOf(l.buffer);
        this.trim();
      } else if (l.problem.stage !== "decode" && this.held.get(blobSha) === entry) this.held.delete(blobSha);
      return l;
    });
  }

  private async load(blobSha: string, kind: SoundKind): Promise<Loaded> {
    const failed = (stage: SoundProblem["stage"], message: string): Loaded => ({ problem: { blobSha, kind, stage, message } });
    const url = this.media(blobSha, kind);
    if (url === undefined) return failed("absent", "no address for its bytes");
    let raw: ArrayBuffer;
    try {
      raw = await this.bytes(url);
    } catch (e) {
      return failed("load", errorMessage(e));
    }
    try {
      return { buffer: await this.ctx.decodeAudioData(raw) };
    } catch (e) {
      return failed("decode", errorMessage(e));
    }
  }

  /** What plays keeps its own hold on its buffer, so letting go here never stops a sound. */
  private trim(): void {
    let total = 0;
    for (const e of this.held.values()) total += e.size;
    for (const [sha, e] of this.held) {
      if (total <= this.limit) return;
      if (e.size === 0) continue;
      this.held.delete(sha);
      total -= e.size;
    }
  }
}
