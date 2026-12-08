import { createHash } from "node:crypto";

import { DEFAULT_VOICE } from "@gt/catalog/partOptions";
import { AppError, err, errorMessage, isAppError, ok, type Result } from "@gt/domain/errors";
import type { Estimate } from "@gt/domain/estimate";
import type { EventData } from "@gt/domain/event";
import { isCast, isRecorded, NARRATOR, type Game, type Line, type Take } from "@gt/domain/game";
import { lineHash } from "@gt/domain/gameText";
import type { ResourceLane } from "@gt/domain/lane";
import type { ModelOption } from "@gt/domain/produce";
import { speechOf, SPEECH_V3, type Speech } from "@gt/domain/voiceCast";
import { blobStore } from "@gt/kernel/blob";
import { dryOnlyFrom } from "@gt/kernel/dryrun";
import { queryEvents } from "@gt/kernel/events-query";
import { vendorHealth, type Producer, type StepContext, type StepOutcome } from "@gt/kernel/job-core";
import { runJob, type RunReport } from "@gt/kernel/job-run";
import { assertFence } from "@gt/kernel/lease";
import { quote } from "@gt/kernel/pricing/quote";
import type { Store } from "@gt/kernel/store";
import { defineGameLines, LINES_REQUEST, parseLinesRequest, type LinesRequest, type LineUnit } from "@gt/producers/game-lines/define";
import { madePaid } from "@gt/producers/research/partAct";
import { failureOf, meteredCall } from "@gt/producers/research/metered";

import type { LineScope } from "../games/jobs.ts";
import { landTake } from "../games/land.ts";
import { readGame } from "../games/store.ts";
import { isMusicConfigured } from "../music/elevenlabs";
import { MusicError } from "../music/errors";
import { releaseTts, reserveTts, settleTts } from "../music/ttsBudget";
import { directionTags, speakWithVoice } from "../music/voiceDesign";
import { blobRootOf, kernel } from "../kernelProcess.ts";
import { effectsFor } from "./extract.ts";
import { silentWav } from "./voice.ts";

// THE GAME LINES PRODUCER, BOUND (spark games WP3): the port of packages/producers/src/game-lines/define.ts over
// lib/music/voiceDesign.ts `speakWithVoice` - the role's cast voice, the line's direction as audio tags -
// behind the speech ceiling (lib/music/ttsBudget.ts: held before the vendor is touched, settled on what it billed,
// released when it billed nothing). An uncast narrator speaks in the catalog's narration voice (George, @gt/catalog
// partOptions DEFAULT_VOICE, dated: default voices expire 2026-12-31). A role with no cast voice is skipped by the ask
// and counted in its sentence; casting is ../games/cast.ts.
//
// THE ENGINE IS THE CAST'S (spark game-engine WP-V, @gt/domain/voiceCast speechOf): a voice is spoken on the engine and
// with the settings its audition was heard on, and the take records both. A role cast before that has neither and stays
// on eleven_v3, where it was chosen; a newer default never moves it.
//
// PRICE: per character of the text AS SENT (tags included: the vendor bills them), quoted through the kernel price
// table's speech row of that engine. Those rows declare no rate (ElevenLabs credits, read from the API per call), so a line
// is UNPRICED with the row's sentence, never $0 and never the v2 rate; the step carries a credit reason so a USD ceiling
// admits it, and the take records what the API said it consumed.
//
// A take lands through lib/games/land.ts (one locked read and write), appended to the line, never replacing one; its id derives from the job and the
// line, so a re-run finds it and speaks nothing twice. It carries the hash of the words it was spoken from
// (lib/games/takes.ts reads staleness off it). DRY: a silent take of the line's spoken length marked `dry`, the vendor
// never asked; a line holding only dry takes is still to be spoken, and a role in a dry voice is not cast.

export const GAME_LINES_LANE: ResourceLane = "cloud.elevenlabs";
/** Seconds one line takes on the vendor: illustrative. */
const LINE_SECONDS = 6;
/** A dry take's length: about 15 spoken characters a second. */
const CHARS_PER_SECOND = 15;

/** What the vendor is sent for a line: the direction's audio tags, then the words (speakWithVoice's own composition). */
export function sentText(l: Pick<Line, "text" | "direction">): string {
  const tags = directionTags(l.direction ?? "");
  return tags === "" ? l.text.trim() : `${tags} ${l.text.trim()}`;
}

export const billedChars = (l: Pick<Line, "text" | "direction">): number => [...sentText(l)].length;

/** A line's price: its billed characters through the price table's row for its engine. */
export function lineEstimate(chars: number, on: string = new Date().toISOString(), model: string = SPEECH_V3): Estimate {
  const q = quote({ provider: "elevenlabs-voice", model, usage: { character: chars }, on });
  return q.usd === null ? { seconds: LINE_SECONDS, usd: null, unpricedReason: q.note } : { seconds: LINE_SECONDS, usd: Math.round(q.usd * 1e6) / 1e6 };
}

/** The receipt's option: one unit is one character. */
export function linesOption(on: string = new Date().toISOString(), model: string = SPEECH_V3): ModelOption {
  const per = lineEstimate(1000, on, model);
  return {
    key: `game-lines/elevenlabs-voice/${model}`,
    lane: GAME_LINES_LANE,
    provider: "elevenlabs-voice",
    model,
    label: `game lines · ${model} · cast voices`,
    secondsPerUnit: LINE_SECONDS / 60,
    usdPerUnit: per.usd === null ? null : per.usd / 1000,
    ...(per.unpricedReason === undefined ? {} : { unpricedReason: per.unpricedReason }),
    src: "illustrative",
    basis: { seconds: { src: "illustrative", note: `one ${model} line, not yet measured` }, usd: { src: "real", note: per.unpricedReason ?? `the price table's ${model} row` } },
  };
}

/** What a line is spoken with: its role's cast or the narrator's, the narration voice for an uncast narrator, nothing for
 *  an uncast role - a DRY stand-in voice included: the vendor refuses its id, and one such line would fail the whole live job. */
export function voiceFor(g: Game, roleId: string): Speech | undefined {
  const cast = roleId === NARRATOR ? g.narrator : g.roles.find((r) => r.id === roleId);
  if (cast?.voiceId !== undefined && isCast(cast)) return speechOf({ voiceId: cast.voiceId, ...(cast.voice === undefined ? {} : { voice: cast.voice }) });
  return roleId === NARRATOR ? speechOf({ voiceId: DEFAULT_VOICE.voiceId }) : undefined;
}

export type LineWork = { readonly units: readonly Omit<LineUnit, "estimate">[]; readonly skipped: number; readonly chars: number };

/** The lines `scope` asks for: every line with no recorded take whose role has a voice, or one line for a new take. */
export function lineWork(g: Game, scope: LineScope): Result<LineWork> {
  const units: Omit<LineUnit, "estimate">[] = [];
  let skipped = 0;
  const add = (screenId: string, l: Line, s: Speech): void => {
    const engine = { ...(s.model === SPEECH_V3 ? {} : { model: s.model }), ...(s.settings === undefined ? {} : { settings: s.settings }) };
    units.push({ screenId, lineId: l.id, roleId: l.roleId, voiceId: s.voiceId, ...engine, text: l.text, ...(l.direction === undefined ? {} : { direction: l.direction }), chars: billedChars(l) });
  };
  if (scope.kind === "line") {
    const s = g.screens.find((x) => x.id === scope.screenId);
    const l = s?.lines.find((x) => x.id === scope.lineId);
    if (s === undefined || l === undefined) return err("not-found", `${g.slug} has no line ${scope.screenId}/${scope.lineId}`);
    const voice = voiceFor(g, l.roleId);
    if (voice === undefined) return err("refused", `${scope.screenId}/${scope.lineId} is spoken by ${l.roleId}, who has no cast voice yet`);
    add(s.id, l, voice);
  } else {
    const named = scope.screenIds;
    if (named !== undefined) for (const sid of named) if (!g.screens.some((s) => s.id === sid)) return err("not-found", `${g.slug} has no screen ${sid}`);
    for (const s of g.screens) {
      if (named !== undefined && !named.includes(s.id)) continue;
      for (const l of s.lines) {
        if (l.takes.some(isRecorded)) continue;
        const voice = voiceFor(g, l.roleId);
        if (voice === undefined) skipped += 1;
        else add(s.id, l, voice);
      }
    }
  }
  return ok({ units, skipped, chars: units.reduce((n, u) => n + u.chars, 0) });
}

/* ── The act ──────────────────────────────────────────────────────────────── */

/** One line spoken: production's is speakWithVoice; a test hands a fake, or a fake fetch under the real one. */
export type LinesEngines = { readonly speak?: typeof speakWithVoice };

const data = (x: unknown): EventData => JSON.parse(JSON.stringify(x)) as EventData;

/** The take a job makes of a line: one id per job and line, so a re-run finds its own. */
export const takeIdOf = (jobId: string, screenId: string, lineId: string): string => `t-${createHash("sha256").update(`${jobId}\u0000${screenId}\u0000${lineId}`).digest("hex").slice(0, 12)}`;

function fence(ctx: StepContext): void {
  const { slot, lease } = ctx.job;
  if (slot === undefined || lease === undefined) throw new AppError("conflict", `job ${ctx.job.id} holds no slot; game.json is not written`);
  const r = ctx.fx.tx("game.fence", (t) => assertFence(t, slot, lease.fence));
  if (!r.ok) throw r.error;
}

const speechOfUnit = (u: LineUnit): Speech => ({ voiceId: u.voiceId, model: u.model ?? SPEECH_V3, ...(u.settings === undefined ? {} : { settings: u.settings }) });

type Spoken = { readonly bytes: Uint8Array; readonly mime: string; readonly used?: number; readonly dry: boolean };

/** Live: the ceiling held, the vendor asked, the hold settled on what it billed. */
async function speakLive(e: LinesEngines, u: LineUnit): Promise<Spoken> {
  const hold = await reserveTts(u.chars);
  try {
    const r = await (e.speak ?? speakWithVoice)(u.text, { ...speechOfUnit(u), ...(u.direction === undefined ? {} : { direction: u.direction }) });
    if (!r.ok) throw r.error;
    await settleTts(hold, { characters: u.chars, model: speechOfUnit(u).model, voice: u.voiceId, outcome: "served", basis: "estimated" });
    return { bytes: r.value.bytes, mime: r.value.mime, dry: false, ...(r.value.credits.read === "unread" ? {} : { used: r.value.credits.used }) };
  } finally {
    await releaseTts(hold);
  }
}

async function lineAct(store: Store, e: LinesEngines, req: LinesRequest, u: LineUnit, ctx: StepContext): Promise<StepOutcome> {
  const at = `${u.screenId}/${u.lineId}`;
  const g = await readGame(req.slug);
  const line = g.screens.find((s) => s.id === u.screenId)?.lines.find((l) => l.id === u.lineId);
  if (line === undefined) return madePaid(data({ line: at, gone: `${at} is no longer in ${g.slug}` }), ctx);
  const takeId = takeIdOf(ctx.job.id, u.screenId, u.lineId);
  if (line.takes.some((t) => t.id === takeId)) return madePaid(data({ line: at, take: takeId, held: true }), ctx);
  if (line.text !== u.text || line.direction !== u.direction) return madePaid(data({ line: at, changed: `${at} was edited after the receipt; ask again for its new words` }), ctx);
  const speech = speechOfUnit(u);
  const spoken = await meteredCall<Spoken>(ctx, {
    provider: "elevenlabs-voice",
    model: speech.model,
    payload: { ...speech, text: sentText(u), chars: u.chars },
    estimate: u.estimate,
    stand: () => ({ bytes: silentWav(Math.max(1, u.chars / CHARS_PER_SECOND)), mime: "audio/wav", dry: true }),
    live: async () => {
      const v = await speakLive(e, u);
      return { value: v, ...(u.estimate.usd === null ? { unpriced: u.estimate.unpricedReason ?? "ElevenLabs credits" } : { usd: u.estimate.usd }) };
    },
  });
  const put = await blobStore(blobRootOf(store)).put(spoken.bytes, spoken.mime);
  if (!put.ok) throw put.error;
  const take: Take = { id: takeId, blobSha: put.value.sha256, voiceId: u.voiceId, chars: u.chars, at: new Date().toISOString(), textHash: lineHash(u), model: speech.model, ...(speech.settings === undefined ? {} : { settings: speech.settings }), ...(spoken.dry ? { dry: true as const } : {}) };
  fence(ctx);
  const landed = await landTake(req.slug, u.screenId, u.lineId, take);
  if (!landed.ok) {
    if (landed.error.code === "not-found") return madePaid(data({ line: at, gone: landed.error.message }), ctx);
    throw landed.error;
  }
  return madePaid(data({ line: at, take: takeId, sha: take.blobSha, voiceId: u.voiceId, chars: u.chars, dry: spoken.dry, ...(spoken.used === undefined ? {} : { creditsUsed: spoken.used }) }), ctx);
}

/* ── The binding ──────────────────────────────────────────────────────────── */

export function linesRequestOf(store: Store, jobId: string): Result<LinesRequest> {
  const page = queryEvents(store, { type: [LINES_REQUEST], subject: { kind: "job", id: jobId }, limit: 1 });
  if (!page.ok) return page;
  const ev = page.value.events[0];
  return ev === undefined ? err("not-found", `job ${jobId} carries no game lines request`) : parseLinesRequest(ev.data);
}

const processStore = (): Result<Store> => {
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
};

/** A vendor that may answer next time feeds the breaker; a ceiling is a money stop; anything else is the job's sentence. */
const vendorClass = (x: Error): "retry" | "money" | undefined => {
  if (x instanceof MusicError) return x.kind === "over-budget" ? "money" : x.kind === "rate-limited" || x.kind === "failed" ? "retry" : undefined;
  return undefined;
};

export function gameLinesProducer(o: { readonly store?: () => Result<Store>; readonly engines?: LinesEngines } = {}): Producer {
  const store = o.store ?? processStore;
  const e = o.engines ?? {};
  return defineGameLines(GAME_LINES_LANE, {
    request: (job) => {
      const s = store();
      return s.ok ? linesRequestOf(s.value, job.id) : s;
    },
    line: async (req, unit, ctx) => {
      try {
        const s = store();
        if (!s.ok) throw s.error;
        return await lineAct(s.value, e, req, unit, ctx);
      } catch (x) {
        if (isAppError(x) && x.code === "unavailable") return { kind: "vendor-failure", message: x.message };
        if (x instanceof Error) return failureOf(x, vendorClass);
        return { kind: "fatal", code: "internal", message: errorMessage(x) };
      }
    },
    health: vendorHealth(async () => (isMusicConfigured() ? { ok: true } : { ok: false, reason: "no ElevenLabs key is configured on this box" })),
  });
}

/** Drive one lines job on this process (a CLI after a confirm, a test): the worker's rules. */
export function driveLines(store: Store, jobId: string, o: { readonly dryOnly?: boolean; readonly engines?: LinesEngines } = {}): Promise<Result<RunReport>> {
  const producer = gameLinesProducer({ store: () => ok(store), ...(o.engines === undefined ? {} : { engines: o.engines }) });
  return runJob(effectsFor(store, store.location), producer, jobId, { dryOnly: o.dryOnly ?? dryOnlyFrom(process.env) });
}
