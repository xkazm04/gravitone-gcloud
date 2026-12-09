import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import type { BlobRef } from "@gt/domain/blob";
import { isAppError } from "@gt/domain/errors";
import type { EventData } from "@gt/domain/event";
import { DESIGN_PREVIEWS, designTextOf, plainLineOf, type DesignedCandidate, type LibraryCandidate, type SlateCandidate } from "@gt/domain/voiceSlate";
import { charsOf } from "@gt/domain/voiceWords";
import { blobStore } from "@gt/kernel/blob";
import type { StepContext, StepOutcome } from "@gt/kernel/job-core";
import { VOICE_CREDIT, type VoicesSlateRequest } from "@gt/producers/production-voices/define";
import { DESIGN_SECONDS, lineOutputSchema, previewsOutputSchema, readOutput, READ_SECONDS, readStep, slateDesignStep, type ClipsOutput, type FailedOutput, type LineOutput, type PreviewsOutput } from "@gt/producers/production-voices/slate";
import { failureOf, meteredCall } from "@gt/producers/research/metered";
import { madeFree, madePaid } from "@gt/producers/research/partAct";

import { binsFrom, realSpawn, type Spawn } from "../foundry/scout/ingest.ts";
import { BILLED_KINDS, MUSIC_CODE, MusicError } from "../music/errors";
import { VOICE_CREDITS_REASON } from "../music/pricing";
import { releaseTts, reserveTts, settleTts } from "../music/ttsBudget";
import { designVoices, PREVIEW_LEVEL, SLATE_DESIGN_MODEL, speakWithVoice, type CreditReading, type VoiceDeps } from "../music/voiceDesign";
import { applyGain, gainOf, type LevelTool } from "../music/voiceLevel";
import { silentWav } from "./voice.ts";

// A SLATE'S STEPS, BOUND (spark game-engine WP-V): packages/producers/src/production-voices/slate.ts over the speech door,
// the design door and ffmpeg. The speech and the cast it leads to are one thing here: a line is read with the slate's own
// engine and settings, and those are what a pick writes onto the role.
//
// WHOSE FAILURE IT IS decides what stops. A voice the vendor refuses, a description it will not design, an answer that
// never came: the candidate's, booked as its failure, and the next candidate is read. No key, a spent ceiling, a rate
// limit: the account's, and every candidate would fail the same way, so the job stops and resumes where it was. A call
// that may have been billed is never made twice by itself; the owner records the slate again, and is shown what it buys.

export type SlateEngines = { readonly speak?: typeof speakWithVoice; readonly design?: typeof designVoices; readonly spawn?: Spawn; readonly ffmpeg?: string; readonly deps?: VoiceDeps };

const CHARS_PER_SECOND = 15;
const DRY_VOICE = "dry-voice";
const data = (x: ClipsOutput | FailedOutput | LineOutput | PreviewsOutput): EventData => ({ ...x });

const musicOf = (x: unknown): MusicError | undefined => (x instanceof MusicError ? x : isAppError(x) && x.cause instanceof MusicError ? x.cause : undefined);

/** A vendor failure as the step's outcome. Anything that is not the vendor's is thrown on. */
function outcomeOf(x: unknown, ctx: StepContext): StepOutcome {
  const m = musicOf(x);
  if (m === undefined) {
    // A refusal before the vendor was asked (a tag the engine cannot perform, an id that is no voice's) is the candidate's.
    if (isAppError(x) && (x.code === "refused" || x.code === "invalid")) return madeFree(data({ failed: x.message }));
    return failureOf(x);
  }
  switch (m.kind) {
    case "over-budget":
      return { kind: "money-stop", message: m.message };
    case "rate-limited":
      return { kind: "vendor-failure", message: m.message };
    case "no-key":
      return { kind: "fatal", code: MUSIC_CODE[m.kind], message: m.message };
    default:
      return madePaid(data({ failed: m.message, ...(BILLED_KINDS.has(m.kind) ? { asked: true as const } : {}) }), ctx);
  }
}

const notStored = (m: string): StepOutcome => ({ kind: "fatal", code: "unavailable", message: `voices: a bought clip could not be stored: ${m}` });
const creditsOf = (c: CreditReading): Pick<LineOutput, "used" | "read" | "why"> => ({ used: c.used, read: c.read, ...(c.read === "unread" ? { why: c.why } : {}) });
const DRY_CREDITS: CreditReading = { used: 0, read: "unread", why: "a dry round: no vendor call" };

/** A vendor that answered 5xx billed nothing, and is asked once more before the candidate is given up. */
async function twice<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (x) {
    if (musicOf(x)?.kind !== "failed") throw x;
    return call();
  }
}

async function readAct(e: SlateEngines, req: VoicesSlateRequest, c: LibraryCandidate, i: number, ctx: StepContext): Promise<StepOutcome> {
  const line = req.slate.lines[i];
  if (line === undefined) return { kind: "fatal", code: "internal", message: `voices: ${req.slate.id} has no line ${i}` };
  const chars = charsOf(line.text);
  const { model, settings } = req.slate.speech;
  const estimate = { seconds: READ_SECONDS, usd: null, unpricedReason: VOICE_CREDIT };
  const live = async () => {
    const r = await twice(async () => {
      const s = await (e.speak ?? speakWithVoice)(line.text, { voiceId: c.voiceId, model, settings }, e.deps);
      if (!s.ok) throw s.error;
      return s.value;
    });
    return { value: r, unpriced: VOICE_CREDITS_REASON };
  };
  // Held outside the call: a ceiling that cannot be read is not the candidate's failure.
  const hold = ctx.job.mode.kind === "live" ? await reserveTts(chars).catch((x: unknown) => (musicOf(x)?.kind === "timeout" ? null : Promise.reject(x))) : undefined;
  if (hold === null) return { kind: "vendor-failure", message: "voices: the speech ceiling could not be held" };
  const settle = async (outcome: "served" | "failed"): Promise<void> => {
    if (hold !== undefined) await settleTts(hold, { characters: chars, model, voice: c.voiceId, outcome, basis: "estimated" });
  };
  try {
    const got = await meteredCall(ctx, { provider: "elevenlabs", model, payload: { voiceId: c.voiceId, text: line.text, settings }, estimate, stand: () => null, live });
    if (got !== null) await settle("served");
    const blob = await ctx.fx.blob(got?.bytes ?? silentWav(Math.max(1, chars / CHARS_PER_SECOND)), got?.mime ?? "audio/wav");
    if (!blob.ok) return notStored(blob.error.message);
    const out = data({ clip: blob.value, chars, ...creditsOf(got?.credits ?? DRY_CREDITS), ...(got === null ? { dry: true as const } : {}) });
    return got === null ? madeFree(out) : madePaid(out, ctx);
  } catch (x) {
    const kind = musicOf(x)?.kind;
    if (kind !== undefined && BILLED_KINDS.has(kind)) await settle("failed");
    throw x;
  } finally {
    if (hold !== undefined) await releaseTts(hold);
  }
}

async function designAct(e: SlateEngines, req: VoicesSlateRequest, c: DesignedCandidate, ctx: StepContext): Promise<StepOutcome> {
  const script = designTextOf(req.slate);
  const got = await meteredCall(ctx, {
    provider: "elevenlabs",
    model: SLATE_DESIGN_MODEL,
    payload: { description: c.description, script },
    estimate: { seconds: DESIGN_SECONDS, usd: null, unpricedReason: VOICE_CREDIT },
    stand: () => null,
    live: async () => {
      const r = await twice(async () => {
        const d = await (e.design ?? designVoices)({ brief: c.description, script, count: DESIGN_PREVIEWS, model: SLATE_DESIGN_MODEL }, e.deps);
        if (!d.ok) throw d.error;
        return d.value;
      });
      return { value: r, unpriced: VOICE_CREDITS_REASON };
    },
  });
  const raw = got?.previews ?? Array.from({ length: DESIGN_PREVIEWS }, (_, p) => ({ generatedVoiceId: `${DRY_VOICE}-${c.id}-p${p + 1}`, bytes: silentWav(Math.max(1, charsOf(script) / CHARS_PER_SECOND)) }));
  const previews: PreviewsOutput["previews"] = [];
  for (const [k, p] of raw.entries()) {
    const blob = await ctx.fx.blob(p.bytes, got === null ? "audio/wav" : "audio/mpeg");
    if (!blob.ok) return notStored(blob.error.message);
    previews.push({ p: k + 1, generatedVoiceId: p.generatedVoiceId, blob: blob.value });
  }
  const out = data({ previews, ...creditsOf(got?.calls[0] ?? DRY_CREDITS), ...(got === null ? { dry: true as const } : {}) });
  return got === null ? madeFree(out) : madePaid(out, ctx);
}

type Clip = { readonly line?: number; readonly p?: number; readonly blob: BlobRef };

/** The candidate's clips as bought, and the one each is levelled by: its plain line, or a preview by itself. */
function boughtOf(req: VoicesSlateRequest, c: SlateCandidate, ctx: StepContext): readonly { readonly by: Clip; readonly clips: readonly Clip[] }[] {
  if (c.source === "designed") return (readOutput(req, ctx.outputs, slateDesignStep(c.id), previewsOutputSchema)?.previews ?? []).filter((x) => c.previews.includes(x.p)).map(({ p, blob }) => ({ by: { p, blob }, clips: [{ p, blob }] }));
  const clips = req.slate.lines.flatMap((_, line): Clip[] => {
    const o = readOutput(req, ctx.outputs, readStep(c.id, line), lineOutputSchema);
    return o === undefined ? [] : [{ line, blob: o.clip }];
  });
  const plain = clips.find((x) => x.line === plainLineOf(req.slate));
  return plain === undefined ? [] : [{ by: plain, clips }];
}

async function levelAct(e: SlateEngines, root: string, req: VoicesSlateRequest, c: SlateCandidate, ctx: StepContext): Promise<StepOutcome> {
  const groups = boughtOf(req, c, ctx);
  if (groups.length === 0) return { kind: "fatal", code: "internal", message: `voices: ${c.id} has no stored clips to level` };
  if (ctx.job.mode.kind !== "live") return madeFree(data({ clips: groups.flatMap((g) => g.clips.map((x) => ({ ...x, lufs: PREVIEW_LEVEL.lufs }))), dry: true }));
  const tool: LevelTool = { spawn: e.spawn ?? realSpawn, ffmpeg: e.ffmpeg ?? binsFrom(process.env).ffmpeg };
  const dir = await mkdtemp(path.join(tmpdir(), "gt-slate-level-"));
  const fileOf = async (x: Clip): Promise<string> => {
    const bytes = await blobStore(root).read(x.blob);
    if (!bytes.ok) throw bytes.error;
    const f = path.join(dir, `raw-${x.line ?? `p${x.p ?? 0}`}.mp3`);
    await writeFile(f, bytes.value);
    return f;
  };
  try {
    const clips: ClipsOutput["clips"] = [];
    for (const g of groups) {
      const gain = await gainOf(tool, await fileOf(g.by));
      if (!gain.ok) return madeFree(data({ failed: gain.error.message }));
      for (const x of g.clips) {
        const output = path.join(dir, "levelled.mp3");
        const r = await applyGain(tool, await fileOf(x), output, gain.value);
        if (!r.ok) return madeFree(data({ failed: r.error.message }));
        const blob = await ctx.fx.blob(new Uint8Array(await readFile(output)), "audio/mpeg");
        if (!blob.ok) return notStored(blob.error.message);
        clips.push({ ...x, blob: blob.value, lufs: r.value.lufs });
      }
    }
    return madeFree(data({ clips }));
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined /* drop: a temp dir left behind is the OS's to clear; it must not fail a levelled candidate */);
  }
}

/** One step of a slate's recording. */
export async function slateAct(e: SlateEngines, rootOf: () => string, req: VoicesSlateRequest, step: string, ctx: StepContext): Promise<StepOutcome> {
  const [kind, cid, at] = step.split(":");
  const c = req.slate.candidates.find((x) => x.id === cid);
  try {
    if (c !== undefined && kind === "read" && c.source === "library") return await readAct(e, req, c, Number(at), ctx);
    if (c !== undefined && kind === "design" && c.source === "designed") return await designAct(e, req, c, ctx);
    if (c !== undefined && kind === "level") return await levelAct(e, rootOf(), req, c, ctx);
    return { kind: "fatal", code: "internal", message: `a slate job has no step ${step}` };
  } catch (x) {
    return outcomeOf(x, ctx);
  }
}
