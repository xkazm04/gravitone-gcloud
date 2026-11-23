// A SOUND-STORE TAKE AS THE RELEASE READS IT (spark studio-to-release WP1): the shelf's card and a new release's track
// are drawn from the same reading, so a take reads the same in the picker and on the release made from it. Its title is
// the library label when it has one (a finalized take is selected by it), else the take's own title. Pure.
//
// Spark audio-compose-unify S3: a shelf take says whether it is a master version or already has one, read against the
// takes beside it (`all`), so the wizard offers Master only where mastering would make something new. An archived
// version (Keep original) does not count: the person turned that master down, and mastering again is a fair ask.
import type { ShelfTake } from "@gt/domain/release";

import { isArchived } from "../sound/archive.ts";
import { takeFileHref } from "../sound/takeHref.ts";
import type { SoundTake } from "../sound/types.ts";

type Versions = readonly Pick<SoundTake, "parentId" | "origin" | "archivedAt">[];

function masterOf(t: SoundTake, all: Versions): ShelfTake["master"] {
  if (t.origin === "master") return "is";
  return all.some((v) => v.parentId === t.id && v.origin === "master" && !isArchived(v)) ? "has" : undefined;
}

export function shelfTakeOf(t: SoundTake, all: Versions = []): ShelfTake {
  const master = masterOf(t, all);
  return {
    takeId: t.id,
    title: t.label ?? t.title,
    durationS: t.measured?.durationS ?? t.durationS ?? 0,
    audioHref: t.file === null ? null : takeFileHref(t.id),
    provider: t.provider,
    label: t.label,
    lufs: t.measured?.lufs ?? null,
    truePeakDb: t.measured?.truePeakDb ?? null,
    ...(master === undefined ? {} : { master }),
  };
}

/** The shelf a release is built from: the kept music takes of `all`, finalized first, each read against `all`. */
export function shelfOf(all: readonly SoundTake[]): ShelfTake[] {
  const rank = (s: string | null) => (s === "finalized" ? 0 : 1);
  return all
    .filter((t) => t.kind === "music" && t.verdict === "kept" && !isArchived(t))
    .sort((a, b) => rank(a.stage) - rank(b.stage))
    .map((t) => shelfTakeOf(t, all));
}
