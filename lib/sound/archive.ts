// THE ARCHIVE MARK (spark audio-compose-unify WP3a): a take or a Suno clip a person deleted. Its files and its
// record are kept and it is restorable (lib/sound/trackFacts.ts restoreTrack); every desk and list a person reads
// hides it. One predicate for both stores, pure, so a client may test it too.
//
// The lowest shared filter calls it (lib/sound/takes.ts filterTakes, so every listTakes caller hides an archived
// take by default), and so does each reader that walks the raw files: the Board's audio and Suno piles
// (lib/decision/v1/sources/), the canvas's songs (lib/sound/suno/backfill.ts songsAwaitingMaster), the Library's
// Suno feed, the hunt desk's auditions and the song lab's references. Not the Ledger: what happened stays said.

/** Archived: the record carries a non-empty `archivedAt`. */
export const isArchived = (t: { readonly archivedAt?: string | null | undefined }): boolean => typeof t.archivedAt === "string" && t.archivedAt !== "";
