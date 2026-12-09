import { z } from "zod";

import { parseAt } from "@gt/domain/door";
import { AppError, err, errorMessage, isAppError, type Result } from "@gt/domain/errors";
import { productionIdSchema } from "@gt/domain/production";
import { candidateName, SLATE_MAX, voiceIdsOf, type LibraryVoice, type SlateRoundView, type VoiceSlate } from "@gt/domain/voiceSlate";
import { assertFence } from "@gt/kernel/lease";
import type { StepContext, StepOutcome } from "@gt/kernel/job-core";
import type { Store } from "@gt/kernel/store";
import { SEARCH_STEP, SLATE_STEP, type CastSlateRequest } from "@gt/producers/production-cast/define";
import { madePaid } from "@gt/producers/research/partAct";

import type { LibraryQuery } from "../music/voiceLibrary";
import { AUDITION_MIN } from "../music/voiceDesign";
import { promptSection, seatAnswer, type CastEngines } from "./productionCastActs.ts";
import { slateViewIn } from "./voiceSlateRound.ts";
import { heardOn, libraryRows, proposeSlateIn, recordingsIn, searchVoices, slatesIn, type CastRef, type LibrarySearch } from "./voiceSlates.ts";

// THE TEXT SEAT WRITES A SLATE (spark game-engine WP-V): a production's half of what the game agent does over MCP. The
// seat has no tools but its folder, so it takes two turns: it names the searches, they are run for it (free), and it
// writes the slate from the rows they answered. The slate goes through the same door as the agent's
// (@gt/domain/voiceSlate composeSlate); a slate the door refuses gets its sentence and one more turn, then fails with it.
//
// A production's role has no script, so the seat writes the lines. The plain one is at least as long as an audition line
// must be: a picked voice's plain clip is what the cut lays, and its words become the role's line.
//
// A library row's words are its owner's: the prompt says they are data. DRY: no seat and no search; a slate of invented
// descriptions that says it is a stand-in, through the same door.

export type SlateSeatEngines = CastEngines & { readonly search?: LibrarySearch };

const SEARCHES_MAX = 6;
const ROWS_PER_SEARCH = 20;
const searchSchema = z.object({
  search: z.string().trim().min(1).max(120).optional(),
  gender: z.enum(["male", "female", "neutral"]).optional(),
  age: z.enum(["young", "middle_aged", "old"]).optional(),
  accent: z.string().trim().min(1).max(40).optional(),
  useCase: z.string().trim().min(1).max(60).optional(),
  descriptive: z.string().trim().min(1).max(60).optional(),
});
const searchesAnswer = z.object({ searches: z.array(searchSchema).max(SEARCHES_MAX) });
const slateAnswer = z.record(z.string(), z.unknown());
const searchOutput = z.object({ voiceIds: z.array(z.string()) });

function must<T>(r: Result<T>): T {
  if (!r.ok) throw r.error;
  return r.value;
}

const refOf = (req: CastSlateRequest): CastRef => ({ productionId: must(parseAt("production id", productionIdSchema, req.productionId)), roleId: req.roleId });

/** The last round heard, as the seat reads it: the lines, and each voice with the owner's word on it. */
function heardBefore(store: Store, ref: CastRef): { readonly view: SlateRoundView; readonly slate: VoiceSlate } | undefined {
  return must(
    store.read((r) => {
      const slate = slatesIn(r, ref).findLast((s) => heardOn(recordingsIn(r, ref, s.id), s) !== undefined);
      return slate === undefined ? undefined : { slate, view: slateViewIn(r, ref, slate) };
    }),
  );
}

const conceptOf = (req: CastSlateRequest, prior: ReturnType<typeof heardBefore>): Readonly<Record<string, unknown>> => ({
  role: req.role,
  brief: req.brief,
  logline: req.logline,
  beats: req.beats,
  ...(prior === undefined
    ? {}
    : {
        last: {
          lines: prior.view.lines,
          heard: prior.view.candidates.flatMap((c) => c.voices.map((v) => ({ name: c.name, axis: c.axis, ...(c.about === undefined ? {} : { about: c.about }), verdict: v.mark?.verdict ?? "unmarked", ...(v.mark?.words === undefined ? {} : { words: v.mark.words }) }))),
        },
      }),
});

async function searchAct(e: SlateSeatEngines, store: Store, req: CastSlateRequest, ctx: StepContext): Promise<StepOutcome> {
  const prompt = await promptSection("voice-search", { MAX: String(SEARCHES_MAX) });
  const answer = await seatAnswer(e, ctx, "cast-voice-search", prompt, conceptOf(req, heardBefore(store, refOf(req))), searchesAnswer, () => ({ searches: [] }));
  const found = new Set<string>();
  const failed: string[] = [];
  for (const { useCase, descriptive, ...q } of answer.searches) {
    const query = { ...must(parseAt("voice search", searchSchema, q)), ...(useCase === undefined ? {} : { use_cases: useCase }), ...(descriptive === undefined ? {} : { descriptives: descriptive }), limit: ROWS_PER_SEARCH } satisfies LibraryQuery;
    const page = await searchVoices(store, query, { kind: "machine", id: ctx.job.id }, e.search);
    if (page.ok) for (const v of page.value.voices) found.add(v.voiceId);
    else failed.push(page.error.message);
  }
  // Designed voices alone would be a slate, and not the one asked for: each pick of one takes a voice slot.
  if (ctx.job.mode.kind === "live" && found.size === 0) throw new AppError(failed.length === 0 ? "not-found" : "unavailable", failed[0] ?? `the seat's ${answer.searches.length} searches found no voice`);
  return madePaid({ searches: answer.searches.map((s) => ({ ...s })), voiceIds: [...found], ...(failed.length === 0 ? {} : { failed }) }, ctx);
}

/** A dry job's slate: four invented voices over two axes, and the lines they would read. */
export function standSlate(prior: VoiceSlate | undefined, kept: number): Readonly<Record<string, unknown>> {
  const n = (prior?.n ?? 0) + 1;
  const kinds = [["age", "an old voice, slow and dry, with a little gravel under the quiet words"], ["age", "a young voice, quick and bright, with air around the ends of the words"], ["pitch", "a low voice, close to the microphone, even and unhurried throughout"], ["energy", "a tense voice, clipped and forward, always about to interrupt someone"]] as const;
  return {
    brief: "dry-run stand-in slate: no seat wrote this",
    ...(prior === undefined
      ? {
          lines: [
            { register: "plain", text: "This is the plain line of a rehearsal. Every voice would read these same words, so that only the voice is different." },
            { register: "dry", text: "[dryly] Nobody has spoken it yet." },
            { register: "hushed", text: "[whispers] Nobody is going to." },
          ],
        }
      : {}),
    candidates: kinds.slice(0, kept > 6 ? 1 : 4).map(([axis, words]) => ({ axis, why: "a stand-in", description: `Stand-in ${n}: ${words}.` })),
  };
}

const rowOf = ({ ownerId: _o, category: _c, language: _l, ...v }: LibraryVoice): Readonly<Record<string, unknown>> => v;

async function slateAct(e: SlateSeatEngines, store: Store, req: CastSlateRequest, ctx: StepContext): Promise<StepOutcome> {
  const ref = refOf(req);
  const prior = heardBefore(store, ref);
  const searched = must(parseAt("voice search output", searchOutput, ctx.outputs.get(SEARCH_STEP)?.value));
  const rows = must(store.read((r) => libraryRows(r, Date.now())));
  const voices = searched.voiceIds.flatMap((id) => {
    const v = rows.get(id);
    return v === undefined ? [] : [rowOf(v)];
  });
  const prompt = await promptSection("slate", { PLAIN_MIN: String(AUDITION_MIN), LINE_MAX: String(SLATE_MAX.line), DESCRIPTION_MAX: String(SLATE_MAX.description), AXIS_MAX: String(SLATE_MAX.axis), WHY_MAX: String(SLATE_MAX.why) });
  const kept = prior?.view.candidates.filter((c) => c.voices.some((v) => v.mark?.verdict === "keep")).length ?? 0;
  const turn = (extra: Readonly<Record<string, unknown>>) => seatAnswer(e, ctx, "cast-slate", prompt, { ...conceptOf(req, prior), voices, ...extra }, slateAnswer, () => ({ ...standSlate(prior?.slate, kept) }));
  const file = (ask: unknown): Result<VoiceSlate> => {
    const { slot, lease } = ctx.job;
    if (slot === undefined || lease === undefined) return err("conflict", `job ${ctx.job.id} holds no slot; the slate is not filed`);
    const r = ctx.fx.tx("cast.slate", (t) => {
      assertFence(t, slot, lease.fence);
      return proposeSlateIn(t, ref, { ask, plainMin: AUDITION_MIN, by: "the text seat", actor: { kind: "machine", id: ctx.job.id } });
    });
    return r.ok ? r.value : r;
  };
  const first = await turn({});
  let made = file(first);
  if (!made.ok && made.error.code !== "conflict" && ctx.job.mode.kind === "live") made = file(await turn({ refused: made.error.message, yours: first }));
  const slate = must(made);
  return madePaid({ slateId: slate.id, candidates: slate.candidates.map((c) => ({ id: c.id, name: candidateName(c), voices: [...voiceIdsOf(c)] })) }, ctx);
}

export async function slateSeatAct(e: SlateSeatEngines, store: () => Result<Store>, req: CastSlateRequest, step: string, ctx: StepContext): Promise<StepOutcome> {
  try {
    const s = must(store());
    if (step === SEARCH_STEP) return await searchAct(e, s, req, ctx);
    if (step === SLATE_STEP) return await slateAct(e, s, req, ctx);
    return { kind: "fatal", code: "internal", message: `a slate job has no step ${step}` };
  } catch (x) {
    // A fence lost mid-step is the new holder's job, not this one's failure.
    if (isAppError(x) && x.code === "conflict") throw x;
    return { kind: "fatal", code: isAppError(x) ? x.code : "internal", message: errorMessage(x) };
  }
}

