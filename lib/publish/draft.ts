// A REEL ON A CHANNEL ACCOUNT, AS ONE KIND OF UPLOAD (spark youtube-channel-fleet WP2, operator direction
// 2026-11-22: "for reel like this your upload would be a short, full video then regular content"). The verb is
// `pipeline/publish.mts draft --reel <slug> --kind short|video --account <id>`; this module is all of it but
// the printing, so a test drives it with a temp reel root, a temp exports root and a fake probe.
//
// THE KIND PICKS THE FACE, never the other way round: `short` is the phone face, `video` the desktop face. YouTube
// has no API flag for a Short - it files a vertical or square upload of three minutes or less as one, by its
// shape - so the face's file is PROBED and a `short` that is landscape or longer than 180 s is refused with the
// measured numbers, as is a `video` that is not landscape. The other face is never taken as a fallback: a missing
// phone copy uploaded as the desktop film would be a regular video on a slot that says Short.
//
// THE SOURCE is the face's release copy (`film.copies[face]`, the bed under it). A film whose copies were never
// encoded is refused, naming the copy, unless `silent` takes the face's silent master render - what the WP1 live
// test uploaded (2026-11-21, reel empires, phone master). The file must still be the bytes reel.json records.
//
// THE EXPORT is landed by the release keep's own copier (lib/producers/reelActs.ts landExport: staged `.partial`,
// hashed, sidecar, renamed into lib/publish/exports.ts exportsRoot()), so a draft's export is an export like any
// other and the publish tick's `itemExists` finds it by listing. There is no kernel item to register: a youtube
// slot names `video:export:<id>` and the sweep judges it by the file. The id carries the bytes' sha
// (`reel-<slug>-<face>-<sha8>`), so the same file drafted again is the same export (copied once) and a copy encoded
// again is a new export - an export id never comes to name other bytes under a slot that already holds it.
//
// THE WORDS are the reel's `film/publish.json` (lib/reel/studio.ts readPublish); before the release keep has
// written one - every one of the 20 films on 2026-11-21 - they are derived from reel.json's idea, and the answer
// says so (`derived: true`). Nothing is appended for a Short: classification does not need `#Shorts`, and the
// operator can put it in publish.json.

import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { slotItemId, type YoutubeKind } from "@gt/domain/slot";
import type { SlotRow } from "@gt/kernel/slots/schema";
import { createSlot, type Readiness } from "@gt/kernel/slots/write";
import type { Store } from "@gt/kernel/store";

import { landExport, REEL_CHANNEL } from "../producers/reelActs.ts";
import { probeMedia, sha256File } from "../reel/encode.ts";
import { isReelSlug, reelDir, type ReelPublish } from "../reel/store.ts";
import { PUBLISH_CAPS, readPublish, readReelState } from "../reel/studio.ts";
import { FILM_DIR, type FilmFace, type ReelIdea } from "../reel/types.ts";

import { connectedAccount, type AccountsEnv } from "./accounts.ts";
import { snippetProblem } from "./youtube.ts";

/** The face each kind uploads. */
export const FACE_OF: Readonly<Record<YoutubeKind, FilmFace>> = { short: "phone", video: "desktop" };
/** YouTube's Short ceiling: a vertical or square upload of this many seconds or fewer is filed as a Short. */
export const SHORT_MAX_S = 180;

export type Probed = { readonly seconds: number; readonly width?: number; readonly height?: number };

/** Why `kind` cannot go out as this file, in one sentence with the numbers, or null when it can. */
export function kindProblem(kind: YoutubeKind, file: string, p: Probed): string | null {
  if (p.width === undefined || p.height === undefined) return `${file}: ffprobe reads no picture size`;
  const size = `${p.width}x${p.height}`;
  if (kind === "short") {
    if (p.height < p.width) return `${file} is ${size}, landscape; a short is vertical or square`;
    if (p.seconds > SHORT_MAX_S) return `${file} runs ${p.seconds.toFixed(1)} s; a short runs ${SHORT_MAX_S} s or less`;
    return null;
  }
  return p.width > p.height ? null : `${file} is ${size}; a video is landscape`;
}

/** The words from reel.json's idea, for a reel whose release words were never written. */
export function wordsFromIdea(idea: ReelIdea): ReelPublish {
  const title = idea.title.trim();
  return { title: title.length > PUBLISH_CAPS.title ? title.slice(0, PUBLISH_CAPS.title).trimEnd() : title, description: `${idea.hook.trim()}\n\n${idea.path.trim()}`, tags: [] };
}

/** `--at`'s default: one hour from now, up to the next whole hour (never less than an hour away). */
export function defaultDraftAt(now: number): string {
  const HOUR = 3_600_000;
  return new Date(Math.ceil((now + HOUR) / HOUR) * HOUR).toISOString();
}

export const draftExportId = (slug: string, face: FilmFace, sha256: string): string => `reel-${slug}-${face}-${sha256.slice(0, 8)}`;

export type DraftInput = {
  readonly slug: string;
  readonly kind: YoutubeKind;
  /** An account id or handle; it must be connected. */
  readonly account: string;
  /** ISO; absent = defaultDraftAt(now). */
  readonly at?: string;
  /** Take the face's silent master when it has no release copy. */
  readonly silent?: boolean;
};

export type DraftDeps = {
  readonly store: Store;
  readonly by: Actor;
  /** What creation checks against, asked AFTER the export landed (the schedule verb's `deps.facts`). */
  readonly ready: () => Promise<Result<Readiness>>;
  readonly env?: AccountsEnv;
  readonly now?: () => number;
  /** ffprobe by default (lib/reel/encode.ts probeMedia); a test's fake. */
  readonly probe?: (file: string) => Promise<Probed>;
};

export type Drafted = {
  readonly slot: SlotRow;
  readonly exportId: string;
  readonly face: FilmFace;
  /** Reel-relative: `film/release-phone.mp4`. */
  readonly source: string;
  readonly silent: boolean;
  /** True when the words came from reel.json's idea, not film/publish.json. */
  readonly derived: boolean;
  readonly probed: Probed;
};

/** Land one face of a reel as an export and put it on the calendar as `kind` on `account`. */
export async function draftReel(input: DraftInput, deps: DraftDeps): Promise<Result<Drafted>> {
  const { slug, kind } = input;
  // the account first: nothing is copied for a draft that could never publish
  const account = connectedAccount(input.account, deps.env);
  if (!account.ok) return account;
  if (!isReelSlug(slug)) return err("invalid", `${slug} is not a reel name`);
  const state = await readReelState(slug);
  if (!state.ok) return state;
  const face = FACE_OF[kind];
  const film = state.value.film;
  const copy = film?.copies[face];
  const render = film?.renders[face];
  // a release copy, when there is one, is what goes out even under --silent: the bed is the point of the copy
  const silent = copy === undefined;
  const take = copy ?? (input.silent === true ? render : undefined);
  if (take === undefined) {
    return err("refused", input.silent === true ? `reel ${slug} has no ${face} release copy and no ${face} render (${FILM_DIR}/film-${face}.mp4)` : `reel ${slug} has no ${face} release copy (${FILM_DIR}/release-${face}.mp4); encode it, or draft the silent master with --silent`);
  }
  const source = `${FILM_DIR}/${take.file}`;
  const file = path.join(reelDir(slug), FILM_DIR, take.file);
  let probed: Probed;
  let sha256: string;
  try {
    probed = await (deps.probe ?? probeMedia)(file);
    sha256 = await sha256File(file);
  } catch (e) {
    return err("unavailable", `reel ${slug}: ${source}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const problem = kindProblem(kind, source, probed);
  if (problem !== null) return err("refused", `reel ${slug}: ${problem}`);
  if (sha256 !== take.sha) return err("conflict", `reel ${slug}: ${source} is not the file reel.json records (sha ${sha256.slice(0, 12)}, recorded ${take.sha.slice(0, 12)})`);

  const held = await readPublish(slug);
  if (!held.ok) return held;
  const derived = held.value === undefined;
  const words = held.value ?? wordsFromIdea(state.value.idea);
  const wordsProblem = snippetProblem({ title: words.title, description: words.description, tags: [...words.tags] });
  if (wordsProblem !== null) return err("invalid", `reel ${slug}: ${derived ? "the idea's words" : `${FILM_DIR}/publish.json`}: ${wordsProblem}`);

  const exportId = draftExportId(slug, face, sha256);
  const landed = await landExport({ slug, face, file, sha256 }, exportId);
  if (!landed.ok) return landed;
  const ready = await deps.ready();
  if (!ready.ok) return ready;
  const at = input.at ?? defaultDraftAt((deps.now ?? Date.now)());
  const slot = createSlot(
    deps.store,
    { libraryItemId: slotItemId.export(exportId), channel: REEL_CHANNEL, at, title: words.title, description: words.description, tags: words.tags, account: account.value.id, youtubeKind: kind },
    deps.by,
    ready.value,
  );
  if (!slot.ok) return slot;
  return ok({ slot: slot.value, exportId, face, source, silent, derived, probed });
}
