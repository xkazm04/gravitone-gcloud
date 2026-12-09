import { z } from "zod";

import type { BlobRef } from "@gt/domain/blob";
import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor, Event, EventData } from "@gt/domain/event";
import type { Job } from "@gt/domain/job";
import type { ResourceLane } from "@gt/domain/lane";
import { productionIdSchema } from "@gt/domain/production";
import { composeSlate, designTextOf, plainLineOf, libraryVoiceSchema, marksOf, parseSlate, voiceIdsOf, type LibraryVoice, type SlateCandidate, type SlateMark, type VoiceSlate } from "@gt/domain/voiceSlate";
import { append, EVENT_COLUMNS, rowsToEvents } from "@gt/kernel/events";
import { loadOutputs } from "@gt/kernel/job";
import type { Outputs } from "@gt/kernel/job-core";
import type { Reader, Store, Tx } from "@gt/kernel/store";
import { parseVoicesRequest, VOICES_REQUEST, type VoicesRequest } from "@gt/producers/production-voices/define";
import { clipsOutputSchema, heldFrom, readOutput, slateLevelStep, type ClipsOutput, type SlateWork } from "@gt/producers/production-voices/slate";

import { searchLibrary, type LibraryPage, type LibraryQuery } from "../music/voiceLibrary";
import { inFlight, jobIn, operatorOnly } from "./castLaunch.ts";
import { voiceOwnerKey, type VoiceRoundOwner } from "./voiceOwner.ts";

// THE CASTING'S RECORD (spark game-engine WP-V): the slates proposed for one role or narrator, the owner's marks on them
// and the library rows they were chosen from, kept as ledger events and read back from them. A game and a production
// keep one shape, under the key `<owner>/<role>`, so neither game.json nor the productions tables hold a second copy.
//
//   voice.library-read  the rows one search answered. A slate may name only a voice read in the last day: what would
//                       refuse it (a custom rate, moderation, an end date) is the vendor's word, never the proposer's.
//   voice.slate         a slate, as @gt/domain/voiceSlate composeSlate made it. Never edited: the next one answers it.
//   voice.marked        the owner's word on one voice. The newest of a voice stands.
//
// A slate's recordings are production-voices jobs (./voiceSlateRound.ts), whose ids are made here from the slate's.

export const SLATE_EVENT = "voice.slate";
export const MARK_EVENT = "voice.marked";
export const LIBRARY_EVENT = "voice.library-read";
const LIBRARY_SUBJECT = { kind: "voice-library", id: "elevenlabs" } as const;
const LIBRARY_FRESH_MS = 24 * 60 * 60 * 1000;

export const VOICES_LANE: ResourceLane = "cloud.elevenlabs";

/** Whose voice is being cast: an owner's role, or (a game's) `narrator`. */
export type CastRef = VoiceRoundOwner & { readonly roleId: string };
export const castKey = (ref: CastRef): string => `${voiceOwnerKey(ref)}/${ref.roleId}`;

function eventsIn(r: Reader, subjectId: string, types: readonly string[]): readonly Event[] {
  const rows = rowsToEvents(r.all(`SELECT ${EVENT_COLUMNS} FROM events WHERE subject_id = ? AND type IN (${types.map(() => "?").join(", ")}) ORDER BY seq`, subjectId, ...types));
  if (!rows.ok) throw rows.error;
  return rows.value;
}

/* ── The library, as it was read ──────────────────────────────────────────── */

const librarySchema = z.object({ voices: z.array(libraryVoiceSchema) });

/** Every voice a search answered in the last day, by id; a voice read twice is as the later search saw it. */
export function libraryRows(r: Reader, now: number): ReadonlyMap<string, LibraryVoice> {
  const since = new Date(now - LIBRARY_FRESH_MS).toISOString();
  const out = new Map<string, LibraryVoice>();
  for (const e of eventsIn(r, LIBRARY_SUBJECT.id, [LIBRARY_EVENT])) {
    if (e.at < since) continue;
    const p = parseAt("library rows", librarySchema, e.data);
    if (!p.ok) throw p.error;
    for (const v of p.value.voices) out.set(v.voiceId, v);
  }
  return out;
}

export function recordLibraryIn(t: Tx, q: LibraryQuery, voices: readonly LibraryVoice[], actor: Actor): void {
  append(t, { actor, type: LIBRARY_EVENT, subject: { ...LIBRARY_SUBJECT }, data: { query: { ...q }, voices: voices.map((v) => ({ ...v })) } });
}

export type LibrarySearch = (q: LibraryQuery) => Promise<Result<LibraryPage>>;

/** A free search whose rows are kept, so a slate may name them. */
export async function searchVoices(store: Store, q: LibraryQuery, actor: Actor, search: LibrarySearch = searchLibrary): Promise<Result<LibraryPage>> {
  const page = await search(q);
  if (!page.ok || page.value.voices.length === 0) return page;
  const kept = store.tx((t) => recordLibraryIn(t, q, page.value.voices, actor));
  return kept.ok ? page : kept;
}

/* ── Slates and marks ─────────────────────────────────────────────────────── */

/** The slates of one role, oldest first. */
export function slatesIn(r: Reader, ref: CastRef): readonly VoiceSlate[] {
  return eventsIn(r, castKey(ref), [SLATE_EVENT]).map((e) => {
    const s = parseSlate(e.data);
    if (!s.ok) throw s.error;
    return s.value;
  });
}

export function slateIn(r: Reader, ref: CastRef, slateId?: string): Result<VoiceSlate> {
  const all = slatesIn(r, ref);
  const s = slateId === undefined ? all.at(-1) : all.find((x) => x.id === slateId);
  return s === undefined ? err("not-found", `voice: ${castKey(ref)} has no slate${slateId === undefined ? "" : ` ${slateId}`}`) : ok(s);
}

const markEventSchema = z.object({ slateId: z.string(), voiceId: z.string(), verdict: z.enum(["keep", "no"]).optional(), words: z.string().min(1).optional() });

/** What the owner has said of a slate's voices, what its anchors brought included. */
export function marksIn(r: Reader, ref: CastRef, slate: VoiceSlate): readonly SlateMark[] {
  const said = eventsIn(r, castKey(ref), [MARK_EVENT]).flatMap((e): SlateMark[] => {
    const m = parseAt("voice mark", markEventSchema, e.data);
    if (!m.ok) throw m.error;
    const { slateId, ...mark } = m.value;
    return slateId === slate.id ? [mark] : [];
  });
  return marksOf(slate, said);
}

/* ── A slate's recordings ─────────────────────────────────────────────────── */

export const slateJobId = (ref: CastRef, slateId: string, attempt: number): string => `job:production-voices:${voiceOwnerKey(ref)}:${ref.roleId}:${slateId}${attempt === 1 ? "" : `:a${attempt}`}`;

/** One recording of a slate: its job, what it was asked and what it holds. */
export type Recording = { readonly job: Job; readonly work: SlateWork; readonly outputs: Outputs };

export function workIn(r: Reader, jobId: string): Result<SlateWork> {
  const e = eventsIn(r, jobId, [VOICES_REQUEST])[0];
  if (e === undefined) return err("not-found", `job ${jobId} carries no voices request`);
  const req = parseVoicesRequest(e.data);
  if (!req.ok) return req;
  return req.value.act === "slate" ? ok(req.value) : err("refused", `voice: ${jobId} records no slate`);
}

/** Whose casting a voices request is. */
export const refOf = (req: VoicesRequest): Result<CastRef> => {
  if (req.owner !== undefined) return ok({ owner: req.owner, roleId: req.roleId });
  const id = parseAt("production id", productionIdSchema, req.productionId);
  return id.ok ? ok({ productionId: id.value, roleId: req.roleId }) : id;
};

/** A slate's recordings, oldest first. */
export function recordingsIn(r: Reader, ref: CastRef, slateId: string): readonly Recording[] {
  const out: Recording[] = [];
  for (let n = 1; ; n += 1) {
    const job = jobIn(r, slateJobId(ref, slateId, n));
    if (job === undefined) return out;
    const work = workIn(r, job.id);
    if (!work.ok) throw work.error;
    out.push({ job, work: work.value, outputs: loadOutputs(r, job.id) });
  }
}

/** A candidate's clips on one recording; undefined until it has them all. */
export const clipsOf = (x: Recording, c: SlateCandidate): ClipsOutput | undefined => readOutput(x.work, x.outputs, slateLevelStep(c.id), clipsOutputSchema);

/** One voice's clip to lay under a picture, and the words it says: a library voice's plain line, a design's whole preview. */
export function laidClipIn(r: Reader, jobId: string, voiceId: string): Result<{ readonly blob: BlobRef; readonly words: string; readonly lufs: number }> {
  const work = workIn(r, jobId);
  if (!work.ok) return work;
  const { slate } = work.value;
  const c = slate.candidates.find((x) => voiceIdsOf(x).includes(voiceId));
  const clips = c === undefined ? undefined : readOutput(work.value, loadOutputs(r, jobId), slateLevelStep(c.id), clipsOutputSchema)?.clips;
  const plain = plainLineOf(slate);
  const clip = clips?.find((k) => (c?.source === "library" ? k.line === plain : voiceId === `${c?.id ?? ""}-p${k.p ?? 0}`));
  if (c === undefined || clip === undefined) return err("not-found", `voice: ${voiceId} has no clip on ${jobId}`);
  return ok({ blob: clip.blob, words: c.source === "library" ? (slate.lines[plain]?.text ?? "") : designTextOf(slate), lufs: clip.lufs });
}

/** The recording a slate is heard on: the newest that holds `voiceId`, or any clip at all. */
export function heardOn(xs: readonly Recording[], slate: VoiceSlate, voiceId?: string): Recording | undefined {
  return xs.findLast((x) => slate.candidates.some((c) => (voiceId === undefined || voiceIdsOf(c).includes(voiceId)) && clipsOf(x, c) !== undefined));
}

/**
 * What is already bought of a slate, by its own step names: its newest recording's outputs, or, before it has one, what
 * its anchors were heard on. Only recordings of `mode` count: a dry round's silence never stands in for a live clip.
 */
export function heldIn(r: Reader, ref: CastRef, slate: VoiceSlate, mode: Job["mode"]["kind"]): Readonly<Record<string, EventData>> {
  const own = recordingsIn(r, ref, slate.id).findLast((x) => x.job.mode.kind === mode);
  if (own !== undefined) return heldFrom(slate, own.work, own.outputs);
  if (slate.after === undefined) return {};
  const before = slateIn(r, ref, slate.after.slateId);
  if (!before.ok) throw before.error;
  return heldFrom(slate, { slate: before.value, held: heldIn(r, ref, before.value, mode) }, new Map());
}

/* ── The proposal, and the owner's marks ──────────────────────────────────── */

export type SlateProposal = {
  /** The model's words, as they came: composeSlate is their door. */
  readonly ask: unknown;
  readonly script?: string;
  readonly plainMin?: number;
  readonly by: string;
  readonly actor: Actor;
  readonly now?: number;
};

/** The round a new slate answers: the newest one heard. */
function priorIn(r: Reader, ref: CastRef, slates: readonly VoiceSlate[]): { readonly slate: VoiceSlate; readonly marks: readonly SlateMark[] } | undefined {
  const slate = slates.findLast((s) => heardOn(recordingsIn(r, ref, s.id), s) !== undefined);
  return slate === undefined ? undefined : { slate, marks: marksIn(r, ref, slate) };
}

/** File a slate. It buys nothing: the owner reads its receipt and confirms, or does not. */
export function proposeSlateIn(t: Tx, ref: CastRef, p: SlateProposal): Result<VoiceSlate> {
  const slates = slatesIn(t, ref);
  const busy = slates.find((s) => recordingsIn(t, ref, s.id).some((x) => inFlight(x.job.state)));
  if (busy !== undefined) return err("refused", `voice: ${busy.id} of ${castKey(ref)} is being recorded; the next slate answers what is said of it`);
  const prior = priorIn(t, ref, slates);
  const slate = composeSlate({
    ask: p.ask,
    n: slates.length + 1,
    by: p.by,
    at: t.at,
    library: libraryRows(t, p.now ?? Date.now()),
    ...(p.script === undefined ? {} : { script: p.script }),
    ...(p.plainMin === undefined ? {} : { plainMin: p.plainMin }),
    ...(prior === undefined ? {} : { prior }),
  });
  if (slate.ok) append(t, { actor: p.actor, type: SLATE_EVENT, subject: { kind: "voice-cast", id: castKey(ref) }, data: { ...slate.value } });
  return slate;
}

export function proposeSlate(store: Store, ref: CastRef, p: SlateProposal): Result<VoiceSlate> {
  const r = store.tx((t) => proposeSlateIn(t, ref, p));
  return r.ok ? r.value : r;
}

export type SlateMarkAsk = SlateMark & { readonly slateId: string; readonly actor: Actor };

/** The owner's word on a voice that can be heard: keep, no, words, or neither, which takes the mark back. */
export function markVoice(store: Store, ref: CastRef, m: SlateMarkAsk): Result<readonly SlateMark[]> {
  const can = operatorOnly(m.actor, "marks a candidate");
  if (!can.ok) return can;
  const words = m.words?.trim().slice(0, 500) ?? "";
  const r = store.tx((t): Result<readonly SlateMark[]> => {
    const s = slateIn(t, ref, m.slateId);
    if (!s.ok) return s;
    if (!s.value.candidates.some((c) => voiceIdsOf(c).includes(m.voiceId))) return err("not-found", `voice: ${m.slateId} has no voice ${m.voiceId}`);
    if (heardOn(recordingsIn(t, ref, m.slateId), s.value, m.voiceId) === undefined) return err("refused", `voice: ${m.voiceId} has not been recorded, so there is nothing to judge`);
    append(t, { actor: m.actor, type: MARK_EVENT, subject: { kind: "voice-cast", id: castKey(ref) }, data: { slateId: m.slateId, voiceId: m.voiceId, ...(m.verdict === undefined ? {} : { verdict: m.verdict }), ...(words === "" ? {} : { words }) } });
    return ok(marksIn(t, ref, s.value));
  });
  return r.ok ? r.value : r;
}
