"use client";

// DIRECTION A - SWIMLANES (spark rubric-song-trees, prototype round). One song is one lane, read
// left to right as a family tree on its side: the root at the left, its versions, masters,
// covers and remakes branching right on elbows that carry HOW. The rating sits in one column at
// the lane's right, and the lanes sort by it (../place.ts).
//
// SCALE is three depths of one lane, not three screens: a lane is folded to its best line by
// default (one row: the root and each better branch after it, the spine ../place.ts's best-first
// order makes), shows its other branches on its toggle, and opens to scoring cards when a track
// in it is pressed - one lane open at a time, so 30 songs stay 30 rows. The loose pile is docked
// at the foot; placing a loose track (or moving a placed one) is press-to-arm then press a
// target, or a drag, and the HOW of the new edge is the tray's choice.
import { useEffect, useMemo, useRef, useState } from "react";

import { scoreOfKey } from "@gt/ui/components/audio/rubric.ts";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { Seg } from "@gt/ui/components/seg/Seg.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import { useKeys } from "@gt/ui/keymap/dispatch";

import { useTransport } from "../../_audio/useTransport.ts";
import { LanesCtx, type How, type LanesHands } from "./lanes/ctx.ts";
import { Lane } from "./lanes/Lane.tsx";
import type { Level } from "./lanes/read.ts";
import { Tray } from "./lanes/Tray.tsx";
import { useFlip } from "./lanes/useFlip.ts";
import { flatten } from "./place.ts";
import type { TreesState } from "./useTrees.ts";
import type { TrackKey, TreeTrack } from "./view.ts";
import s from "./lanes/lanes.module.css";

export type TreesProps = { readonly trees: TreesState; readonly trackOf: (key: TrackKey) => TreeTrack | undefined };

/** The desk's key mode: the same verbs as today's rubric (number scores, arrows walk dimensions). */
const MODE = "audio.rubric";
type Fold = Exclude<Level, "open">;

export function TreesLanes({ trees, trackOf }: TreesProps) {
  const { placed } = trees;
  const [base, setBase] = useState<Fold>("spine");
  const [folds, setFolds] = useState<ReadonlyMap<string, Fold>>(new Map());
  const [open, setOpen] = useState<string | null>(null);
  const [focused, setFocused] = useState<TrackKey | null>(null);
  const [dim, setDim] = useState(0);
  const [armed, setArmed] = useState<TrackKey | null>(null);
  const [how, setHow] = useState<How>("version");
  const [q, setQ] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const want = useRef<TrackKey | null>(null);
  const desk = useRef<HTMLDivElement | null>(null);
  const transport = useTransport(setRefusal);

  useFlip(desk, [placed, open, base, folds]);

  // A tile pressed opens its lane; the card it became takes the focus once it is drawn.
  useEffect(() => {
    const k = want.current;
    if (k === null) return;
    want.current = null;
    document.querySelector<HTMLElement>(`[data-take="${CSS.escape(k)}"]`)?.focus({ preventScroll: false });
  }, [open, focused]);

  useEffect(() => {
    if (armed === null) return;
    const esc = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setArmed(null);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [armed]);

  const hands: LanesHands = {
    focused,
    dim,
    playing: transport.playing,
    armed,
    how,
    now,
    play: (t) => {
      if (t.src !== null) transport.toggle(t.key, t.src);
    },
    focus: (song, key) => {
      if (focused !== key) setDim(0);
      if (open !== song || focused !== key) want.current = key;
      setOpen(song);
      setFocused(key);
    },
    setDim,
    score: trees.score,
    arm: setArmed,
    drop: (song, parent, key) => {
      const k = key ?? armed;
      if (k === null || k === parent) return;
      trees.match(k, song, parent, how);
      setArmed(null);
    },
    unmatch: (key) => {
      trees.unmatch(key);
      if (focused === key) setFocused(null);
    },
  };

  const openSong = placed.songs.find((x) => x.song.id === open);
  const order = openSong === undefined ? [] : flatten(openSong.tree).map((n) => n.track);
  const at = order.findIndex((t) => t.key === focused);
  const current = order[at];
  const walk = (by: number): false | undefined => {
    const t = order[at + by];
    if (t === undefined || openSong === undefined) return false;
    hands.focus(openSong.song.id, t.key);
    return undefined;
  };
  useKeys(
    MODE,
    {
      score: (hit) => {
        const v = scoreOfKey(hit.cap);
        const d = current?.rubric.dims[dim];
        if (current === undefined || d === undefined || v === null) return false;
        trees.score(current.key, d.dim, v);
        setDim((x) => Math.min(x + 1, current.rubric.dims.length - 1));
        return undefined;
      },
      clear: () => {
        const d = current?.rubric.dims[dim];
        if (current === undefined || d === undefined || d.value === null) return false;
        trees.score(current.key, d.dim, null);
        return undefined;
      },
      dim: (hit) => {
        if (current === undefined) return false;
        setDim((x) => Math.max(0, Math.min(current.rubric.dims.length - 1, x + (hit.cap === "↑" ? -1 : 1))));
        return undefined;
      },
      next: () => walk(1),
      prev: () => walk(-1),
      play: () => {
        if (current === undefined || current.src === null) return false;
        transport.toggle(current.key, current.src);
        return undefined;
      },
    },
    { facts: current === undefined ? [] : ["take"] },
  );

  const needle = q.trim().toLowerCase();
  const songs = useMemo(() => (needle === "" ? placed.songs : placed.songs.filter((x) => x.song.title.toLowerCase().includes(needle))), [placed.songs, needle]);
  const rated = placed.songs.filter((x) => x.rating !== null).length;
  const titles = useMemo(() => new Map(placed.songs.map((x) => [x.song.id, x.song.title])), [placed.songs]);
  const armedTitle = armed === null ? null : (trackOf(armed)?.title ?? armed);

  return (
    <LanesCtx.Provider value={hands}>
      <div ref={desk} className={s.desk} data-arming={armed !== null || undefined}>
        <div className={s.toolbar}>
          <CapsHeading text="songs" tally={{ value: rated, of: placed.songs.length, label: "rated" }} level={2} />
          <Tally value={placed.total} label="tracks" />
          <Seg label="lane depth" options={[{ value: "spine", label: "best line" }, { value: "tree", label: "whole tree" }]} value={base} onChange={(v: Fold) => { setBase(v); setFolds(new Map()); }} />
          <span className={s.find}>
            <Field label="find a song" type="search" value={q} onChange={setQ} placeholder="song" />
          </span>
        </div>
        {refusal !== null && <ErrorLine message={refusal} live />}
        <div className={s.cols} aria-hidden="true">
          <span>song</span>
          <span>tree</span>
          <span>rating</span>
        </div>
        <div className={s.lanes}>
          {songs.map((x) => {
            const id = x.song.id;
            const level: Level = open === id ? "open" : (folds.get(id) ?? base);
            return (
              <Lane
                key={id}
                song={x}
                level={level}
                onTree={(on) => setFolds((m) => new Map(m).set(id, on ? "tree" : "spine"))}
                onClose={() => {
                  setOpen(null);
                  setFocused(null);
                }}
              />
            );
          })}
        </div>
        <Tray
          loose={placed.loose}
          songTitle={(id) => titles.get(id)}
          armedTitle={armedTitle}
          onHow={setHow}
          onMatch={(key, song, parent, h) => trees.match(key, song, parent, h)}
          onNew={(key) => trees.newTree(key)}
        />
      </div>
    </LanesCtx.Provider>
  );
}
