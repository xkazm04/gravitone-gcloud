import "server-only";

import { AUDIO_MASTER_EVENTS, parseAudioMasterKept, parseAudioMasterMade, type AudioMasterKept, type AudioMasterMade } from "@gt/domain/audio.master";
import { err, ok, type Result } from "@gt/domain/errors";
import { MASTER_DEFAULT } from "@gt/domain/release";
import type { Job } from "@gt/domain/job";
import { queryEvents } from "@gt/kernel/events-query";
import { measuresByItem } from "@gt/kernel/library/measures";
import type { Store } from "@gt/kernel/store";

import { houseReference } from "../../../../../lib/audio/houseCurve.ts";
import { kernel } from "../../../../../lib/kernelStore.ts";
import { masterTakeId, newestMasterJob } from "../../../../../lib/producers/audioMaster.ts";
import { isArchived } from "../../../../../lib/sound/archive.ts";
import { readTakes, soundFailure } from "../../../../../lib/sound/store.ts";
import { takeFileHref } from "../../../../../lib/sound/takeHref.ts";
import type { SoundTake } from "../../../../../lib/sound/types.ts";
import type { StudioUrl } from "../url.ts";
import { masterFixture } from "./fixture.ts";
import { matchedGains } from "./matched.ts";
import type { Loudness, MasterState, MasterTrack, MasterView } from "./view.ts";

// THE MASTER STAGE'S READ (spark audio-compose-unify S2): one take's MasterView, from the sound store (the source and
// its versions), the house reference (lib/audio/houseCurve.ts) and the kernel ledger (the take's newest audio-master
// run, what it made, what the person kept - lib/producers/audioMaster.ts, @gt/domain/audio.master). `source=fixture`
// answers ./fixture.ts instead, the state named by `take` (none | running | failed | done-genre | done-misu | kept).
//
// A MASTER NAMED IS ITS SOURCE'S STAGE: `take=<a master version>` (a release track swapped to its master, the head of
// an Arrange stack) reads the stage of the take it was made from, so every entry lands on the same A/B.

const OPEN: readonly Job["state"][] = ["planned", "queued", "running", "paused", "interrupted"];
const RECIPE = MASTER_DEFAULT;
const BASIS = "integrated, whole file" as const;

const levelOf = (lufs: number | null | undefined, dbtp: number | null | undefined): Loudness | null =>
  typeof lufs === "number" && typeof dbtp === "number" ? { lufs, dbtp, basis: BASIS } : null;

/** A take's waveform by id, as the server holds it: the take's own peaks, else its ingest measure (lib/sound/measureRun.ts). */
type PeaksOf = (t: SoundTake) => readonly number[] | undefined;

function trackOf(t: SoundTake, loudness: Loudness | null, peaksOf: PeaksOf): MasterTrack {
  const peaks = peaksOf(t);
  return { takeId: t.id, title: t.label ?? t.title, durationS: t.measured?.durationS ?? t.durationS, href: takeFileHref(t.id), loudness, ...(peaks === undefined ? {} : { peaks }) };
}

/** The stored peaks first (the master job writes them on the version), then the Library's measure of the take's bytes.
 *  A measure that cannot be read leaves the strip to decode: a waveform is not worth refusing the stage over. */
function peaksReader(store: Store, takes: readonly SoundTake[]): PeaksOf {
  const m = measuresByItem(store, takes.map((t) => `audio:${t.id}`));
  return (t) => {
    if (t.peaks !== null && t.peaks.length > 0) return t.peaks;
    const row = m.ok ? m.value.get(`audio:${t.id}`) : undefined;
    return row !== undefined && row.error === null && row.peaks.length > 0 ? row.peaks : undefined;
  };
}

function newest<T>(store: Store, type: string, takeId: string, parse: (raw: unknown) => Result<T>, limit = 20): Result<readonly T[]> {
  const page = queryEvents(store, { type: [type], subject: { kind: "take", id: takeId }, order: "desc", limit });
  if (!page.ok) return page;
  return ok(page.value.events.flatMap((e) => {
    const p = parse(e.data);
    return p.ok ? [p.value] : [];
  }));
}

/** The view's state from the newest job, the versions held and what the job said it made. */
function stateOf(job: { readonly job: Job; readonly at: string } | null, master: SoundTake | undefined, made: AudioMasterMade | undefined, peaksOf: PeaksOf): MasterState {
  const done = (m: SoundTake): MasterState => ({ kind: "done", master: trackOf(m, levelOf(made?.masterId === m.id ? made.after.lufs : m.measured?.lufs, made?.masterId === m.id ? made.after.dbtp : m.measured?.truePeakDb), peaksOf), recipe: made?.masterId === m.id ? made.recipe : RECIPE });
  if (job !== null && OPEN.includes(job.job.state)) return { kind: "running", runId: job.job.id, startedAt: job.at };
  if (job !== null && job.job.state === "failed") return { kind: "failed", runId: job.job.id, error: job.job.error?.message ?? "the master job failed" };
  if (job !== null && job.job.state === "cancelled") return { kind: "failed", runId: job.job.id, error: "the master job was cancelled" };
  if (master !== undefined) return done(master);
  if (job !== null && job.job.state === "done") return { kind: "failed", runId: job.job.id, error: "the master job finished but no version of the take is in the sound store" };
  return { kind: "none" };
}

export async function readMasterView(url: StudioUrl): Promise<Result<MasterView>> {
  if (url.source === "fixture") return ok({ ...masterFixture(url.take), session: url.session, release: url.release ?? null });
  if (url.take === undefined) return err("invalid", "no take named");
  try {
    const { takes } = await readTakes();
    const named = takes.find((t) => t.id === url.take);
    if (named === undefined) return err("not-found", `no take ${url.take}`);
    const source = named.origin === "master" && named.parentId !== null ? takes.find((t) => t.id === named.parentId) ?? named : named;
    if (source.file === null) return err("refused", `take ${source.id} has no audio file to master`);
    const k = kernel();
    if (!k.ok) return k;
    const store = k.value.store;
    const job = newestMasterJob(store, source.id);
    if (!job.ok) return job;
    const mades = newest(store, AUDIO_MASTER_EVENTS.made, source.id, parseAudioMasterMade);
    if (!mades.ok) return mades;
    const versions = takes.filter((t) => t.parentId === source.id && t.origin === "master").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const wanted = job.value?.job.state === "done" ? masterTakeId(job.value.job.id) : undefined;
    const master = versions.find((t) => t.id === wanted) ?? (named.origin === "master" ? named : undefined) ?? versions[0];
    const made = mades.value.find((m) => m.masterId === master?.id);
    const peaksOf = peaksReader(store, master === undefined ? [source] : [source, master]);
    const state = stateOf(job.value, master, made, peaksOf);
    const kept = master === undefined ? undefined : keptOf(store, source.id, master);
    if (kept !== undefined && !kept.ok) return kept;
    // The sidecar's own before (one meter for both sides of the A/B), else what the take's ingest measured.
    const sourceLevel = made !== undefined ? levelOf(made.before.lufs, made.before.dbtp) : levelOf(source.measured?.lufs, source.measured?.truePeakDb);
    const masterLevel = state.kind === "done" ? state.master.loudness : null;
    const reference = made?.reference ?? (await houseReference(source)).reference;
    return ok({
      recipe: RECIPE,
      source: trackOf(source, sourceLevel, peaksOf),
      reference,
      state,
      ...(kept?.value === undefined ? {} : { kept: kept.value }),
      session: url.session,
      release: url.release ?? null,
      matched: matchedGains(sourceLevel, masterLevel),
    });
  } catch (e) {
    return soundFailure(e);
  }
}

/** What the person kept for this version: their newest choice about it, else "original" when it was archived. */
function keptOf(store: Store, sourceId: string, master: SoundTake): Result<AudioMasterKept["choice"] | undefined> {
  const said = newest(store, AUDIO_MASTER_EVENTS.kept, sourceId, parseAudioMasterKept);
  if (!said.ok) return said;
  const choice = said.value.find((k) => k.masterId === master.id)?.choice;
  return ok(choice ?? (isArchived(master) ? "original" : undefined));
}
