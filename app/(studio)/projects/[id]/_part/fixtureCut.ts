import "server-only";

import { recipeById } from "@gt/catalog/recipes";
import type { BlobRef } from "@gt/domain/blob";
import { err, ok, type Result } from "@gt/domain/errors";
import { finishOpLabel, type AdAspect, type CredentialsView, type AdFinishData, type ClipView, type CutData, type CutOp, type ExportLoudness, type ExportView, type FinishRow, type PartActKind, type PartActView, type PartVerdict, type TimelineData } from "@gt/domain/partView";

import { compileCut, cutDocumentHash, type CutDocument } from "@/lib/cut/cutDocument";
import { compileCredentials, credentialsDigest } from "@/lib/cut/credentials";
import type { CredentialInputs } from "@/lib/parts/credentialsRead";
import { deriveTimeline, turnsOf, type CutClip, type DerivedCut, type OwnerStep } from "@/lib/cut/deriveTimeline";
import { finishLine } from "@/lib/cut/finishLine";
import { finishRule } from "@/lib/parts/verdict";
import { descopedInCut, heldBy } from "@/lib/parts/claimTrace";
import { usesIn } from "./claimUses.ts";
import { standingIn } from "./fixtureResearch.ts";
import { drawnStart, nudgeOffsets, offsetFrom, shownStatus, type Offsets } from "@/lib/cut/offsets";
import { AD_RUNTIME_RANGE, type AdsFinishData, type AdsShotsData } from "@/lib/ads/types";
import { editPoints, musicGaps } from "@/lib/cut/edits";
import type { AdRenderRecord } from "@/lib/ads/types";
import { AD_ASPECTS, AD_ASPECT_PX, AD_LOUDNESS_TARGET_LUFS, AD_LOUDNESS_TOLERANCE_LU, adFinishChecks, seedFinish, shotRows, superFor } from "@/lib/cut/ads/finish";

import type { Ctx } from "./fixture.ts";
import { engineOf, heldTakes, unitsOf, verdictFor, type ScoreRec } from "./fixtureScoreRecs.ts";
import { explainerCut } from "./fixtureExplainer.ts";
import { asObj, type KCtx, type KindModule, type Obj, type Recs } from "./kinds.ts";
import { keyOfKind } from "./fixtureAlbum.ts";
import { researchRecords } from "./realResearch.ts";
import { scriptRecords } from "./realScript.ts";

// THE CUT PART (L40; STEPS-DESIGN §2 cut). The film's lanes over one clock with the score, its
// finish line, the sync bench, and the animatic export; the ad's finish; the explainer's cut over
// its strips and voice. The intelligence is v1's, called: `deriveTimeline` (missing reasons per
// block, the act-two turn), `finishLine` (seven checks, pass/fail/unmeasured, deny sentences
// verbatim), `nudgeOffsets` (a pure step over the previous offsets - the batch bug it fixed
// stays fixed), `editPoints`/`musicGaps`, `compileCut` + `cutDocumentHash` (a deterministic EDL),
// the ads `adFinishChecks` (clips and CTA block; the bed is `unmeasured` without a take, never a
// fail; loudness ±1 LU around -14).
//
// What changed from v1:
//   · the 50-deep SESSION undo of offsets (useCut.ts) is the part's op log: a nudge survives a
//     reload and ⌫ undoes it from any tab;
//   · "export animatic" POSTed data: URLs with no job and no price; it is a part act behind a
//     receipt, its output an mp4 blob, and the export row names the EDL digest it was cut from;
//   · v1's Cut fell back to Glass Harbor's hand-typed cut for one seeded project. There is no
//     fixture fallback: no frames record is an empty cut and an upstream break.

/** A stored export. The measured fields are the render's own (lib/producers/cut.ts landCut): read
 *  loose, since a record written before they existed has none. */
export type ExportRec = {
  readonly id: string;
  readonly at: number;
  readonly mode: "dry" | "live";
  readonly label: string;
  readonly hash: string;
  readonly blob?: BlobRef;
  readonly aspect?: AdAspect;
  readonly loudness?: unknown;
  readonly hasAudio?: boolean;
  readonly unreachable?: unknown;
  readonly drawn?: unknown;
  readonly plannedS?: unknown;
  readonly measuredS?: unknown;
  /** The credentials compiled with the export (tiger L1) - the real side stores `{ blob, digest }`
   *  (lib/producers/cut.ts), this side the digest alone. */
  readonly credentials?: string | { readonly digest: string; readonly blob?: BlobRef };
};
export type CutRec = { readonly offsets: Offsets; readonly exports: readonly ExportRec[]; readonly finish: AdsFinishData | null };

type Face = "timeline" | "explainer" | "finish";
const face = (ctx: Ctx): Face => (ctx.project.discipline === "ads" ? "finish" : recipeById(ctx.project.recipe)?.family === "explainer" ? "explainer" : "timeline");

/* ── the derived cut ──────────────────────────────────────────────────────── */

/** The cut as lib/cut derives it from this project's records - or the explainer's own. */
export function derivedOf(ctx: KCtx): DerivedCut {
  if (face(ctx) === "explainer") return explainerCut(ctx);
  const score = ctx.rec("score");
  const units = unitsOf(ctx.records());
  // The held takes go in as `takes` (cue -> its content address), NOT as `storeTakeIds`: given a
  // store listing, deriveTimeline builds the v1 sound route's URL with a CLIENT function
  // (lib/sound/client.ts takeFileUrl), which throws on the server. A pointer not in hand is then
  // the store's "gone", said in v1's own words.
  const held = heldTakes(score);
  const takes: Record<string, string> = {};
  for (const spot of score.spots ?? []) {
    const t = spot.activeTakeId === undefined ? undefined : score.takes[spot.activeTakeId];
    if (t !== undefined && held.has(t.id)) takes[spot.id] = t.blob === undefined ? `dry:${t.id}` : `sha256:${t.blob.sha256}`;
  }
  const cut = deriveTimeline({
    projectId: ctx.project.id,
    project: ctx.project.targetS === null ? null : { title: ctx.project.title, logline: "", targetS: ctx.project.targetS },
    units,
    spots: score.spots === null ? null : [...score.spots],
    takes,
    storeTakeIds: null,
  });
  return { ...cut, clips: cut.clips.map((c) => (c.why === "sound store not read" ? { ...c, why: "take gone from the store" } : c)) };
}

const OWNER_KIND: Readonly<Record<OwnerStep, string>> = { frames: "frames", score: "score", script: "script" };
/** The part key that clears an owner, if this project plans one (explainer voice is `voice`). */
function ownerKey(ctx: KCtx, owner: OwnerStep | undefined, track?: CutClip["track"]): string | null {
  if (owner === undefined) return null;
  const kind = face(ctx) === "explainer" ? (track === "vo" || owner === "script" ? "voice" : owner === "frames" ? "strips" : OWNER_KIND[owner]) : OWNER_KIND[owner];
  return keyOfKind(ctx, kind);
}

const blobOf = (src: string | undefined): string | undefined => (src?.startsWith("sha256:") === true ? src.slice(7) : undefined);

function takeBlob(score: ScoreRec, cueId: string): string | undefined {
  const spot = score.spots?.find((x) => x.id === cueId);
  const t = spot?.activeTakeId === undefined ? undefined : score.takes[spot.activeTakeId];
  return t?.blob?.sha256;
}

const finite = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** The loudness a render stored, as the row reads it. An animatic carries its acceptance at the
 *  youtube profile; an ad's is held to -14 LUFS within a tolerance (finish.ts), judged here. */
function loudnessOf(e: ExportRec): ExportLoudness | undefined {
  const raw = e.loudness;
  if (typeof raw !== "object" || raw === null) return undefined;
  const x = asObj(raw);
  const lufs = finite(x["integratedLufs"]);
  const acc = typeof x["acceptance"] === "object" && x["acceptance"] !== null ? asObj(x["acceptance"]) : undefined;
  const reasons = acc !== undefined && Array.isArray(acc["reasons"]) ? acc["reasons"].filter((r): r is string => typeof r === "string") : [];
  const adJudged = e.aspect !== undefined && lufs !== null && Math.abs(lufs - AD_LOUDNESS_TARGET_LUFS) > AD_LOUDNESS_TOLERANCE_LU;
  const verdict = acc !== undefined ? (acc["verdict"] === "fail" ? "fail" : "pass") : lufs === null ? undefined : adJudged ? "fail" : "pass";
  return {
    integratedLufs: lufs,
    truePeakDb: finite(x["truePeakDb"]),
    ...(verdict === undefined ? {} : { verdict }),
    ...(acc !== undefined ? { reasons } : adJudged ? { reasons: [`loudness ${lufs.toFixed(1)} LUFS outside ${AD_LOUDNESS_TARGET_LUFS - AD_LOUDNESS_TOLERANCE_LU}..${AD_LOUDNESS_TARGET_LUFS + AD_LOUDNESS_TOLERANCE_LU}`] } : {}),
    ...(typeof x["unmeasured"] === "string" ? { unmeasured: x["unmeasured"] } : {}),
  };
}

const unreachableOf = (raw: unknown): string[] | undefined =>
  Array.isArray(raw)
    ? raw.map((u) => {
        const x = asObj(typeof u === "object" && u !== null ? u : {});
        const ref = [x["unitRef"], x["clipId"], x["takeId"]].find((r): r is string => typeof r === "string");
        return `${ref === undefined ? "" : `${ref}: `}${typeof x["why"] === "string" ? x["why"] : "not reachable"}`;
      })
    : undefined;

function exportView(e: ExportRec): ExportView {
  const loudness = loudnessOf(e);
  const unreachable = unreachableOf(e.unreachable);
  const plannedS = finite(e.plannedS);
  return {
    id: e.id,
    at: new Date(e.at).toISOString(),
    mode: e.mode,
    label: e.label,
    ...(e.blob === undefined ? {} : { blob: e.blob.sha256, bytes: e.blob.bytes }),
    ...(loudness === undefined ? {} : { loudness }),
    ...(unreachable === undefined ? {} : { unreachable }),
    ...(typeof e.drawn === "string" ? { drawn: e.drawn } : {}),
    ...(plannedS === null ? {} : { plannedS }),
    ...(e.measuredS === undefined ? {} : { measuredS: finite(e.measuredS) }),
    ...(e.credentials === undefined ? {} : { credentials: typeof e.credentials === "string" ? e.credentials : e.credentials.digest }),
  };
}

/** The newest landed ad render, as finish.ts reads a render: what it measured, nothing it did not.
 *  A dry render measured nothing, so its loudness check stays unmeasured. */
function renderedOf(c: CutRec): AdRenderRecord | null {
  const e = c.exports.filter((x) => x.aspect !== undefined).at(-1);
  if (e === undefined || e.aspect === undefined) return null;
  const l = loudnessOf(e);
  return {
    exportId: e.id,
    projectId: "",
    aspect: e.aspect,
    status: "done",
    error: null,
    durationS: finite(e.measuredS),
    createdAt: e.at,
    finishedAt: e.at,
    ...(l === undefined || l.integratedLufs === null ? {} : { loudness: { integratedLufs: l.integratedLufs, truePeakDb: l.truePeakDb } }),
    ...(typeof e.hasAudio === "boolean" ? { hasAudio: e.hasAudio } : {}),
  };
}

/** The cut as an EDL, compiled over this side's records (the credentials lane reads it too). */
export function documentOf(ctx: KCtx, cut: DerivedCut, offsets: Offsets): CutDocument {
  const score = ctx.rec("score");
  const takes: Record<string, string> = {};
  for (const s of score.spots ?? []) {
    const b = takeBlob(score, s.id);
    if (b !== undefined) takes[s.id] = `sha256:${b}`;
  }
  return compileCut(cut, offsets, takes);
}
const docHash = (ctx: KCtx, cut: DerivedCut, offsets: Offsets): string => cutDocumentHash(documentOf(ctx, cut, offsets));

/** The cut's credentials now (lib/cut/credentials.ts) over this side's step records - research and
 *  script added where the side keeps them as working records - or null for an ad's finish. */
export function credentialsOf(ctx: KCtx, inputs: CredentialInputs): CredentialsView | null {
  if (face(ctx) === "finish") return null;
  const records = new Map([...Object.entries({ ...researchRecords(ctx.rec("research")), ...scriptRecords(ctx.rec("script")) }), ...ctx.records()]);
  const c = compileCredentials(documentOf(ctx, derivedOf(ctx), ctx.rec("cut").offsets), records, inputs.logs, inputs.jobs, inputs.packets);
  return { digest: credentialsDigest(c), credentials: c };
}

/** The explainer plans no score: its finish line holds no music rows. */
function rowsOf(ctx: KCtx, cut: DerivedCut, offsets: Offsets): FinishRow[] {
  const music = face(ctx) !== "explainer";
  return finishLine(cut, offsets)
    .filter((r) => music || (r.id !== "coverage" && r.id !== "takes"))
    .map((r) => ({ id: r.id, label: r.label, value: r.value, target: r.target, verdict: r.verdict, owner: ownerKey(ctx, r.owner), ...(r.deny === undefined ? {} : { deny: r.deny }) }));
}

function timeline(ctx: KCtx, c: CutRec): TimelineData {
  const cut = derivedOf(ctx);
  const score = ctx.rec("score");
  const clips: ClipView[] = cut.clips.map((x) => {
    const blob = x.track === "music" ? takeBlob(score, x.ref) : blobOf(x.src);
    return {
      id: x.id,
      track: x.track,
      label: x.label,
      startS: x.startS,
      drawnS: drawnStart(c.offsets, x),
      durS: x.durS,
      status: shownStatus(c.offsets, x),
      ...(x.why === undefined ? {} : { why: x.why }),
      ...(x.note === undefined ? {} : { note: x.note }),
      owner: ownerKey(ctx, x.owner, x.track),
      offsetMs: offsetFrom(c.offsets, x),
      ...(blob === undefined ? {} : { blob }),
    };
  });
  const pictures = cut.clips.filter((x) => x.track === "video");
  return {
    face: "timeline",
    origin: cut.origin === "project" ? "project" : "empty",
    totalS: cut.totalS,
    targetS: cut.targetS,
    fps: 25,
    music: face(ctx) !== "explainer",
    scenes: cut.scenes.map((s) => ({ id: s.id, index: s.index, label: s.label, mood: s.mood, startS: s.startS, durS: s.durS })),
    clips,
    edits: editPoints(cut, c.offsets),
    gaps: face(ctx) === "explainer" ? [] : musicGaps(cut),
    turn: turnsOf(cut.scenes)[0] ?? null,
    ...(turnsOf(cut.scenes).length > 1 ? { moreTurns: turnsOf(cut.scenes).slice(1) } : {}),
    finish: rowsOf(ctx, cut, c.offsets),
    unplaced: cut.unplaced.map((u) => ({ label: u.label, why: u.why, owner: ownerKey(ctx, u.owner) })),
    monitor: Object.fromEntries(
      cut.scenes.map((s) => {
        const f = cut.frames[s.id];
        const pic = pictures.find((p) => p.ref === s.id);
        const blob = blobOf(pic?.src);
        const placed = pic !== undefined && pic.status !== "missing";
        // The address the monitor draws: the blob door for a blob, else the plate's own URL (a dry
        // stand-in's public still, a v1 plate's data: URL) - never a `dry:` take pointer.
        const own = placed ? pic.src : undefined;
        const url = blob !== undefined ? `/api/blob/${blob}` : own !== undefined && (own.startsWith("/") || own.startsWith("data:image/")) ? own : undefined;
        return [s.id, { title: s.label, line: f?.line ?? pic?.note ?? "", kind: f?.kind ?? s.mood, placed, ...(blob === undefined ? {} : { blob }), ...(url === undefined ? {} : { url }) }];
      }),
    ),
    exports: c.exports.filter((e) => e.aspect === undefined).map(exportView),
    docHash: docHash(ctx, cut, c.offsets),
  };
}

/* ── the ad's finish ──────────────────────────────────────────────────────── */

function adBasis(ctx: KCtx, c: CutRec) {
  const script = ctx.rec("script");
  const scenario = script.scenarios.find((x) => x.id === script.picked) ?? null;
  if (scenario === null) return null;
  const raw = ctx.records().get("ads-shots");
  // The frames part's record through its door (verdict.ts reads it the same way); v1's
  // `shotRows` keys a clip by `clipId`, the server record by `id` - both are carried.
  const shots = raw === undefined ? null : ({ ...raw, shots: Object.fromEntries(Object.entries((raw["shots"] ?? {}) as Record<string, Obj>).map(([k, v]) => [k, { ...v, clips: ((v["clips"] ?? []) as Obj[]).map((x) => ({ clipId: x["id"], ...x })) }])) } as AdsShotsData);
  const tpl = ctx.project.recipe.endsWith("ad-spot-30") ? "ad-spot-30" : "ad-social-15";
  const finish = c.finish ?? seedFinish(scenario, ctx.rec("research").brief, tpl);
  const rows = shotRows(scenario, shots);
  const bed = ctx.rec("score").bed;
  return { scenario, finish, rows, range: AD_RUNTIME_RANGE[tpl], musicTakeId: bed !== null && bed.scenarioId === scenario.id ? bed.activeTakeId : null };
}

function adFinish(ctx: KCtx, c: CutRec): AdFinishData {
  const b = adBasis(ctx, c);
  if (b === null) return { face: "finish", scenario: null, shots: [], endCard: { cta: "", line: "", holdS: 2 }, aspects: [], checks: [], runtimeS: 0, targetS: ctx.project.targetS };
  const checks = adFinishChecks({ rows: b.rows, finish: b.finish, range: b.range, musicTakeId: b.musicTakeId, rendered: renderedOf(c) });
  const latest = (a: AdAspect) => c.exports.filter((e) => e.aspect === a).at(-1) ?? null;
  return {
    face: "finish",
    scenario: { id: b.scenario.id, title: b.scenario.title },
    shots: b.rows.map((r) => ({ id: r.spec.id, durationS: r.spec.durationS, image: r.spec.image, clip: r.clipId !== null, super: superFor(b.finish, r.spec) ?? "" })),
    endCard: { cta: b.finish.endCard.cta, line: b.finish.endCard.line ?? "", holdS: b.finish.endCard.holdS },
    aspects: AD_ASPECTS.map((a) => {
      const e = latest(a);
      return { aspect: a, on: b.finish.aspects.includes(a), px: AD_ASPECT_PX[a], export: e === null ? null : exportView(e) };
    }),
    checks: checks.map((x) => ({ id: x.id, label: x.label, value: x.value, target: x.target, verdict: x.verdict, blocking: x.blocks === true, ...(x.deny === undefined ? {} : { deny: x.deny }) })),
    runtimeS: b.rows.reduce((t, r) => t + (r.trimS ?? r.spec.durationS), 0) + b.finish.endCard.holdS,
    targetS: ctx.project.targetS,
  };
}

/* ── ops ──────────────────────────────────────────────────────────────────── */

const no = (m: string): Result<never> => err("invalid", m);
/** v1's bench nudged ±50 ms; a nudge past five seconds is a re-edit, not sync. */
const MAX_NUDGE_MS = 5000;

function apply(ctx: KCtx, c: CutRec, op: CutOp): Result<CutRec> {
  if (op.op === "nudge" || op.op === "snap") {
    if (face(ctx) === "finish") return no(`${op.op} is a timeline op`);
    const clip = derivedOf(ctx).clips.find((x) => x.id === op.clipId);
    if (clip === undefined) return no(`no clip ${op.clipId} on this cut`);
    if (op.op === "snap") return offsetFrom(c.offsets, clip) === 0 ? no(`${clip.label} is on its mark`) : ok({ ...c, offsets: { ...c.offsets, [clip.id]: 0 } });
    if (!Number.isInteger(op.ms) || op.ms === 0 || Math.abs(op.ms) > MAX_NUDGE_MS) return no(`a nudge is a whole number of ms within ±${MAX_NUDGE_MS}`);
    return ok({ ...c, offsets: nudgeOffsets(c.offsets, clip, op.ms) });
  }
  const b = adBasis(ctx, c);
  if (b === null) return no("no scenario picked");
  const f = b.finish;
  switch (op.op) {
    case "super":
      if (!b.scenario.shots.some((x) => x.id === op.shotId)) return no(`no shot ${op.shotId}`);
      return ok({ ...c, finish: { ...f, supers: { ...f.supers, [op.shotId]: op.text.trim() === "" ? null : op.text } } });
    case "end-card":
      return ok({ ...c, finish: { ...f, endCard: { ...f.endCard, [op.field]: op.field === "line" && op.value.trim() === "" ? null : op.value } } });
    case "end-hold":
      return op.holdS >= 0.5 && op.holdS <= 10 ? ok({ ...c, finish: { ...f, endCard: { ...f.endCard, holdS: Math.round(op.holdS * 10) / 10 } } }) : no("an end card holds 0.5-10 s");
    case "aspect": {
      const has = f.aspects.includes(op.aspect);
      if (has === op.on) return no("unchanged");
      const aspects = op.on ? [...f.aspects, op.aspect] : f.aspects.filter((a) => a !== op.aspect);
      return aspects.length === 0 ? no("an ad renders at least one aspect") : ok({ ...c, finish: { ...f, aspects } });
    }
  }
}

/* ── acts ─────────────────────────────────────────────────────────────────── */

function acts(ctx: KCtx, c: CutRec): PartActView[] {
  if (face(ctx) === "finish") return [];
  const cut = derivedOf(ctx);
  return [{ act: "export-animatic", label: c.exports.some((e) => e.aspect === undefined) ? "export again" : "export animatic", needs: cut.scenes.length === 0 ? ["picture on the clock"] : [] }];
}

function units(ctx: KCtx, c: CutRec, act: PartActKind, target?: string): Result<number> {
  if (act === "export-animatic") {
    const a = acts(ctx, c)[0];
    return a === undefined ? no("an ad renders per aspect") : a.needs.length > 0 ? no(`export needs ${a.needs.join(" · ")}`) : ok(1);
  }
  if (act === "render-aspect") {
    const d = adFinish(ctx, c);
    const asp = d.aspects.find((x) => x.aspect === target);
    if (asp === undefined) return no("render names an aspect");
    if (!asp.on) return no(`${asp.aspect} is not chosen`);
    const blocking = d.checks.filter((x) => x.blocking && x.verdict === "fail");
    return blocking.length > 0 ? no(blocking.map((x) => x.deny ?? x.label).join(" · ")) : ok(1);
  }
  return no(`${act} is not a cut act`);
}

function land(ctx: KCtx, c: CutRec, act: PartActKind, at: number, jobId: string, target?: string): Result<CutRec> {
  const n = c.exports.length + 1;
  if (act === "export-animatic") {
    const cut = derivedOf(ctx);
    const creds = ctx.credentials === undefined ? null : credentialsOf(ctx, ctx.credentials());
    const e: ExportRec = { id: `export-${n}`, at, mode: engineOf(ctx, "cut", 0).mode, label: `animatic ${n}`, hash: docHash(ctx, cut, c.offsets), ...(creds === null ? {} : { credentials: creds.digest }) };
    void jobId;
    return ok({ ...c, exports: [...c.exports, e] });
  }
  if (act === "render-aspect" && target !== undefined) {
    const aspect = AD_ASPECTS.find((a) => a === target);
    if (aspect === undefined) return no(`no aspect ${target}`);
    const e: ExportRec = { id: `export-${n}`, at, mode: "dry", label: `${aspect} · ${AD_ASPECT_PX[aspect]}`, hash: "", aspect };
    const f = adBasis(ctx, c)?.finish ?? null;
    // The loose record carries the export's mode and label beside v1's three fields.
    const row = { aspect, exportId: e.id, createdAt: at, mode: e.mode, label: e.label };
    return ok({ ...c, exports: [...c.exports, e], finish: f === null ? null : { ...f, exports: [...f.exports, row] } });
  }
  return no(`${act} is not a cut act`);
}

/* ── verdict, records ─────────────────────────────────────────────────────── */

/** The cut's verdict: lib/parts/verdict's finishRule (READY when the finish line holds nothing; a
 *  film plans no voice part, so its voice row is reported and does not hold), over THIS derived
 *  cut - the explainer's is derived from strips and voice (lib/cut/explainer.ts), which lib's
 *  cutVerdict reads too since 930d255e; the ads face reads ads-finish and stays lib's. The editor
 *  picks the explainer by recipe family, the gate by a strips record: that is kept as it was. */
function verdict(ctx: KCtx, c: CutRec): PartVerdict {
  if (face(ctx) === "finish") return verdictFor(ctx, "cut", heldTakes(ctx.rec("score")));
  const plansVoice = recipeById(ctx.project.recipe)?.parts.some((p) => p.kind === "voice") === true;
  const cut = derivedOf(ctx);
  const v = finishRule(cut, c.offsets, { plansVoice, explainer: face(ctx) === "explainer", holdsFirst: true, emptyAnyFace: true });
  // A cut resting on a card Research no longer stands behind is held, the seconds named (S1): the
  // gate's rule (lib/parts/verdict cutVerdict) over the same trace the Notebook draws.
  return face(ctx) === "explainer" ? v : heldBy(v, descopedInCut(usesIn(ctx), cut.scenes, standingIn(ctx.rec("research"))));
}

function toRecords(c: CutRec): Record<string, Obj> {
  return { cut: { offsets: c.offsets, exports: c.exports.filter((e) => e.aspect === undefined) }, ...(c.finish === null ? {} : { "ads-finish": asObj(c.finish) }) };
}

/** A stored animatic export as the row reads it. The producer writes `id` and `label` now
    (lib/producers/cut.ts); a record stored before that has neither, so the id falls back to the
    job that made it (every real record names one; append-only, so stable across renders), then
    the render's own id, and the label to the fixture side's words by position. `at` is an ISO
    string on the real side and the document hash is its `document`. */
function exportOf(raw: unknown, i: number): ExportRec {
  const x = asObj(typeof raw === "object" && raw !== null ? raw : {});
  const str = (k: string): string | undefined => (typeof x[k] === "string" && x[k] !== "" ? x[k] : undefined);
  const at = typeof x["at"] === "number" ? x["at"] : Date.parse(str("at") ?? "");
  return { ...(x as unknown as ExportRec), id: str("id") ?? str("jobId") ?? str("exportId") ?? `export-${i + 1}`, label: str("label") ?? `animatic ${i + 1}`, at: Number.isNaN(at) ? 0 : at, hash: str("hash") ?? str("document") ?? "", mode: x["mode"] === "dry" ? "dry" : "live" };
}

function fromRecords(recs: Recs): CutRec {
  const cut = recs.get("cut");
  const fin = recs.get("ads-finish");
  const offsets = (cut?.["offsets"] ?? {}) as Offsets;
  // Both written by `toRecords` through their doors; read back as written.
  const exports = (Array.isArray(cut?.["exports"]) ? cut["exports"] : []).map(exportOf);
  const finish = fin !== undefined && isFinish(fin) ? fin : null;
  const adExports: ExportRec[] = (finish?.exports ?? []).map((e) => {
    const x = asObj(e);
    return { id: e.exportId, at: typeof e.createdAt === "number" ? e.createdAt : Date.parse(e.createdAt), mode: x["mode"] === "dry" ? "dry" : "live", label: typeof x["label"] === "string" ? x["label"] : e.aspect, hash: "", aspect: e.aspect as AdAspect, loudness: x["loudness"], hasAudio: typeof x["hasAudio"] === "boolean" ? x["hasAudio"] : undefined, plannedS: x["plannedS"], measuredS: x["measuredS"] };
  });
  return { offsets, exports: [...exports, ...adExports], finish };
}

/** The door (ADS_FINISH) checked these fields; the guard lets them be read as v1's type. */
function isFinish(x: Obj): x is Obj & AdsFinishData {
  const e = x["endCard"];
  return typeof x["supers"] === "object" && Array.isArray(x["aspects"]) && Array.isArray(x["exports"]) && typeof e === "object" && e !== null && "cta" in e && "holdS" in e;
}

const ACT_LABELS: Partial<Record<PartActKind, string>> = { "export-animatic": "animatic export", "render-aspect": "aspect render" };

export const CUT_KIND: KindModule<"cut"> = {
  ops: ["nudge", "snap", "super", "end-card", "end-hold", "aspect"],
  seed: () => ({ offsets: {}, exports: [], finish: null }),
  apply: (ctx, c, op) => apply(ctx, c, op),
  label: (op) => finishOpLabel(op),
  verdict,
  acts,
  units,
  land,
  data: (ctx, c): CutData => (face(ctx) === "finish" ? adFinish(ctx, c) : timeline(ctx, c)),
  actLabel: (act) => ACT_LABELS[act] ?? act,
  fromRecords: (recs) => fromRecords(recs),
  toRecords,
};
