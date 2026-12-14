// THE CUT, COMPILED — the derived cut as a document a render can read.
//
// `deriveTimeline` gives the Cut step what it DRAWS: lanes of clips, with the
// sync bench's offsets applied at draw time (`drawnStart`, offsets.ts). This
// gives a render what it READS: one deterministic JSON edit decision list
// (card frames-score-cut-B; registry media-generation/video-assembly
// #cut-compiled-from-source). Three rules, each the reason for a shape below:
//
//   PICTURE TILES THE CLOCK. One segment per scene, in order, so the segments
//   sum to `cut.totalS` by construction — a render that concatenates them
//   cannot come out a different length from the ruler the creator cut on. A
//   segment is a STILL (the frame's layers, snapshotted: plate, then the
//   visible elements and texts FrameCanvas composites over it) or a GAP with
//   the clip's own `why`. A gap carries no picture at all, so nothing
//   downstream can mistake a refused plate for a held one
//   (#gap-and-refusal-honesty).
//
//   AUDIO NAMES ITS SOURCE BY ID. A music segment is a sound-store take id
//   (the spot's pointer, ADR 2026-08-29-score-take-persistence option D) at
//   its dialled offset, or a gap. A take that is playing from a file dropped
//   into THIS browser session is a gap here, not a take: its `blob:` URL is
//   dead to every process but the tab that minted it, and a document that
//   carried it would compile to a render that silently loses the music. A
//   spoken line is a VOICE segment when its take's bytes are a kernel blob
//   (the explainer's vo clip carries `sha256:<digest>`, lib/cut/explainer.ts),
//   named by that digest - content-addressed, so the render reads exactly the
//   bytes the Voice part landed. Any other spoken line is a gap: a film's
//   lines are "written, not recorded" (deriveTimeline), and a take held
//   without bytes (a dry stand-in with no blob) has nothing to play.
//
//   THE GATE RECORD TRAVELS WITH IT. `finish` is `finishLine(cut, offsets)` at
//   compile time, so an animatic exported with holes says which holes, after
//   the browser that knew is closed (review-iteration-loops
//   #gate-record-outlives-the-media).
//
// PURE AND DETERMINISTIC: same inputs, same bytes. `cutDocumentJson` sorts keys
// at every depth and `cutDocumentHash` is over that form, so two compiles of
// one cut are equal however their inputs' keys were ordered, and a version of
// a cut is a document you can diff.
//
// SERVER-SAFE BY ITS IMPORTS. lib/cutExport.ts hashes the document it renders
// with this module's own `cutDocumentHash`, so nothing here may pull in a
// browser module (lib/sound/client → lib/imagingClient is "use client"). That
// is why a session take is recognised by the URL the BROWSER minted for it
// (`blob:`/`data:`) rather than by comparing against `takeFileUrl`.

import type { FrameElement, FrameText } from "@/lib/frames/frames";

import type { CutClip, CutOrigin, DerivedCut } from "@/lib/cut/deriveTimeline";
import { finishLine, type FinishCheck } from "@/lib/cut/finishLine";
import { drawnStart, offsetFrom, type Offsets } from "@/lib/cut/offsets";

export const CUT_DOCUMENT_VERSION = 1;

/** What a still composites, in FrameCanvas's order: plate, marks, words. */
export interface LayerSnapshot {
  /** The plate's `src` as the frame holds it: a data: URL or a public path - or,
   *  for an explainer's strip card, its image's kernel blob as `sha256:<digest>`. */
  plate: string;
  elements: FrameElement[];
  texts: FrameText[];
}

interface SegmentBase {
  /** The frame (picture unit) this segment stands for. */
  unitRef: string;
  label: string;
  startS: number;
  durS: number;
}

export type PictureSegment =
  | (SegmentBase & { kind: "still"; layers: LayerSnapshot })
  | (SegmentBase & { kind: "gap"; why: string });

interface AudioBase {
  lane: "music" | "voice";
  /** The clip on the Cut's ruler — the key the sync bench's offsets use. */
  clipId: string;
  /** The cue (music) or frame (voice) the clip stands for. */
  ref: string;
  label: string;
  /** Where it plays: its mark plus the dialled drift, to the millisecond. */
  startS: number;
  durS: number;
  offsetMs: number;
}

export type AudioSegment =
  /** Music: a sound-store take, by id. */
  | (AudioBase & { kind: "take"; takeId: string })
  /** Voice: a narration take's bytes in the kernel blob store, by digest. */
  | (AudioBase & { kind: "voice"; sha256: string })
  | (AudioBase & { kind: "gap"; why: string });

export interface CutDocument {
  v: typeof CUT_DOCUMENT_VERSION;
  origin: CutOrigin;
  totalS: number;
  targetS: number | null;
  picture: PictureSegment[];
  audio: AudioSegment[];
  finish: FinishCheck[];
}

const ms = (s: number) => Math.round(s * 1000) / 1000;

/** A URL only the tab that minted it can read: a file dropped into this
 *  session (useCut's SessionTake). deriveTimeline lets one override the spot's
 *  stored take, because it is what is playing now. */
const browserOnly = (src: string) => /^(blob|data):/i.test(src);

/** A kernel blob's content address as a clip spells it (explainer.ts `src`). */
const BLOB_SRC = /^sha256:([0-9a-f]{64})$/;

function picture(cut: DerivedCut): PictureSegment[] {
  const byRef = new Map(cut.clips.filter((c) => c.track === "video").map((c) => [c.ref, c]));
  return cut.scenes.map((sc) => {
    const base: SegmentBase = { unitRef: sc.id, label: sc.label, startS: sc.startS, durS: sc.durS };
    const clip = byRef.get(sc.id);
    const frame = cut.frames[sc.id];
    if (clip && clip.status !== "missing" && clip.src && frame) {
      return {
        ...base,
        kind: "still",
        layers: {
          plate: clip.src,
          elements: frame.elements.filter((e) => !e.hidden).map((e) => ({ ...e })),
          texts: frame.texts.filter((t) => !t.hidden).map((t) => ({ ...t })),
        },
      };
    }
    // An explainer's strip card (lib/cut/explainer.ts) has no frame: its
    // rendered image IS the whole picture, held as a kernel blob, so it is a
    // still with no marks or words over it. Only a content address qualifies -
    // a frameless clip with any other src is the fixture's, and stays a gap.
    if (clip && clip.status !== "missing" && clip.src && !frame && BLOB_SRC.test(clip.src)) {
      return { ...base, kind: "still", layers: { plate: clip.src, elements: [], texts: [] } };
    }
    // The fixture's scenes have a gradient and no frame; a project's scene
    // without a held plate has the clip's reason. Either way, no picture. A
    // project scene with no frame is a strip card drawn with no image in hand
    // (a film's every scene has its frame: deriveTimeline builds both from one
    // unit list), and says so in the card's terms.
    const frameless = cut.origin === "fixture" ? "no frame behind this scene" : "card has no rendered image";
    return { ...base, kind: "gap", why: clip?.why ?? (frame ? "no plate" : frameless) };
  });
}

function audioOf(c: CutClip, offsets: Offsets, takes: Readonly<Record<string, string>>): AudioSegment {
  const offsetMs = offsetFrom(offsets, c);
  const base: AudioBase = {
    lane: c.track === "vo" ? "voice" : "music",
    clipId: c.id,
    ref: c.ref,
    label: c.label,
    startS: ms(drawnStart(offsets, c)),
    durS: c.durS,
    offsetMs,
  };
  if (c.status === "missing" || !c.src) return { ...base, kind: "gap", why: c.why ?? "no take in hand" };
  const blob = c.track === "vo" ? BLOB_SRC.exec(c.src) : null;
  if (blob) return { ...base, kind: "voice", sha256: blob[1] };
  const takeId = c.track === "music" ? takes[c.ref] : undefined;
  if (takeId && !browserOnly(c.src)) return { ...base, kind: "take", takeId };
  return { ...base, kind: "gap", why: "session file, not in the sound store" };
}

/**
 * Compile a derived cut.
 *
 * @param offsets the sync bench's dialled drift, by clip id (the Cut's own record)
 * @param takes   cue id → the sound-store take id its spot points at
 *                (`ScoreSpot.activeTakeId`); a pointer for a cue this cut does
 *                not hold is ignored
 */
export function compileCut(cut: DerivedCut, offsets: Offsets, takes: Readonly<Record<string, string>>): CutDocument {
  const audio = cut.clips
    .filter((c) => c.track === "music" || c.track === "vo")
    .map((c) => audioOf(c, offsets, takes))
    // Lane, then time, then clip id: an order that depends on nothing but the
    // segments themselves.
    .sort((a, b) => (a.lane === b.lane ? a.startS - b.startS || (a.clipId < b.clipId ? -1 : 1) : a.lane === "music" ? -1 : 1));
  return {
    v: CUT_DOCUMENT_VERSION,
    origin: cut.origin,
    totalS: cut.totalS,
    targetS: cut.targetS,
    picture: picture(cut),
    audio,
    finish: finishLine(cut, offsets),
  };
}

/** The spots' pointers, in the shape `compileCut` takes. */
export function takePointers(spots: readonly { id: string; activeTakeId?: string }[] | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of spots ?? []) if (s.activeTakeId) out[s.id] = s.activeTakeId;
  return out;
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = canonical(x);
    }
    return out;
  }
  return v;
}

/** Any value's one serialisation: keys sorted at every depth, undefined dropped. */
export function canonicalJson(v: unknown): string {
  return JSON.stringify(canonical(v));
}

/** The document's one serialisation: keys sorted at every depth. */
export function cutDocumentJson(doc: CutDocument): string {
  return canonicalJson(doc);
}

/** Two FNV-1a lanes over the canonical form, 64 bits of hex. An identity for
 *  diffing and for the sidecar, not a security boundary: it has to run in the
 *  browser and in Node, synchronously, with no dependency. */
export function cutDocumentHash(doc: CutDocument): string {
  return textHash(cutDocumentJson(doc));
}

/** The same two lanes over any text (lib/cut/credentials.ts digests its JSON with it). */
export function textHash(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return hex(a) + hex(b);
}
