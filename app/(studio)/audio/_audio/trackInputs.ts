// THE TRACK ACTS' INPUT DOORS (spark audio-compose-unify WP3b) - the shapes ./trackActs.ts takes, in a module of
// their own because a "use server" module may export only async functions. A ref is held here as @gt/domain/track
// holds it; a patch is the shape only, because the door that judges it - every limit, every key - is
// saveTrackFacts's own parseTrackFactsPatch (lib/sound/trackFacts.ts), and a second copy here could only drift.
// (The domain schema is zod/mini for the client; the action core takes classic zod - the say action's turn is
// passed the same way, ../studio/_live/acts.ts.)
import { z } from "zod";

import { TRACK_STORES } from "@gt/domain/track";

/** The sound store's id shape (lib/sound/store.ts ID_RE, @gt/domain/track TRACK_ID). */
export const TRACK_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
/** The most refs one Delete hides: a version stack on the Arrange board, every version. */
export const REFS_MAX = 50;

export const trackRefIn = z.strictObject({ store: z.enum(TRACK_STORES), id: z.string().regex(TRACK_ID_RE, "a track id is 1-80 letters, digits, _ or -") });
export const trackFactsIn = z.strictObject({ ref: trackRefIn });
export const saveTrackFactsIn = z.strictObject({ ref: trackRefIn, patch: z.record(z.string(), z.unknown()) });
export const trackRefsIn = z.strictObject({ refs: z.array(trackRefIn).min(1).max(REFS_MAX) });
export const archivedIn = z.strictObject({ kind: z.enum(["music", "sfx"]).optional() });

export type TrackRefsInput = z.input<typeof trackRefsIn>;
