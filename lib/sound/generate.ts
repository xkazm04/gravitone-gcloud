// GENERATE — a GenerateRequest in, a filed take out. Server-only: it reaches
// lib/music/elevenlabs.ts, which reads the vendor key.
//
// NOTHING HERE TALKS TO THE VENDOR. Every render goes through the four
// functions lib/music already exports — composeDetailed (prompt, plan, section
// edit) and generateSfx — so the spend ceiling, the billed-on-failure rule, the
// greppable log line and the vendor error taxonomy are the ones the
// /api/music/* routes already live under (lib/music/elevenlabs.ts "THE
// CHOKEPOINT"). This file decides only WHAT to ask for, then files the bytes
// as a take through takes.ts, the same write an upload takes.
//
//   op "compose"       prompt (+ negative as a "No …" tail) at the requested
//                      length; stored for inpainting so the take can be
//                      section-edited later (app/api/music/compose/route.ts
//                      makes the same choice for the same reason).
//   op "plan"          the request's drafted plan when it carries one, else a
//                      free plan draft (lib/music draftPlan, zero seconds on
//                      the meter) rendered at once.
//   op "section-edit"  the source take's stored song + plan, kept sections by
//                      reference (./editPlan.ts); its parent is the source.
//   op "sfx"           text-to-SFX, 0.5–30 s, with the loop flag and the
//                      prompt influence (null = the vendor's default).
//   op "cue"           a Score cue's CueBrief (title, intent, bpm, style block
//                      and THE PICTURE it plays under) → lib/music/plan.ts
//                      cueToPlan → the wire plan, rendered stored for
//                      inpainting. The doctrine stays server-side, as
//                      app/api/music/generate/route.ts requires: the browser
//                      sends the cue, never a plan, and the length bought is the
//                      picture's. Filed origin "score" with {projectId, cueId},
//                      so a cue's takes outlive the tab (MUSIC-B; the ADR
//                      2026-08-29-score-take-persistence, option D).
//
// A SCORE TAKE STAYS A SCORE TAKE. A section edit of one inherits its
// {projectId, cueId} from the source (or, for a lab take adopted onto a cue,
// takes the request's), so a revision is listed under the cue it revises
// rather than falling off it.
//
// A HUNT LEAF IS UPDATED HERE TOO. A render that names huntId + nodeId lands
// on that node (takeIds, state rendered — or failed with the vendor's own
// sentence), so a hunt reads the same from the lab, the CLI and a reload.

import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { errorMessage } from "@gt/domain/errors";
import { composeDetailed, draftPlan, generateSfx, toWirePlan } from "@/lib/music/elevenlabs";
import { cueDurationS, cueToPlan } from "@/lib/music/plan";
import type { CueBrief, CuePicture, WirePlan } from "@/lib/music/types";

import { asWirePlan, buildEditPlan, EDIT_MODES, editSeconds, isGenChunk, planMs } from "./editPlan";
import { getTake, createTake, NEGATIVE_MAX, termsOf } from "./takes";
import { SoundError, storeRoot, withStore } from "./store";
import type { GenerateRequest, SoundKind, SoundTake } from "./types";

const OPS = ["compose", "plan", "section-edit", "sfx", "cue"] as const;
const ORIGINS = ["agent", "lab", "hunt", "score", "library"] as const;

/** The longest text a compose or an effect sends (the prompt with its negative tail). */
const PROMPT_MAX = 4100;

/** The vendor's windows, restated as the bounds a request is held to BEFORE
 *  anything is sent (lib/music/elevenlabs.ts states them for the wire). */
export const DURATION_BOUNDS: Record<SoundKind, { min: number; max: number }> = {
  music: { min: 3, max: 600 },
  sfx: { min: 0.5, max: 30 },
};

/** The longest a plan drafted from a prompt is asked for (a supplied plan keeps the music
 *  bound above). The vendor's own draft limit is not stated offline (lib/music/elevenlabs.ts
 *  validates 3 s..10 min for a whole plan), so a longer request is refused by name rather than
 *  drafted at this length and filed as a shorter take than the one asked for. */
export const PLAN_DRAFT_MAX_S = 300;

/** A Score cue's brief, held to the bounds app/api/music/generate/route.ts
 *  holds the same brief to, BEFORE anything is sent — the picture's length is
 *  the length bought, so every scene is bounded and so is their sum. */
function parseCueBrief(v: unknown): CueBrief {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new SoundError('op "cue" needs a "cue" brief object', 400);
  const c = v as Record<string, unknown>;
  const text = (x: unknown, field: string, max: number): string => {
    if (typeof x !== "string" || !x.trim()) throw new SoundError(`"cue.${field}" must be a non-empty string`, 400);
    if (x.length > max) throw new SoundError(`"cue.${field}" is over ${max} characters`, 400);
    return x.trim();
  };
  const num = (x: unknown, field: string, min: number, max: number): number => {
    if (typeof x !== "number" || !Number.isFinite(x) || x < min || x > max) throw new SoundError(`"cue.${field}" must be a number in ${min}..${max}`, 400);
    return x;
  };
  const words = (x: unknown, field: string): string[] => {
    if (x === undefined || x === null) return [];
    if (!Array.isArray(x) || x.some((s) => typeof s !== "string")) throw new SoundError(`"cue.${field}" must be an array of strings`, 400);
    if (x.length > 40) throw new SoundError(`"cue.${field}" is over 40 entries`, 400);
    return (x as string[]).map((s) => s.trim()).filter(Boolean);
  };
  const p = (c.picture && typeof c.picture === "object" ? c.picture : {}) as Record<string, unknown>;
  const raw = p.scenes;
  if (!Array.isArray(raw) || raw.length === 0) throw new SoundError('"cue.picture.scenes" must be a non-empty array — a cue is a span of film', 400);
  if (raw.length > 30) throw new SoundError('"cue.picture.scenes" is over 30 entries', 400);
  const scenes = raw.map((sc, i) => {
    const r = (sc && typeof sc === "object" ? sc : {}) as Record<string, unknown>;
    return {
      index: num(r.index, `picture.scenes[${i}].index`, 0, 10_000),
      slug: text(r.slug, `picture.scenes[${i}].slug`, 200),
      mood: text(r.mood, `picture.scenes[${i}].mood`, 200),
      startS: num(r.startS, `picture.scenes[${i}].startS`, 0, 36_000),
      durS: num(r.durS, `picture.scenes[${i}].durS`, 0, 600),
    };
  });
  const picture: CuePicture = {
    projectTitle: text(p.projectTitle, "picture.projectTitle", 200),
    logline: typeof p.logline === "string" ? p.logline.trim().slice(0, 600) : "",
    scenes,
  };
  const totalS = cueDurationS(picture);
  const { min, max } = DURATION_BOUNDS.music;
  if (totalS < min || totalS > max) throw new SoundError(`the picture totals ${totalS}s; a cue renders ${min}..${max}s`, 400);
  return {
    title: text(c.title, "title", 120),
    intent: text(c.intent, "intent", 2000),
    bpm: num(c.bpm, "bpm", 40, 220),
    styleBlock: words(c.styleBlock, "styleBlock"),
    avoid: words(c.avoid, "avoid"),
    picture,
  };
}

/** Hold a JSON body to GenerateRequest. Every refusal is a 400 naming the
 *  field — the route is a money route and a guessed default would be spend
 *  nobody asked for. */
export function parseGenerateRequest(body: unknown): GenerateRequest {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new SoundError("the request must be a JSON object", 400);
  const b = body as Record<string, unknown>;
  const kind = b.kind === "music" || b.kind === "sfx" ? b.kind : null;
  if (!kind) throw new SoundError('"kind" must be "music" or "sfx"', 400);
  if (b.provider !== "elevenlabs")
    throw new SoundError('"provider" must be "elevenlabs" — Suno is a manual round trip and Local is not installed', 400);
  const op = OPS.find((o) => o === b.op);
  if (!op) throw new SoundError(`"op" must be one of ${OPS.join(", ")}`, 400);
  if (kind === "sfx" && op !== "sfx") throw new SoundError('an sfx take is rendered with op "sfx"', 400);
  if (kind === "music" && op === "sfx") throw new SoundError('op "sfx" renders an effect; set kind "sfx"', 400);
  const origin = ORIGINS.find((o) => o === b.origin);
  if (!origin) throw new SoundError(`"origin" must be one of ${ORIGINS.join(", ")}`, 400);
  // A score take is a cue render or a revision of one; a cue render is always
  // a score take, filed under the project and cue it was rendered for.
  if (op === "cue" && origin !== "score") throw new SoundError('op "cue" is filed with origin "score"', 400);
  if (origin === "score" && op !== "cue" && op !== "section-edit")
    throw new SoundError('origin "score" is op "cue", or a "section-edit" of a score take', 400);
  // A Library render is a compose of a seed (app/library/audio): it can carry
  // its parent, draft and variation, and nothing else the other origins own.
  if (origin === "library" && op !== "compose") throw new SoundError('origin "library" is op "compose"', 400);
  const link = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : null);
  const projectId = link(b.projectId);
  const cueId = link(b.cueId);
  if (op === "cue" && (!projectId || !cueId))
    throw new SoundError('op "cue" needs "projectId" and "cueId" — the take is filed under the cue it scores', 400);
  const cue = op === "cue" ? parseCueBrief(b.cue) : null;

  const prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
  if (op !== "section-edit" && op !== "plan" && op !== "cue" && !prompt) throw new SoundError('"prompt" is required', 400);
  if (prompt.length > PROMPT_MAX) throw new SoundError(`"prompt" is over ${PROMPT_MAX} characters`, 400);
  const negative = (typeof b.negative === "string" && b.negative.trim()) || null;
  // The take files at most NEGATIVE_MAX of a negative (takes.ts); one longer would be sent whole
  // and kept cut, so the ledger would learn from a negative that was not the one sent.
  if (negative !== null && negative.length > NEGATIVE_MAX) throw new SoundError(`"negative" is over ${NEGATIVE_MAX} characters`, 400);
  // A compose and an effect send the negative as a "No …" tail (withNegative), so the bound is
  // on the text the vendor receives, not on the prompt alone.
  if (op === "compose" || op === "sfx") {
    const sent = withNegative(prompt, negative).length;
    if (sent > PROMPT_MAX) throw new SoundError(`"prompt" with its "No …" tail is ${sent} characters; the vendor takes ${PROMPT_MAX}`, 400);
  }

  const d = typeof b.durationS === "number" && Number.isFinite(b.durationS) ? b.durationS : NaN;
  const bounds = DURATION_BOUNDS[kind];
  if (op !== "section-edit" && op !== "cue" && !(d >= bounds.min && d <= bounds.max))
    throw new SoundError(`"durationS" must be ${bounds.min}..${bounds.max} seconds for ${kind}`, 400);

  const plan = b.plan === null || b.plan === undefined ? null : asWirePlan(b.plan);
  if (b.plan && !plan) throw new SoundError('"plan" is not a composition plan ({ chunks: [...] })', 400);
  if (op === "plan" && !plan && d > PLAN_DRAFT_MAX_S) throw new SoundError(`a plan drafted from a prompt runs at most ${PLAN_DRAFT_MAX_S}s; "durationS" is ${d}s`, 400);
  if (op === "plan" && !plan && !prompt) throw new SoundError('op "plan" needs a drafted "plan" or a "prompt" to draft one from', 400);
  // A drafted plan IS the length bought (the meter reads it, lib/music requestedSeconds), so the
  // bound is held on the plan, not on a `durationS` the render never reads.
  if (op === "plan" && plan) {
    if (plan.chunks.filter(isGenChunk).some((c) => !(c.duration_ms > 0))) throw new SoundError('every "plan" section needs a positive duration_ms', 400);
    const planS = planMs(plan) / 1000;
    if (planS < bounds.min || planS > bounds.max) throw new SoundError(`the plan totals ${planS}s; a ${kind} plan renders ${bounds.min}..${bounds.max}s`, 400);
  }

  const sourceTakeId = typeof b.sourceTakeId === "string" && b.sourceTakeId ? b.sourceTakeId : null;
  const editModes = Array.isArray(b.editModes) ? b.editModes.filter((x): x is string => typeof x === "string") : null;
  if (op === "section-edit") {
    if (!sourceTakeId) throw new SoundError('a section edit needs "sourceTakeId"', 400);
    if (!editModes || !editModes.length) throw new SoundError('a section edit needs "editModes", one per section', 400);
    // The plan reads a word it does not know as "keep" (editPlan.ts modeOf), so a typo'd mode
    // would buy a render of sections nobody asked to change. Refused by name instead.
    const unknown = editModes.filter((m) => !(EDIT_MODES as readonly string[]).includes(m));
    if (unknown.length) throw new SoundError(`unknown edit mode(s): ${unknown.map((m) => JSON.stringify(m)).join(", ")} (one of ${EDIT_MODES.join(", ")})`, 400);
    if (editModes.every((m) => m === "keep")) throw new SoundError("every section is kept — there is nothing to render", 400);
  }
  // prompt_influence is the SFX endpoint's own knob (lib/music/elevenlabs.ts
  // generateSfx: 0..1). On a music op it would be a field nothing reads, so it
  // is refused there rather than silently dropped.
  let promptInfluence: number | null = null;
  if (b.promptInfluence !== null && b.promptInfluence !== undefined) {
    if (kind !== "sfx") throw new SoundError('"promptInfluence" applies to sfx only', 400);
    const pi = b.promptInfluence;
    if (typeof pi !== "number" || !Number.isFinite(pi) || pi < 0 || pi > 1) throw new SoundError('"promptInfluence" must be 0..1, or null for the vendor default', 400);
    promptInfluence = pi;
  }
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : []);
  const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const strOrNull = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    kind,
    provider: "elevenlabs",
    op,
    prompt,
    negative,
    durationS: cue ? cueDurationS(cue.picture) : Number.isFinite(d) ? d : 0,
    loop: typeof b.loop === "boolean" ? b.loop : null,
    promptInfluence,
    technique: strs(b.technique),
    terms: termsOf(b.terms),
    tempoBpm: numOrNull(b.tempoBpm),
    key: strOrNull(b.key),
    origin,
    cue,
    projectId,
    cueId,
    sourceTakeId,
    editModes,
    plan,
    huntId: strOrNull(b.huntId),
    nodeId: strOrNull(b.nodeId),
    title: strOrNull(b.title),
    use: strOrNull(b.use),
    aim: strOrNull(b.aim),
    parentId: origin === "library" ? strOrNull(b.parentId) : null,
    draftId: origin === "library" ? strOrNull(b.draftId) : null,
    variation: origin === "library" ? variationOf(b.variation) : null,
  };
}

/** A fan-out's one change, as the Library names it; absent when malformed. */
function variationOf(v: unknown): { axis: string; diff: string[] } | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.axis !== "string" || !o.axis.trim()) return null;
  const diff = Array.isArray(o.diff) ? o.diff.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
  return { axis: o.axis.trim().slice(0, 80), diff };
}

/** ElevenLabs' prompt mode has no exclude field (only a plan chunk does), so a
 *  negative rides as a closing "No …" sentence — the Library's own dialect for
 *  this vendor (app/library/audio/book.ts#compose). */
export function withNegative(prompt: string, negative: string | null): string {
  if (!negative) return prompt;
  const items = negative.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
  if (!items.length) return prompt;
  return `${prompt.replace(/\s+$/, "")}${/[.!?]$/.test(prompt.trim()) ? "" : "."} No ${items.join(", no ")}.`;
}

function titleFor(req: GenerateRequest): string {
  if (req.title) return req.title.slice(0, 200);
  if (req.cue) return req.cue.title.slice(0, 200);
  const terms = [...req.terms.genre, ...req.terms.mood].slice(0, 2).join(" · ") || req.terms.sfxCategory;
  const head = terms || req.prompt.split(/[.,\n]/)[0].trim().slice(0, 48) || "take";
  return `${head} — ${req.op}`;
}

type Rendered = {
  b64: string;
  mime: string;
  songId: string | null;
  plan: WirePlan | null;
  durationS: number;
  parentId: string | null;
  prompt: string;
  /** The Score cue the take belongs to, when it belongs to one. */
  link: { projectId: string | null; cueId: string | null };
};

const NO_LINK = { projectId: null, cueId: null };

async function render(req: GenerateRequest): Promise<Rendered> {
  switch (req.op) {
    case "compose": {
      const prompt = withNegative(req.prompt, req.negative);
      const out = await composeDetailed({ prompt, lengthMs: Math.round(req.durationS * 1000), storeForInpainting: true });
      return { b64: out.audio.b64, mime: out.audio.mime, songId: out.songId, plan: out.plan, durationS: req.durationS, parentId: req.parentId ?? null, prompt: req.prompt, link: NO_LINK };
    }
    case "cue": {
      // cueToPlan throws MusicError("bad-request") for a cue it will not brief;
      // the route answers that 400 with nothing sent.
      const brief = req.cue!;
      const wire = toWirePlan(cueToPlan(brief));
      const out = await composeDetailed({ plan: wire, storeForInpainting: true });
      return {
        b64: out.audio.b64,
        mime: out.audio.mime,
        songId: out.songId,
        plan: out.plan ?? wire,
        durationS: cueDurationS(brief.picture),
        parentId: null,
        prompt: brief.intent,
        link: { projectId: req.projectId ?? null, cueId: req.cueId ?? null },
      };
    }
    case "plan": {
      const plan =
        (req.plan as WirePlan | null) ??
        (await draftPlan({ prompt: req.prompt, lengthMs: Math.round(req.durationS * 1000), negativeStyle: req.negative ?? undefined }));
      const out = await composeDetailed({ plan, storeForInpainting: true });
      return { b64: out.audio.b64, mime: out.audio.mime, songId: out.songId, plan: out.plan ?? plan, durationS: planMs(plan) / 1000, parentId: null, prompt: req.prompt, link: NO_LINK };
    }
    case "section-edit": {
      const source = await getTake(req.sourceTakeId!);
      const plan = asWirePlan(source.plan);
      if (!source.songId || !plan)
        throw new SoundError(`take ${source.id} has no stored song and plan to edit; re-render it with op "compose" or "plan"`, 409);
      const gen = plan.chunks.filter(isGenChunk);
      if (req.editModes!.length > gen.length)
        throw new SoundError(`take ${source.id} has ${gen.length} sections; ${req.editModes!.length} edit modes were sent`, 400);
      // Replacement texts, when the caller sent a plan of the same sections.
      const texts = req.plan ? (req.plan as WirePlan).chunks.filter(isGenChunk).map((c) => c.text) : [];
      const edit = buildEditPlan(plan, source.songId, req.editModes!, texts);
      if (editSeconds(plan, req.editModes!) <= 0) throw new SoundError("every section is kept — there is nothing to render", 400);
      const out = await composeDetailed({ plan: edit, storeForInpainting: true });
      return {
        b64: out.audio.b64,
        mime: out.audio.mime,
        songId: out.songId,
        plan: out.plan ?? edit,
        durationS: planMs(plan) / 1000,
        parentId: source.id,
        prompt: req.prompt || source.prompt,
        // The source's cue when it has one; else the cue the request revises it
        // for (an adopted lab take revised from the Score step).
        link: source.cueId
          ? { projectId: source.projectId, cueId: source.cueId }
          : { projectId: req.projectId ?? null, cueId: req.cueId ?? null },
      };
    }
    case "sfx": {
      const prompt = withNegative(req.prompt, req.negative);
      const out = await generateSfx({
        text: prompt,
        durationSeconds: req.durationS,
        loop: req.loop ?? undefined,
        promptInfluence: req.promptInfluence ?? undefined,
      });
      return { b64: out.audio.b64, mime: out.audio.mime, songId: null, plan: null, durationS: req.durationS, parentId: null, prompt: req.prompt, link: NO_LINK };
    }
  }
}

/** Mark a hunt node, if the render belongs to one. A missing hunt or node is
 *  not an error for the render — the take is filed either way. */
async function markNode(req: GenerateRequest, takeId: string | null, error: string | null): Promise<void> {
  if (!req.huntId || !req.nodeId) return;
  await withStore(async (tx) => {
    const file = await tx.get("hunts");
    const node = file.hunts.find((h) => h.id === req.huntId)?.nodes.find((n) => n.id === req.nodeId);
    if (!node) return;
    if (takeId) {
      node.takeIds = [...node.takeIds.filter((x) => x !== takeId), takeId];
      node.state = "rendered";
      node.error = null;
    } else {
      node.state = "failed";
      node.error = error;
    }
    tx.touch("hunts");
  });
}

const CUE_TECHNIQUES = ["section-plan-as-the-brief", "sonic-style-vocabulary", "duration-and-tempo-locking"];

/** Where a clip the vendor SERVED waits when the store refuses to file it. The bytes exist only in
 *  this process until createTake lands them, and a retry would buy the render again, so a refusal
 *  parks the Rendered here, keyed by the request, and the next identical request files it WITHOUT
 *  calling the vendor. A parked clip nobody retries stays: it is billed audio, not scratch. */
const parkedAt = (req: GenerateRequest): string => path.join(storeRoot(), "unfiled", `${createHash("sha256").update(JSON.stringify(req)).digest("hex").slice(0, 32)}.json`);

async function parkedRender(file: string): Promise<Rendered | null> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch (e) {
    // Nothing parked is the usual answer. Anything else is a clip that was BILLED and cannot be
    // read back: the caller renders again, so the operator is told which file held the first one.
    if (!(e instanceof Error && Reflect.get(e, "code") === "ENOENT")) console.warn(`[music] the parked clip ${file} did not read (${errorMessage(e)}); this request renders again`);
    return null;
  }
  try {
    const v = JSON.parse(raw) as Partial<Rendered>;
    if (typeof v.b64 === "string" && typeof v.mime === "string" && typeof v.durationS === "number" && typeof v.prompt === "string") return v as Rendered;
    console.warn(`[music] the parked clip ${file} is not a render; this request renders again`);
    return null;
  } catch (e) {
    console.warn(`[music] the parked clip ${file} does not parse (${errorMessage(e)}); this request renders again`);
    return null;
  }
}

export async function generateTake(req: GenerateRequest, now = new Date()): Promise<SoundTake> {
  const parked = parkedAt(req);
  let r: Rendered;
  try {
    r = (await parkedRender(parked)) ?? (await render(req));
  } catch (e) {
    const msg = errorMessage(e);
    await markNode(req, null, msg).catch(() => undefined);
    throw e;
  }
  const bytes = Buffer.from(r.b64, "base64");
  let filed: { take: SoundTake };
  try {
    filed = await fileTake(req, r, bytes, now);
  } catch (e) {
    await mkdir(path.dirname(parked), { recursive: true }).then(() => writeFile(parked, JSON.stringify(r))).catch(() => undefined);
    if (e instanceof SoundError && e.status < 500) throw e;
    throw new SoundError(`the sound store refused the clip the vendor served (${errorMessage(e)}); it is kept and filed on the next try without a new render`, 503);
  }
  await rm(parked, { force: true }).catch(() => undefined);
  await markNode(req, filed.take.id, null);
  return filed.take;
}

async function fileTake(req: GenerateRequest, r: Rendered, bytes: Buffer, now: Date): Promise<{ take: SoundTake }> {
  return createTake(
    {
      kind: req.kind,
      title: titleFor(req),
      provider: "elevenlabs",
      op: req.op,
      origin: req.origin,
      // A cue is briefed by the doctrine whatever the caller listed: these are
      // the techniques cueToPlan applies, the axis the ledger learns along.
      technique: req.op === "cue" && !req.technique.length ? CUE_TECHNIQUES : req.technique,
      prompt: r.prompt,
      negative: req.negative,
      terms: req.terms,
      tempoBpm: req.cue ? req.cue.bpm : req.tempoBpm,
      key: req.key,
      durationS: r.durationS,
      loop: req.kind === "sfx" ? req.loop : null,
      parentId: r.parentId,
      draftId: req.draftId ?? null,
      variation: req.variation ?? null,
      huntId: req.huntId,
      nodeId: req.nodeId,
      use: req.use ?? null,
      aim: req.aim ?? null,
      songId: r.songId,
      plan: r.plan,
      editModes: req.op === "section-edit" ? req.editModes : null,
      projectId: r.link.projectId,
      cueId: r.link.cueId,
    },
    { bytes, mime: r.mime, name: `${req.op}.mp3` },
    now,
  );
}

