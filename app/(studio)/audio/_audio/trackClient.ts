// THE AUDIO DESK'S TRACK ACTS, AS @gt/ui's useTrackManage TAKES THEM (spark audio-compose-unify WP3b): the Server
// Actions of ./trackActs.ts, handed through page.tsx's `acts` to Arrange and Rubric, narrowed to the kit's shape.
// Client-safe: the actions are referenced, never imported as values here.
import type { TrackManageActs } from "@gt/ui/components/track-menu/useTrackManage.tsx";

import type { archivedAct, archiveTrackAct, restoreTrackAct, saveTrackFactsAct, trackFactsAct } from "./trackActs.ts";

export type TrackDeskActs = {
  readonly trackFacts: typeof trackFactsAct;
  readonly saveTrackFacts: typeof saveTrackFactsAct;
  readonly archiveTrack: typeof archiveTrackAct;
  readonly restoreTrack: typeof restoreTrackAct;
  readonly archived: typeof archivedAct;
};

export function manageActs(a: TrackDeskActs): TrackManageActs {
  return {
    facts: (ref) => a.trackFacts({ ref }),
    save: (ref, patch) => a.saveTrackFacts({ ref, patch }),
    archive: (refs) => a.archiveTrack({ refs: [...refs] }),
    restore: (refs) => a.restoreTrack({ refs: [...refs] }),
  };
}
