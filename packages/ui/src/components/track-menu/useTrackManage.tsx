"use client";

// ONE WAY TO MANAGE AN EXISTING TRACK (spark audio-compose-unify WP3b; the owner: "one shared component/behavior across
// the app to manage existing tracks"). The Arrange board, the Rubric and the scout canvas each hand this their acts
// (Server Actions over lib/sound/trackFacts.ts, or the canvas port's) and get back the same two items and the same
// layer:
//   Edit    reads the track's facts, then opens the TrackEditor on them; a save writes through the act and the
//           surface is told (`onChanged`) so it can re-read the way it already does;
//   Delete  archives at once - no confirm - and offers Undo for ~8 s (./undo.ts); Undo restores the same refs.
// Keep and reject are never touched: archive is not a verdict.
//
// A refusal is the surface's to draw (`onRefusal`, verbatim), beside its own: Arrange and Rubric keep a refusal line
// over the list, the canvas its error line.
//
// The editor is loaded on the first Edit, not with the list (spark audio-compose-unify WP-F2): /scout/canvas carried
// it, and @gt/domain/track's patch door with it, in its first load. Until it arrives the layer draws nothing.
import { lazy, Suspense, useCallback, useState, type ReactNode } from "react";

import type { Genre } from "@gt/domain/release";
import type { TrackFacts, TrackFactsPatch, TrackRef } from "@gt/domain/track";

import { trackItems, type TrackMenuItem } from "./menu.ts";
import { TrackUndo } from "./TrackUndo.tsx";
import { showUndo } from "./undo.ts";

const TrackEditor = lazy(() => import("../track-editor/TrackEditor.tsx").then((m) => ({ default: m.TrackEditor })));

/** A Server Action's answer (app/_server/actionCore.ts ActionResult), structurally: the kit does not import app/. */
export type TrackAnswer<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: { readonly error: string } };

export type TrackManageActs = {
  readonly facts: (ref: TrackRef) => Promise<TrackAnswer<{ readonly facts: TrackFacts; readonly houseGenres: readonly string[] }>>;
  readonly save: (ref: TrackRef, patch: TrackFactsPatch) => Promise<TrackAnswer<{ readonly facts: TrackFacts }>>;
  readonly archive: (refs: readonly TrackRef[]) => Promise<TrackAnswer<unknown>>;
  readonly restore: (refs: readonly TrackRef[]) => Promise<TrackAnswer<unknown>>;
};

/** What a list hands for one of its tracks: the ref its facts live under, and every ref its Delete hides. */
export type ManagedTrack = { readonly ref: TrackRef; readonly title: string; readonly refs?: readonly TrackRef[] };

export type TrackChange = { readonly kind: "saved"; readonly ref: TrackRef; readonly before: TrackFacts; readonly facts: TrackFacts } | { readonly kind: "archived" | "restored"; readonly refs: readonly TrackRef[] };

export type TrackManageOptions = {
  readonly acts: TrackManageActs;
  readonly releaseGenres: readonly Genre[];
  readonly onChanged: (c: TrackChange) => void;
  readonly onRefusal: (words: string) => void;
  /** Remake with these: the facts are saved; hand the track on (navigate). Absent: no Remake button. */
  readonly onRemake?: (ref: TrackRef) => void;
};

type Editing = { readonly track: ManagedTrack; readonly facts: TrackFacts; readonly houseGenres: readonly string[] };

const words = (r: TrackAnswer<unknown>): string | null => (r.ok ? null : r.error.error);

export function useTrackManage({ acts, releaseGenres, onChanged, onRefusal, onRemake }: TrackManageOptions): {
  readonly items: (t: ManagedTrack) => readonly TrackMenuItem[];
  readonly edit: (t: ManagedTrack) => void;
  readonly remove: (t: ManagedTrack) => void;
  readonly layer: ReactNode;
} {
  const [editing, setEditing] = useState<Editing | null>(null);

  const edit = useCallback(
    (track: ManagedTrack): void => {
      void acts.facts(track.ref).then(
        (r) => (r.ok ? setEditing({ track, facts: r.value.facts, houseGenres: r.value.houseGenres }) : onRefusal(`${track.title} · ${r.error.error}`)),
        (e: unknown) => onRefusal(`${track.title} · ${e instanceof Error ? e.message : String(e)}`),
      );
    },
    [acts, onRefusal],
  );

  const remove = useCallback(
    (track: ManagedTrack): void => {
      const refs = track.refs ?? [track.ref];
      void acts.archive(refs).then(
        (r) => {
          if (!r.ok) return onRefusal(`${track.title} · not archived · ${r.error.error}`);
          onChanged({ kind: "archived", refs });
          showUndo(`${track.title} · archived`, async () => {
            const back = await acts.restore(refs).catch((e: unknown): TrackAnswer<unknown> => ({ ok: false, error: { error: e instanceof Error ? e.message : String(e) } }));
            if (!back.ok) return `${track.title} · not restored · ${back.error.error}`;
            onChanged({ kind: "restored", refs });
            return null;
          });
        },
        (e: unknown) => onRefusal(`${track.title} · not archived · ${e instanceof Error ? e.message : String(e)}`),
      );
    },
    [acts, onChanged, onRefusal],
  );

  const items = useCallback((t: ManagedTrack) => trackItems({ onEdit: () => edit(t), onDelete: () => remove(t) }), [edit, remove]);

  const save = async (e: Editing, patch: TrackFactsPatch): Promise<string | null> => {
    const r = await acts.save(e.track.ref, patch).catch((x: unknown): TrackAnswer<{ readonly facts: TrackFacts }> => ({ ok: false, error: { error: x instanceof Error ? x.message : String(x) } }));
    if (r.ok) {
      setEditing((cur) => (cur === null ? cur : { ...cur, facts: r.value.facts }));
      onChanged({ kind: "saved", ref: e.track.ref, before: e.facts, facts: r.value.facts });
    }
    return words(r);
  };

  const layer = (
    <>
      {editing !== null && (
        <Suspense fallback={null}>
          <TrackEditor
            key={`${editing.track.ref.store}:${editing.track.ref.id}`}
            facts={editing.facts}
            houseGenres={editing.houseGenres}
            releaseGenres={releaseGenres}
            onSave={(patch) => save(editing, patch)}
            onClose={() => setEditing(null)}
            {...(onRemake === undefined
              ? {}
              : {
                  onRemake: async () => {
                    onRemake(editing.track.ref);
                    return null;
                  },
                })}
          />
        </Suspense>
      )}
      <TrackUndo />
    </>
  );
  return { items, edit, remove, layer };
}
