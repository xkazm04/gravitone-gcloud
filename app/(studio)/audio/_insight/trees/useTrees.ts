"use client";

// SONG TREES, THE OUTLINE'S STATE - the served view with the person's acts laid over it, optimistic over the
// store (spark rubric-song-trees WP2). Every change re-places through ./place.ts, so a score that lifts a
// branch moves it at once.
//
// A SCORE is RubricDesk's rule (../Rubric.tsx): a step lights at once and its dimension is busy until the
// store answers; refused, the step goes back and the store's sentence stays until the next success; one
// track's writes chain (`chainOn`), so two fast keys on one track cannot race each other out of it.
//
// A MATCH, A NEW TREE, A SEND-BACK is an op over the served view (./edits.ts): drawn at once, dropped when
// refused. On the real side a success re-reads the page (`onChanged`: router.refresh), and an op the new
// view already holds leaves the list; the fixture side's acts echo, so its ops stay for the life of the page.
import { useMemo, useRef, useState } from "react";

import type { TrackHow as WireHow, TrackKey as WireKey } from "@gt/domain/songTree";
import type { Ratings } from "@gt/ui/components/audio/rubric.ts";

import type { ActionResult } from "../../../../_server/actionCore.ts";
import { settled } from "../../_hunt/settled.ts";
import type { matchSongTrack, newSongTreeAct, scoreSongTrack, unmatchSongTrack } from "../acts.ts";
import { chainOn } from "../Rubric.tsx";
import { editsOf, newSongId, refusalOf, type How, type TreeOp } from "./edits.ts";
import { place } from "./place.ts";
import type { Placed, SongTreeView, TrackKey } from "./view.ts";

export type TreesActs = {
  readonly match: typeof matchSongTrack;
  readonly newTree: typeof newSongTreeAct;
  readonly unmatch: typeof unmatchSongTrack;
  readonly score: typeof scoreSongTrack;
};

export type TreesState = {
  readonly placed: Placed;
  /** Per track, the dimensions whose write is in flight. */
  readonly busy: ReadonlyMap<TrackKey, readonly string[]>;
  /** The store's sentence for the last refused act; cleared by the next success. */
  readonly refusal: string | null;
  /** Score one dimension of a track; null clears it. */
  readonly score: (key: TrackKey, dim: string, value: number | null) => void;
  /** Put a loose track (or move a placed, non-root one) under `parent` in `song`; the song it landed in, or null when refused. */
  readonly match: (key: TrackKey, song: string, parent: TrackKey, how: How) => Promise<string | null>;
  /** Start a new song rooted at this track; the new song's id, or null when refused. */
  readonly newTree: (key: TrackKey, title?: string) => Promise<string | null>;
  /** Send a placed, non-root track back to the loose pile; false when refused. */
  readonly unmatch: (key: TrackKey) => Promise<boolean>;
};

export type TreesOptions = {
  readonly acts: TreesActs;
  readonly side: "fixture" | "real";
  /** A tree act landed in the store: re-read (router.refresh). Never called on the fixture side. */
  readonly onChanged: () => void;
  readonly onRefused?: (line: string) => void;
};

type Held = { readonly id: number; readonly op: TreeOp; readonly done: boolean };
type OpState = { readonly base: SongTreeView; readonly held: readonly Held[] };

const opId = (): string => crypto.randomUUID().replace(/-/g, "").slice(0, 20);
const wire = (k: TrackKey): WireKey => k as WireKey;

export function useTrees(view: SongTreeView, { acts, side, onChanged, onRefused }: TreesOptions): TreesState {
  const [over, setOver] = useState<ReadonlyMap<TrackKey, Ratings>>(new Map());
  const [busy, setBusy] = useState<ReadonlyMap<TrackKey, readonly string[]>>(new Map());
  const [refusal, setRefusal] = useState<string | null>(null);
  const [ops, setOps] = useState<OpState>({ base: view, held: [] });
  const chains = useRef(new Map<string, Promise<void>>());
  const seq = useRef(0);

  // A re-read served a new view: the ops it answered leave; the ones still in flight stay drawn.
  const held = ops.base === view ? ops.held : ops.held.filter((h) => !h.done);
  const edits = useMemo(() => editsOf(view, held.map((h) => h.op)), [view, held]);
  const placed = useMemo(() => place({ tracks: view.tracks, ...edits }, over), [view.tracks, edits, over]);

  const refuse = (line: string): void => {
    setRefusal(line);
    onRefused?.(line);
  };
  const titleOf = (key: TrackKey): string => view.tracks[key]?.title ?? key;

  const mark = (key: TrackKey, d: string, on: boolean): void =>
    setBusy((cur) => {
      const have = (cur.get(key) ?? []).filter((x) => x !== d);
      return new Map(cur).set(key, on ? [...have, d] : have);
    });

  const score = (key: TrackKey, d: string, value: number | null): void => {
    const before = over.get(key)?.[d] ?? view.tracks[key]?.ratings[d] ?? null;
    setOver((cur) => new Map(cur).set(key, { ...(cur.get(key) ?? {}), [d]: value }));
    mark(key, d, true);
    void chainOn(chains.current, key, async () => {
      const r = await settled(acts.score({ key: wire(key), ratings: { [d]: value }, opId: opId() }));
      mark(key, d, false);
      if (r.ok) {
        setRefusal(null);
        setOver((cur) => new Map(cur).set(key, { ...(cur.get(key) ?? {}), ...r.value.ratings }));
        return;
      }
      setOver((cur) => new Map(cur).set(key, { ...(cur.get(key) ?? {}), [d]: before }));
      refuse(`${titleOf(key)} · score refused · ${r.error.error}`);
    });
  };

  /** Draw `op` now, send it, keep it on success, drop it on refusal; the store's answer or null. */
  const run = async <T>(op: TreeOp, send: () => Promise<ActionResult<T>>): Promise<T | null> => {
    const local = refusalOf(edits, op);
    if (local !== null) {
      refuse(`${titleOf(op.key)} · ${local}`);
      return null;
    }
    const id = ++seq.current;
    const keep = (s: OpState): readonly Held[] => (s.base === view ? s.held : s.held.filter((h) => !h.done));
    setOps((s) => ({ base: view, held: [...keep(s), { id, op, done: false }] }));
    const r = await settled(send());
    if (!r.ok) {
      setOps((s) => ({ ...s, held: s.held.filter((h) => h.id !== id) }));
      refuse(`${titleOf(op.key)} · refused · ${r.error.error}`);
      return null;
    }
    setRefusal(null);
    setOps((s) => ({ ...s, held: s.held.map((h) => (h.id === id ? { ...h, done: side === "real" } : h)) }));
    if (side === "real") onChanged();
    return r.value;
  };

  const match = async (key: TrackKey, song: string, parent: TrackKey, how: How): Promise<string | null> => {
    const r = await run({ kind: "match", key, song, parent, how }, () => acts.match({ key: wire(key), tree: song, parent: wire(parent), how: how satisfies WireHow, opId: opId() }));
    return r === null ? null : r.tree;
  };

  const newTree = async (key: TrackKey, title?: string): Promise<string | null> => {
    const op: TreeOp = title === undefined ? { kind: "new", key, song: newSongId(key) } : { kind: "new", key, song: newSongId(key), title };
    const r = await run(op, () => acts.newTree(title === undefined ? { key: wire(key), opId: opId() } : { key: wire(key), title, opId: opId() }));
    return r === null ? null : r.tree;
  };

  const unmatch = async (key: TrackKey): Promise<boolean> => (await run({ kind: "unmatch", key }, () => acts.unmatch({ key: wire(key), opId: opId() }))) !== null;

  return { placed, busy, refusal, score, match, newTree, unmatch };
}
