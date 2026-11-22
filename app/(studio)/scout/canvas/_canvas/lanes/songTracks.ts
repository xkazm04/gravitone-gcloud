// A KEPT SONG AS A TRACK (spark audio-compose-unify WP3b): the canvas port's song acts in the shape @gt/ui's
// useTrackManage takes, so Edit and Delete on a song are the same menu items, the same modal and the same Undo as on
// the Arrange board and the Rubric. A song is the "clip" side of a track (lib/sound/trackFacts.ts); its ref's id is
// the clip id the port's doors already take.
//
// What a change does to the canvas stays as it was: a save that moves the house genre re-reads the page, whose canvas
// re-mounts on the moved lanes (../../page.tsx songLanesKey) - the genre edit's own rule since song-genre-and-mp3 -
// and a save that does not is shown in place. A Delete and its Undo change the songs on the map, so they re-read too.
import type { TrackFacts, TrackRef } from "@gt/domain/track";
import type { TrackChange, TrackManageActs } from "@gt/ui/components/track-menu/useTrackManage.tsx";

import type { CanvasSong } from "../../_port/contract.ts";
import type { CanvasStore } from "../store.ts";

export const songRef = (s: Pick<CanvasSong, "clipId">): TrackRef => ({ store: "clip", id: s.clipId });

export function songActs(st: CanvasStore): TrackManageActs {
  return {
    facts: (ref) => st.port.songFacts({ clipId: ref.id }),
    save: async (ref, patch) => {
      const r = await st.port.songSave({ clipId: ref.id, patch });
      return r.ok ? { ok: true, value: { facts: r.value.facts } } : r;
    },
    archive: (refs) => st.port.songArchive({ clipId: refs[0]?.id ?? "" }),
    restore: (refs) => st.port.songRestore({ clipId: refs[0]?.id ?? "" }),
  };
}

/** The song row as a save left it: the facts the row shows, laid over it. */
export function withFacts(s: CanvasSong, f: TrackFacts): CanvasSong {
  const { releaseGenre: _was, ...rest } = s;
  return { ...rest, title: f.title, style: f.style ?? "", genre: f.houseGenre ?? null, ...(f.releaseGenre !== undefined ? { releaseGenre: f.releaseGenre } : {}) };
}

/** Does this change re-read the page? A save only when the house genre moved (the lanes); Delete and Undo always. */
export const rereads = (c: TrackChange): boolean => c.kind !== "saved" || (c.before.houseGenre ?? null) !== (c.facts.houseGenre ?? null);
