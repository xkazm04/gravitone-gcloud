// THE MIX DOOR (spark audio-control): the resolved mix a screen plays and an agent reads, the writes, and the remix -
// a lay-only cut over the latest non-dry cut's assembled picture, $0, that supersedes the cut waiting on the Board.
//
// THE PLAN measures with the cut's own engines (productionCutActs.ts measureEngines: ffprobe, silencedetect, ebur128) so the
// automatic values a person reads are the ones the lay will apply; each file is measured once per process (keyed by its
// blob sha, or a sound take's id and size). A file that cannot be measured leaves its automatic level absent and its
// start on the 0.2 s guess, as the lay itself would.
//
// THE BASE PICTURE. Cuts are walked newest first; the first non-dry one whose picture is still in the blob store wins -
// a first cut's is its job's assemble output, a remix's the `assembled` its request carried. A remix is refused while a
// cut assembles (the kernel's refusalOfCut), when the only pictures are dry rehearsals, and before any cut.
//
// AN AGENT may write the mix and launch a remix: it is local ffmpeg, $0 on the receipt, and it lands on the Board where
// the operator judges it. armLive takes any actor (packages/kernel/src/dryrun.ts); GRAVITONE_DRY_ONLY still holds it dry.
// The first cut stays the operator's (productionCut.ts requestCutIn).

import { stat } from "node:fs/promises";

import { z } from "zod";

import { blobRefSchema, type BlobRef } from "@gt/domain/blob";
import { parseAt } from "@gt/domain/door";
import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { ReceiptMode } from "@gt/domain/produce";
import { cutFormatOf, type Production } from "@gt/domain/production";
import { mixPatchSchema, type MixPatch, type MixPlan, type MixPlanClip, type ProductionMix } from "@gt/domain/production.mix";
import { blobStore } from "@gt/kernel/blob";
import { loadOutputs } from "@gt/kernel/job";
import { refusalOfCut } from "@gt/kernel/productions/audio";
import { roundOf } from "@gt/kernel/productions/cast";
import { nextSfxClipId, setMixIn } from "@gt/kernel/productions/mix";
import { cutsOf, readProduction } from "@gt/kernel/productions/store";
import type { Store } from "@gt/kernel/store";
import { ASSEMBLE_STEP } from "@gt/producers/production-cut/define";

import { gainDb as autoLineGainDb, lineVoicing, panOf, sfxGainDb } from "../cut/dialogueMix.ts";
import { lineStarts, nudged, resolvedBus } from "../cut/mixPlan.ts";
import { blobRootOf } from "../kernelProcess.ts";
import { blobRoute } from "../library/media.ts";
import { isArchived } from "../sound/archive.ts";
import { readTakes } from "../sound/store.ts";
import { takeFileHref } from "../sound/takeHref.ts";
import { blobOfAddress, cutRequestOf, effectName, launchMaterialIn, materialOf, previewBlob, soundEffect, type CutLaunch } from "./productionCut.ts";
import { measureEngines, type CutEngines } from "./productionCutActs.ts";

/** A sound-store effect an agent or the screen may place. */
export type SfxCandidate = { readonly takeId: string; readonly prompt: string; readonly durS?: number; readonly href: string; readonly at: string };

export type RequestRemixInput = { readonly id: string; readonly mode: ReceiptMode; readonly by: string; readonly actor: Actor; readonly token?: string; readonly dryOnly: boolean; readonly now?: number };

/** The test seam: fake engines in place of ffmpeg. Absent: the real binaries. */
export type MixEngines = { readonly engines?: CutEngines };

const served = (ref: BlobRef): string => blobRoute(ref.sha256, ref.mime) ?? `/api/blob/${ref.sha256}`;

export const REMIX_DRY_BASE = "production: the latest cut was a dry rehearsal; a remix needs a cut with a picture";
export const REMIX_NO_PICTURE = "production: no cut has a picture yet";

/* ── the base picture ─────────────────────────────────────────────────────── */

type Picture = { readonly video: BlobRef; readonly durationS: number; readonly cutId: string; readonly takes: readonly string[] };

const assembleOutputSchema = z.object({ blob: blobRefSchema, durationS: z.number().positive(), dry: z.literal(true).optional() });

async function held(root: string, ref: BlobRef): Promise<boolean> {
  const at = blobStore(root).pathOf(ref);
  if (!at.ok) return false;
  try {
    return (await stat(at.value)).isFile();
  } catch {
    return false;
  }
}

/** The picture a remix would re-lay and, when it may not run, the sentence why. */
export async function remixBase(store: Store, p: Production): Promise<Result<{ readonly picture?: Picture; readonly refusal?: string }>> {
  const cuts = store.read((r) => cutsOf(r, p.id));
  if (!cuts.ok) return cuts;
  const root = blobRootOf(store);
  let picture: Picture | undefined;
  for (const c of [...cuts.value].reverse()) {
    if (c.dry === true || c.jobId === undefined) continue;
    const req = cutRequestOf(store, c.jobId);
    let found: { readonly video: BlobRef; readonly durationS: number } | undefined;
    if (req.ok && req.value.assembled !== undefined) found = { video: req.value.assembled.video, durationS: req.value.assembled.durationS };
    else {
      const jobId = c.jobId;
      const outs = store.read((r) => loadOutputs(r, jobId));
      const raw = outs.ok ? outs.value.get(ASSEMBLE_STEP)?.value : undefined;
      const out = raw === undefined ? undefined : parseAt("assemble output", assembleOutputSchema, raw);
      if (out?.ok === true && out.value.dry !== true) found = { video: out.value.blob, durationS: out.value.durationS };
    }
    if (found !== undefined && (await held(root, found.video))) {
      picture = { ...found, cutId: c.id, takes: c.takes };
      break;
    }
  }
  const shut = refusalOfCut(p, { remix: true });
  const latest = cuts.value[cuts.value.length - 1];
  const refusal = shut ?? (picture !== undefined ? undefined : latest?.dry === true ? REMIX_DRY_BASE : REMIX_NO_PICTURE);
  return ok({ ...(picture === undefined ? {} : { picture }), ...(refusal === undefined ? {} : { refusal }) });
}

/* ── the plan ─────────────────────────────────────────────────────────────── */

type Measured = { readonly durS?: number; readonly onset?: number; readonly lufs?: number };
const REAL: CutEngines = {};
const CACHES = new WeakMap<CutEngines, Map<string, Measured>>();

/** A measurement's answer, or undefined when the engine could not give one. */
async function answered<T>(ask: () => Promise<T | undefined>): Promise<T | undefined> {
  try {
    return await ask();
  } catch {
    // drop: an unmeasured file is planned as the lay would lay it - no automatic level, the 0.2 s lead, 0 s long
    return undefined;
  }
}

async function measure(e: CutEngines, key: string, file: string, head: boolean): Promise<Measured> {
  const cache = CACHES.get(e) ?? new Map<string, Measured>();
  CACHES.set(e, cache);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const m = measureEngines(e);
  const durS = await answered(() => m.probe(file));
  const onset = head ? await answered(() => m.onset(file)) : 0;
  const lufs = await answered(() => m.loudness(file, onset ?? 0));
  const out: Measured = { ...(durS === undefined ? {} : { durS }), ...(onset === undefined ? {} : { onset }), ...(lufs === undefined ? {} : { lufs }) };
  // A file the engines could not open is asked again next time (ffmpeg may be installed since).
  if (durS !== undefined) cache.set(key, out);
  return out;
}

/** The takes a line's start is counted on: the base picture's, else the latest cut's, else every usable take in order. */
function takesOn(p: Production, picture: Picture | undefined): readonly { readonly durationS: number }[] {
  const ids = picture?.takes ?? p.cut?.takes;
  const usable = p.takes.filter((t) => t.state === "ready" && t.stale !== true && t.dry !== true);
  const chosen = ids === undefined ? usable : ids.flatMap((id) => usable.filter((t) => t.id === id));
  return chosen.map((t) => ({ durationS: t.durationS ?? 0 }));
}

async function lineClips(store: Store, p: Production, picture: Picture | undefined, e: CutEngines): Promise<Result<MixPlanClip[]>> {
  if ((p.audio?.voice ?? "dub") !== "dub") return ok([]);
  const root = blobRootOf(store);
  const found: { roleId: string; name: string; blob: BlobRef; m: Measured }[] = [];
  for (const role of p.roles) {
    if (role.cast === undefined || role.auditionScript === undefined) continue;
    const round = store.read((r) => roundOf(r, p.id, role.cast?.roundId ?? ""));
    if (!round.ok) return round;
    if (round.value?.pickVoice === undefined) continue;
    const preview = previewBlob(store, round.value.voiceJobId, round.value.pickVoice);
    if (!preview.ok) continue;
    const file = blobStore(root).pathOf(preview.value);
    if (!file.ok) continue;
    found.push({ roleId: role.id, name: role.name, blob: preview.value, m: await measure(e, preview.value.sha256, file.value, true) });
  }
  const starts = lineStarts(takesOn(p, picture), found.length, found.map((f) => f.m.onset));
  return ok(
    found.map((f, i) => {
      const clip = p.mix?.clips.find((c) => c.id === `line:${f.roleId}`);
      const v = lineVoicing(clip?.preset === undefined ? {} : { preset: clip.preset });
      return {
        id: `line:${f.roleId}`,
        kind: "line",
        name: f.name,
        href: served(f.blob),
        startS: nudged(starts[i] ?? 0, clip?.offsetMs),
        trimS: f.m.onset ?? 0,
        durS: f.m.durS ?? 0,
        ...(f.m.lufs === undefined ? {} : { autoGainDb: autoLineGainDb(f.m.lufs, undefined, v.off) }),
        gainDb: clip?.gainDb ?? 0,
        pan: clip?.pan ?? panOf(undefined, v.off),
        offsetMs: clip?.offsetMs ?? 0,
        mute: clip?.mute ?? false,
        preset: clip?.preset ?? "scene",
      } satisfies MixPlanClip;
    }),
  );
}

async function sfxClips(p: Production, e: CutEngines): Promise<MixPlanClip[]> {
  const out: MixPlanClip[] = [];
  for (const c of p.mix?.clips ?? []) {
    if (c.kind !== "sfx" || c.takeId === undefined || c.startS === undefined) continue;
    const fx = await soundEffect(c.takeId);
    if (!fx.ok) continue;
    const m = await measure(e, `sound:${c.takeId}:${fx.value.take.file?.bytes ?? 0}`, fx.value.file, false);
    const auto = sfxGainDb({ ...(m.lufs === undefined ? {} : { lufs: m.lufs }), ...(c.preset === undefined ? {} : { preset: c.preset }) });
    out.push({ id: c.id, kind: "sfx", name: effectName(fx.value.take), href: takeFileHref(c.takeId), startS: nudged(c.startS, c.offsetMs), trimS: 0, durS: m.durS ?? fx.value.take.durationS ?? 0, ...(auto === undefined ? {} : { autoGainDb: auto }), gainDb: c.gainDb ?? 0, pan: c.pan ?? 0, offsetMs: c.offsetMs ?? 0, mute: c.mute ?? false, preset: c.preset ?? "natural" });
  }
  return out;
}

/** The mix as the cut would lay it, every automatic value resolved (measurements cached in-process). */
export async function resolveMixPlan(store: Store, id: string, o: MixEngines = {}): Promise<Result<MixPlan>> {
  const read = store.read((r) => readProduction(r, id));
  if (!read.ok) return read;
  const p = read.value;
  if (p === undefined) return err("not-found", `production: no ${id}`);
  const base = await remixBase(store, p);
  if (!base.ok) return base;
  const e = o.engines ?? REAL;
  const lines = await lineClips(store, p, base.value.picture, e);
  if (!lines.ok) return lines;
  const effects = await sfxClips(p, e);
  const audio = p.audio;
  const musicRef = audio !== undefined && audio.music !== "none" ? await blobOfAddress(blobRootOf(store), audio.musicRef ?? "", "audio/mpeg") : undefined;
  const pic = base.value.picture;
  return ok({
    productionId: p.id,
    clips: [...lines.value, ...effects],
    bus: resolvedBus(p.mix?.bus),
    ...(audio === undefined || musicRef === undefined ? {} : { music: { href: served(musicRef), kind: cutFormatOf(audio.music) === "music-clip" ? "track" : "bed" } }),
    ...(pic === undefined ? {} : { picture: { href: served(pic.video), durationS: pic.durationS, cutId: pic.cutId } }),
    ...(base.value.refusal === undefined ? {} : { remixRefusal: base.value.refusal }),
    ...(p.mix === undefined ? {} : { mix: p.mix }),
  });
}

/* ── effects and writes ───────────────────────────────────────────────────── */

/** The newest sound-store effects (kind sfx, not archived, their file on disk), newest first. */
export async function sfxCandidates(limit = 40): Promise<Result<readonly SfxCandidate[]>> {
  try {
    const { takes } = await readTakes();
    const fx = takes.filter((t) => t.kind === "sfx" && !isArchived(t) && t.file !== null).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // Only what a placement would accept: a take whose file is still on disk.
    const placeable: typeof fx = [];
    for (const t of fx) {
      if (placeable.length >= Math.max(0, limit)) break;
      if ((await soundEffect(t.id)).ok) placeable.push(t);
    }
    return ok(placeable.map((t) => ({ takeId: t.id, prompt: t.prompt, ...(t.durationS === null ? {} : { durS: t.durationS }), href: takeFileHref(t.id), at: t.createdAt })));
  } catch (x) {
    return err("unavailable", `mix: the sound store could not be read: ${errorMessage(x)}`);
  }
}

/** A write through setMixIn; an effect's takeId (a new clip, or a clip given another take) must be a sound-store effect with its file. */
export async function writeMix(store: Store, id: string, patch: MixPatch, actor: Actor): Promise<Result<ProductionMix>> {
  const read = store.read((r) => readProduction(r, id));
  if (!read.ok) return read;
  if (read.value === undefined) return err("not-found", `production: no ${id}`);
  const before = new Map((read.value.mix?.clips ?? []).map((c) => [c.id, c.takeId]));
  for (const c of patch.clips ?? []) {
    if (c.kind !== "sfx" || c.takeId === undefined || before.get(c.id) === c.takeId) continue;
    const fx = await soundEffect(c.takeId);
    if (!fx.ok) return fx;
  }
  return store.tx((t) => setMixIn(t, id, patch, actor));
}

/** Place a sound-store effect: a new `sfx:<n>` clip at startS, the id taken in the write's own transaction. */
export async function placeSfx(store: Store, id: string, input: { readonly takeId: string; readonly startS: number; readonly gainDb?: number; readonly pan?: number; readonly preset?: string }, actor: Actor): Promise<Result<{ readonly clipId: string; readonly mix: ProductionMix }>> {
  const fx = await soundEffect(input.takeId);
  if (!fx.ok) return fx;
  return store.tx((t) => {
    const clipId = nextSfxClipId(readProduction(t, id)?.mix);
    const clip = { id: clipId, kind: "sfx", takeId: input.takeId, startS: input.startS, ...(input.gainDb === undefined ? {} : { gainDb: input.gainDb }), ...(input.pan === undefined ? {} : { pan: input.pan }), ...(input.preset === undefined ? {} : { preset: input.preset }) };
    const patch = parseAt("effect placement", mixPatchSchema, { clips: [clip] });
    if (!patch.ok) throw patch.error;
    return { clipId, mix: setMixIn(t, id, patch.value, actor) };
  });
}

/* ── the remix ────────────────────────────────────────────────────────────── */

/** The remix's receipt (no token) or its launch. Operator or agent: local ffmpeg, $0. */
export async function requestRemix(store: Store, input: RequestRemixInput): Promise<Result<CutLaunch>> {
  if (input.actor.kind !== "operator" && input.actor.kind !== "agent") return err("refused", `production: only the operator or an agent launches a remix (${input.actor.kind} ${input.actor.id} tried)`);
  const read = store.read((r) => readProduction(r, input.id));
  if (!read.ok) return read;
  const p = read.value;
  if (p === undefined) return err("not-found", `production: no ${input.id}`);
  const base = await remixBase(store, p);
  if (!base.ok) return base;
  const pic = base.value.picture;
  if (base.value.refusal !== undefined || pic === undefined) return err("refused", base.value.refusal ?? REMIX_NO_PICTURE);
  const material = await materialOf(store, p, pic.takes, { assembled: { video: pic.video, durationS: pic.durationS, cutId: pic.cutId } });
  if (!material.ok) return material;
  return launchMaterialIn(store, input, material.value, pic.takes, pic.cutId);
}
