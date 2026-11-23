// THE REEL STUDIO'S ACTS WITHOUT A BROWSER (2026-11-22: the owner asked for "a headless API so you can release
// similarly as I would press in UI ... we will use this headless path in the future"). pipeline/reel-act.mts is the
// CLI over it. Nothing here is a second implementation of a gesture: the launch is lib/producers/reel.ts
// `launchReelJob` (receipt -> token -> launch, as the Launch island does), a verdict is lib/reel/decide.ts
// `decideReelStop` (the one writer the screen's Server Action and the Board's apply both reach), and a job runs
// through `driveReelJob`, the worker's own rules on this process. What this module adds is only what the screen
// supplies from what it shows: the subject sha a verdict is OF, and the round it lands in, read here from the
// records at the moment of the act.
//
// WHO DECIDES IS SAID, NEVER DEFAULTED. The screen's verdicts are the operator's because a signed-in person pressed
// them; a CLI an agent can run must not record an agent's act as the operator's because nobody said otherwise
// (pipeline/decide.mts, the same rule for the Board). decideReelStop itself refuses a keep that is not the
// operator's, so an agent may send a film back but only the operator's word keeps one.

import { err, ok, type Result } from "@gt/domain/errors";
import type { Store } from "@gt/kernel/store";

import { reelJobsOf, type ReelJobView } from "../producers/reel.ts";
import { decideReelStop, type Decided, type FilmStopKey } from "./decide.ts";
import { filmStageOf, filmSubjectSha, type FilmStage } from "./film.ts";
import { readVerdicts, reelDir, roundOf, type ReelVerdict } from "./store.ts";
import { readPublish, readReelState } from "./studio.ts";
import { FILM_FACES, type FilmFace } from "./types.ts";

export type ReelStatusCopy = { readonly face: FilmFace; readonly seconds: number; readonly bytes: number; readonly vmaf?: number };

export type ReelStatus = {
  readonly slug: string;
  readonly title: string;
  readonly stage: FilmStage;
  readonly bed?: { readonly file: string; readonly seconds: number };
  readonly copies: readonly ReelStatusCopy[];
  /** film/publish.json is written (the words both release slots carry). */
  readonly words: boolean;
  readonly jobs: readonly ReelJobView[];
  /** The next act, as the command that does it. */
  readonly next: string;
};

const CLI = "npx tsx pipeline/reel-act.mts";

/** The command the stage waits on; the screen shows the same thing as its one lit step. */
export function nextActOf(slug: string, stage: FilmStage): string {
  switch (stage) {
    case "review":
      return `${CLI} verdict ${slug} film keep --by operator   (or reject --reason <r> --note "...")`;
    case "sound":
      return `${CLI} launch ${slug} reel-release   (then the printed --token, with --drive)`;
    case "release":
      return `${CLI} verdict ${slug} release keep --by operator --account <id>`;
    case "released":
      return `npx tsx pipeline/publish.mts draft --reel ${slug} --kind short|video --account <id>`;
    case "dropped":
      return "nothing: the reel was dropped (rejected), its prompts kept and its media freed";
    case "cut":
      return `nothing: ${slug} is a cut of the older pipeline/reel.mts path, with no film`;
    default:
      return `the /reels/${slug} steps (${stage} is not driven from this CLI)`;
  }
}

/** Where a reel stands and what it waits on: the Steps board, as lines. */
export async function reelStatus(slug: string, o: { readonly store?: Store } = {}): Promise<Result<ReelStatus>> {
  const st = await readReelState(slug);
  if (!st.ok) return st;
  const state = st.value;
  const stage = filmStageOf(state, await readVerdicts(reelDir(slug)));
  const film = state.film;
  const copies: ReelStatusCopy[] = [];
  for (const face of FILM_FACES) {
    const c = film?.copies[face];
    if (c !== undefined) copies.push({ face, seconds: c.seconds, bytes: c.bytes, ...(c.vmaf === undefined ? {} : { vmaf: c.vmaf.mean }) });
  }
  const words = await readPublish(slug);
  let jobs: readonly ReelJobView[];
  try {
    jobs = await reelJobsOf(slug, o.store === undefined ? {} : { store: o.store });
  } catch (x) {
    return err("unavailable", x instanceof Error ? x.message : String(x));
  }
  return ok({
    slug,
    title: state.idea.title,
    stage,
    ...(film?.bed === undefined ? {} : { bed: { file: film.bed.file, seconds: film.bed.seconds } }),
    copies,
    words: words.ok && words.value !== undefined,
    jobs,
    next: nextActOf(slug, stage),
  });
}

export type ReelVerdictInput = {
  readonly key: FilmStopKey;
  readonly verdict: ReelVerdict["verdict"];
  readonly by: ReelVerdict["by"];
  /** The ledger id of whoever acted (the operator's word in chat, an agent's name). */
  readonly who?: string;
  readonly reasons?: readonly string[];
  readonly note?: string;
  /** A release keep's channel account (id or @handle, connected); absent = the legacy environment account. */
  readonly account?: string;
  readonly store?: () => Result<Store>;
  readonly now?: () => string;
};

/**
 * One verdict at the film or release stop, as the verdict bar sends it. The subject is the film as it is NOW (the
 * screen sends the sha it showed; a CLI has nothing older to show), and the round is read against it, so a film
 * rendered again since the last verdict lands as the next round's, exactly as on the screen.
 */
export async function reelVerdict(slug: string, i: ReelVerdictInput): Promise<Result<Decided>> {
  const st = await readReelState(slug);
  if (!st.ok) return st;
  const film = st.value.film;
  const subject = film === undefined ? undefined : filmSubjectSha(film, i.key);
  if (subject === undefined) return err("not-found", `reel ${slug}: there is nothing to judge at the ${i.key} stop yet`);
  const held = (await readVerdicts(reelDir(slug))).stops[i.key];
  const note = i.note?.trim();
  const v: ReelVerdict = {
    verdict: i.verdict,
    reasons: [...(i.reasons ?? [])],
    ...(note === undefined || note === "" ? {} : { note }),
    by: i.by,
    at: (i.now ?? (() => new Date().toISOString()))(),
    of: subject,
    round: roundOf(held, subject).round,
  };
  if (i.account !== undefined && !(i.key === "release" && i.verdict === "keep")) return err("invalid", "--account names the channel a kept release goes out on; only a release keep takes it");
  return decideReelStop(slug, i.key, v, { ...(i.store === undefined ? {} : { store: i.store }), ...(i.account === undefined ? {} : { account: i.account }), by: { kind: i.by, id: i.who ?? i.by } });
}
