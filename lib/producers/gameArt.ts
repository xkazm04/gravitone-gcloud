import { createHash } from "node:crypto";

import { AppError, err, errorMessage, isAppError, ok, type Result } from "@gt/domain/errors";
import type { EventData } from "@gt/domain/event";
import type { Game, ImageVariant, Location, Role, Screen } from "@gt/domain/game";
import type { HudOrnamentSlot } from "@gt/domain/gameLook";
import type { Drift } from "@gt/domain/productionGraph";
import type { ResourceLane } from "@gt/domain/lane";
import type { ModelOption } from "@gt/domain/produce";
import { blobStore, type BlobStore } from "@gt/kernel/blob";
import { dryOnlyFrom } from "@gt/kernel/dryrun";
import { queryEvents } from "@gt/kernel/events-query";
import type { Producer, StepContext, StepOutcome } from "@gt/kernel/job-core";
import { runJob, type RunReport } from "@gt/kernel/job-run";
import { assertFence } from "@gt/kernel/lease";
import type { Store } from "@gt/kernel/store";
import { ART_REQUEST, defineGameArt, parseArtRequest, type ArtRequest } from "@gt/producers/game-art/define";
import { madePaid } from "@gt/producers/research/partAct";
import { meteredCall } from "@gt/producers/research/metered";

import { conceptSamplePrompt, foreground, lookOf, platePrompt, refsOf, restyles, samplePrompt, screenPrompt, sheetPrompt } from "../games/draw.ts";
import { landOrnament, landSample } from "../games/look.ts";
import { lookIn, ORNAMENT_ASPECT } from "../games/lookDraw.ts";
import { driftCount, EYE_MODEL, fableRunner, readScreen, type EyeRunner } from "../games/eye.ts";
import { patchScreens, readGame, writeGame } from "../games/store.ts";
import { CODEX_MODEL, drawCodex, type CodexAspect } from "../imaging/local/codex.ts";
import { blobRootOf, kernel } from "../kernelProcess.ts";
import { effectsFor } from "./extract.ts";
import { standIdea } from "./scoutIdeaActs.ts";
import { CODEX_SEAT } from "./scoutStillOption.ts";

// THE GAME ART PRODUCER, BOUND (spark games WP3): the ports of packages/producers/src/game-art/define.ts over Codex on the
// operator's ChatGPT seat (lib/imaging/local/codex.ts: <= 3 references, the prompt on stdin, never on a command line),
// the Fable eye (lib/games/eye.ts) and the kernel blob store. game.json holds the shas: a role's `sheetSha` and a
// location's `plateSha` through `writeGame`, a screen's variants through `patchScreens`. The launch (receipt, confirm)
// is lib/games/jobs.ts.
//
//   sheet / plate  one still each (1:1 / 16:9), stored, its sha written onto the role or location.
//   variant        the plate and the foreground sheets drawn first when missing; the variant at 16:9 against them; the
//                  eye; on any drifting axis ONE redraw and its own read, the one with fewer drifting axes kept (a tie
//                  keeps the first) and its drift recorded. An eye that could not answer records no drift, buys no
//                  redraw. DRY: a stand-in still (no seat turn), no eye; the would-call carries the prompt and the refs.
//
//   sample         (S3 WP-L3) the plate and the foreground sheets drawn first when missing, then ONE draw of the screen
//                  in the art style's look words (lib/games/draw.ts samplePrompt), landed on the art style
//                  (lib/games/look.ts landSample) - never on the screen. No eye: a sample shows a look, it is not a
//                  continuity check. DRY: a stand-in, landed with `sampleDry`.
//                  A game with no screen yet (WP-L4) is sampled from its picked concept: one draw, no references.
//   ornament       (S3 WP-L3) one of a HUD's three parts, its prompt the one the receipt priced (carried on the
//                  request), landed on the HUD (landOrnament). DRY: a stand-in, landed with `dry`.
//   A sample or an ornament whose art style or HUD is gone (before the draw: nothing is drawn; after it: the blob is
//   kept in the store and its sha in the step's output) ends its step `gone`, the job done, the game untouched.
//
// THE PICKED ART STYLE (S3 WP-L4): a job draws its sheets, plates and variants in the look its request carries (the
// art style the owner had picked at the ask), else the picked concept's; each variant records the style's id
// (`artId`), so the room can count which screens were drawn in which look. A style other than the game's own is
// drawn with the look first and the references giving only their place and people (lib/games/draw.ts restyles):
// the plate and sheets it carries may have been drawn in an earlier look. Nothing already drawn is redrawn.
//
// Every game write is fenced against the job's slot and re-reads game.json just before it, so a killed job re-run draws
// nothing game.json already holds. WHAT IT DOES NOT HOLD: the store has no read-modify-write under one lock (WP1's
// writeGame/patchScreens lock the write, not the read before it), so an owner edit landing between this act's read and
// its write of the same screen is lost. The window is one blob write wide.

export const GAME_ART_LANE: ResourceLane = "seat.text";
/** Seconds one Codex image turn takes: illustrative, the storyboard frame's (not yet measured). */
export const DRAW_SECONDS = 120;

export function artDrawOption(): ModelOption {
  return {
    key: `game-art/codex/${CODEX_MODEL}`,
    lane: GAME_ART_LANE,
    provider: "codex",
    model: CODEX_MODEL,
    label: "game still · codex",
    secondsPerUnit: DRAW_SECONDS,
    usdPerUnit: 0,
    src: "illustrative",
    basis: { seconds: { src: "illustrative", note: "one Codex image turn with up to three references, not yet measured" }, usd: { src: "real", note: CODEX_SEAT } },
  };
}

/** One still: the bytes and the CLI that drew them. Production's is drawCodex; a test hands a fake. */
export type ArtDraw = (prompt: string, o: { readonly aspect: CodexAspect; readonly refs: readonly Uint8Array[] }) => Promise<{ readonly png: Uint8Array; readonly cliVersion?: string }>;
export type ArtEngines = { readonly draw?: ArtDraw; readonly eye?: EyeRunner };

export const LIVE_ART_DRAW: ArtDraw = async (prompt, o) => {
  const r = await drawCodex({ prompt, aspect: o.aspect, refs: o.refs });
  return { png: r.png, ...(r.cliVersion === undefined ? {} : { cliVersion: r.cliVersion }) };
};

const data = (x: unknown): EventData => JSON.parse(JSON.stringify(x)) as EventData;
const PNG = "image/png";
const refOf = (sha: string) => ({ sha256: sha, bytes: 0, mime: PNG });

function fence(ctx: StepContext): void {
  const { slot, lease } = ctx.job;
  if (slot === undefined || lease === undefined) throw new AppError("conflict", `job ${ctx.job.id} holds no slot; game.json is not written`);
  const r = ctx.fx.tx("game.fence", (t) => assertFence(t, slot, lease.fence));
  if (!r.ok) throw r.error;
}

type Ctx = { readonly e: ArtEngines; readonly blobs: BlobStore; readonly ctx: StepContext; readonly req: ArtRequest };
type Drawn = { readonly sha: string; readonly dry: boolean; readonly cliVersion?: string };

const standK = (key: string): number => Number.parseInt(createHash("sha256").update(key).digest("hex").slice(0, 6), 16) % 997;

/** One still, stored. Live: the seat. Dry: a stand-in, the would-call carrying the prompt and the refs' names. */
async function drawOne(c: Ctx, key: string, prompt: string, aspect: CodexAspect, refs: readonly { readonly name: string; readonly bytes: Uint8Array }[]): Promise<Drawn> {
  const draw = c.e.draw ?? LIVE_ART_DRAW;
  const live = () => draw(prompt, { aspect, refs: refs.map((r) => r.bytes) });
  const got =
    c.ctx.job.mode.kind === "live"
      ? { ...(await live()), dry: false }
      : await meteredCall<{ png: Uint8Array; cliVersion?: string; dry: boolean }>(c.ctx, {
          provider: "codex",
          model: CODEX_MODEL,
          payload: { prompt, aspect, refs: refs.map((r) => r.name) },
          estimate: c.req.estimates.draw,
          stand: () => ({ png: new Uint8Array(standIdea(standK(key))), dry: true }),
          live: async () => ({ value: { ...(await live()), dry: false }, unpriced: CODEX_SEAT }),
        });
  const put = await c.blobs.put(got.png, PNG);
  if (!put.ok) throw put.error;
  return { sha: put.value.sha256, dry: got.dry, ...(got.cliVersion === undefined ? {} : { cliVersion: got.cliVersion }) };
}

async function bytesOf(blobs: BlobStore, sha: string, what: string): Promise<Uint8Array> {
  const r = await blobs.read(refOf(sha));
  if (!r.ok) throw new AppError(r.error.code, `${what}: ${r.error.message}`);
  return r.value;
}

/** The words a job draws in (WP-L4): the art style its receipt named, else the picked concept's look. */
const lookFor = (c: Ctx, g: Game): string => {
  const look = c.req.look?.words ?? lookOf(g);
  if (look === undefined) throw new AppError("refused", `${g.slug} has no picked concept, so no look to draw in`);
  return look;
};

/** The role's sheet sha: held, or drawn now and written onto the role. */
async function ensureSheet(c: Ctx, roleId: string): Promise<{ readonly sha: string; readonly drawn?: Drawn }> {
  const g = await readGame(c.req.slug);
  const role = g.roles.find((r) => r.id === roleId);
  if (role === undefined) throw new AppError("not-found", `${g.slug} has no role ${roleId}`);
  if (role.sheetSha !== undefined) return { sha: role.sheetSha };
  const drawn = await drawOne(c, `sheet:${roleId}`, sheetPrompt(role, lookFor(c, g)), "1:1", []);
  fence(c.ctx);
  const now = await readGame(c.req.slug);
  await writeGame({ ...now, roles: now.roles.map((r): Role => (r.id === roleId ? { ...r, sheetSha: drawn.sha } : r)) });
  return { sha: drawn.sha, drawn };
}

/** The location's plate sha: held, or drawn now and written onto the location. */
async function ensurePlate(c: Ctx, locationId: string): Promise<{ readonly sha: string; readonly drawn?: Drawn }> {
  const g = await readGame(c.req.slug);
  const loc = g.locations.find((l) => l.id === locationId);
  if (loc === undefined) throw new AppError("not-found", `${g.slug} has no location ${locationId}`);
  if (loc.plateSha !== undefined) return { sha: loc.plateSha };
  const drawn = await drawOne(c, `plate:${locationId}`, platePrompt(loc, lookFor(c, g)), "16:9", []);
  fence(c.ctx);
  const now = await readGame(c.req.slug);
  await writeGame({ ...now, locations: now.locations.map((l): Location => (l.id === locationId ? { ...l, plateSha: drawn.sha } : l)) });
  return { sha: drawn.sha, drawn };
}

type EyeRead = { readonly drift: Drift | null; readonly why?: string };

/** The eye over a stored variant. Dry: never asked (a stand-in drift would be a fabricated read). */
function eyeOf(c: Ctx, frameSha: string, plateSha: string, sheets: readonly { readonly name: string; readonly sha: string }[], direction: string): Promise<EyeRead> {
  const file = (sha: string): string => {
    const p = c.blobs.pathOf(refOf(sha));
    if (!p.ok) throw p.error;
    return p.value;
  };
  const files = { frame: file(frameSha), plate: file(plateSha), sheets: sheets.map((s) => ({ name: s.name, file: file(s.sha) })) };
  return meteredCall<EyeRead>(c.ctx, {
    provider: "claude-seat",
    model: EYE_MODEL,
    payload: { eye: "game-screen", frame: frameSha, plate: plateSha, sheets: sheets.map((s) => s.sha) },
    stand: () => ({ drift: null, why: "dry: the eye is not asked" }),
    live: async () => ({ value: await readScreen(c.e.eye ?? fableRunner(c.blobs.root), files, direction), unpriced: "the operator's Claude seat: no per-turn bill" }),
  });
}

async function sheetAct(c: Ctx, roleId: string): Promise<StepOutcome> {
  const r = await ensureSheet(c, roleId);
  return madePaid(data({ sheet: roleId, sha: r.sha, ...(r.drawn === undefined ? { held: true } : { dry: r.drawn.dry, ...(r.drawn.cliVersion === undefined ? {} : { cliVersion: r.drawn.cliVersion }) }) }), c.ctx);
}

async function plateAct(c: Ctx, locationId: string): Promise<StepOutcome> {
  const r = await ensurePlate(c, locationId);
  return madePaid(data({ plate: locationId, sha: r.sha, ...(r.drawn === undefined ? { held: true } : { dry: r.drawn.dry }) }), c.ctx);
}

const screenOf = (g: Game, sid: string): Screen | undefined => g.screens.find((s) => s.id === sid);

async function variantAct(c: Ctx, sid: string, vid: string): Promise<StepOutcome> {
  const first = await readGame(c.req.slug);
  const s0 = screenOf(first, sid);
  if (s0 === undefined) return madePaid(data({ screen: sid, variant: vid, gone: `${sid} is no longer in ${first.slug}` }), c.ctx);
  if (s0.image?.variants.some((v) => v.id === vid) === true) return madePaid(data({ screen: sid, variant: vid, held: true }), c.ctx);
  // What the variant is drawn against, drawn first when missing.
  const plate = await ensurePlate(c, s0.locationId);
  const sheets: { readonly name: string; readonly sha: string }[] = [];
  for (const r of foreground(first, s0)) sheets.push({ name: r.name, sha: (await ensureSheet(c, r.id)).sha });
  const g = await readGame(c.req.slug);
  const s = screenOf(g, sid);
  if (s === undefined) return madePaid(data({ screen: sid, variant: vid, gone: `${sid} is no longer in ${g.slug}` }), c.ctx);
  const prompt = screenPrompt(g, s, vid, lookFor(c, g), { restyle: restyles(c.req.look) });
  if (!prompt.ok) throw prompt.error;
  const refs = [{ name: `plate:${s.locationId}`, bytes: await bytesOf(c.blobs, plate.sha, `the plate of ${s.locationId}`) }];
  for (const [i, r] of foreground(g, s).entries()) refs.push({ name: `sheet:${r.id}`, bytes: await bytesOf(c.blobs, sheets[i]?.sha ?? "", `the sheet of ${r.id}`) });

  const a = await drawOne(c, `variant:${sid}:${vid}`, prompt.value, "16:9", refs);
  const readA = await eyeOf(c, a.sha, plate.sha, sheets, s.happens);
  let kept = a;
  let read = readA;
  let redrawn = false;
  if (driftCount(readA.drift) > 0) {
    redrawn = true;
    const b = await drawOne(c, `variant:${sid}:${vid}:redraw`, prompt.value, "16:9", refs);
    const readB = await eyeOf(c, b.sha, plate.sha, sheets, s.happens);
    if (driftCount(readB.drift) < driftCount(readA.drift)) {
      kept = b;
      read = readB;
    }
  }
  const variant: ImageVariant = { id: vid, blobSha: kept.sha, prompt: prompt.value, refs: refsOf(g, s), ...(read.drift === null ? {} : { drift: read.drift }), at: new Date().toISOString(), ...(c.req.look === undefined ? {} : { artId: c.req.look.artId }) };
  fence(c.ctx);
  const now = await readGame(c.req.slug);
  const target = screenOf(now, sid);
  if (target === undefined) return madePaid(data({ screen: sid, variant: vid, gone: `${sid} is no longer in ${now.slug}` }), c.ctx);
  const held = target.image?.variants ?? [];
  if (!held.some((v) => v.id === vid)) await patchScreens(c.req.slug, [{ ...target, image: { ...target.image, variants: [...held, variant] } }]);
  return madePaid(data({ screen: sid, variant: vid, sha: kept.sha, refs: variant.refs, dry: kept.dry, redrawn, ...(read.drift === null ? { eye: read.why ?? "unread" } : { drift: read.drift }) }), c.ctx);
}

/* ── The look's draws (S3 WP-L3) ──────────────────────────────────────────── */

const goneOr = async (r: Promise<Result<unknown>>): Promise<string | undefined> => {
  const w = await r;
  if (w.ok) return undefined;
  if (w.error.code === "not-found") return w.error.message;
  throw w.error;
};

async function sampleAct(c: Ctx): Promise<StepOutcome> {
  const want = c.req.sample;
  if (want === undefined) throw new AppError("internal", `job ${c.ctx.job.id} carries no sample`);
  const out = { sample: want.artId, screen: want.screenId ?? "concept" };
  const first = await readGame(c.req.slug);
  if (!(lookIn(first, want.seed).art ?? []).some((a) => a.id === want.artId)) return madePaid(data({ ...out, gone: `${first.slug} no longer holds the art style ${want.artId}` }), c.ctx);
  if (want.screenId === undefined) return conceptSampleAct(c, first, out);
  const s0 = screenOf(first, want.screenId);
  if (s0 === undefined) return madePaid(data({ ...out, gone: `${want.screenId} is no longer in ${first.slug}` }), c.ctx);
  const plate = await ensurePlate(c, s0.locationId);
  const sheets: { readonly name: string; readonly sha: string }[] = [];
  for (const r of foreground(first, s0)) sheets.push({ name: r.name, sha: (await ensureSheet(c, r.id)).sha });
  const g = await readGame(c.req.slug);
  const s = screenOf(g, want.screenId);
  if (s === undefined) return madePaid(data({ ...out, gone: `${want.screenId} is no longer in ${g.slug}` }), c.ctx);
  const prompt = samplePrompt(g, s, want.look);
  if (!prompt.ok) throw prompt.error;
  const refs = [{ name: `plate:${s.locationId}`, bytes: await bytesOf(c.blobs, plate.sha, `the plate of ${s.locationId}`) }];
  for (const [i, r] of foreground(g, s).entries()) refs.push({ name: `sheet:${r.id}`, bytes: await bytesOf(c.blobs, sheets[i]?.sha ?? "", `the sheet of ${r.id}`) });
  const drawn = await drawOne(c, `sample:${want.artId}:${s.id}`, prompt.value, "16:9", refs);
  fence(c.ctx);
  const gone = await goneOr(landSample(c.req.slug, want.artId, { screenId: s.id, sha: drawn.sha, dry: drawn.dry }, want.seed));
  return madePaid(data({ ...out, sha: drawn.sha, dry: drawn.dry, ...(gone === undefined ? {} : { gone }) }), c.ctx);
}

/** A sample of a game with no screen yet (WP-L4): the concept drawn once in the style's words, no references. */
async function conceptSampleAct(c: Ctx, g: Game, out: Readonly<Record<string, string>>): Promise<StepOutcome> {
  const want = c.req.sample;
  if (want === undefined) throw new AppError("internal", `job ${c.ctx.job.id} carries no sample`);
  const prompt = conceptSamplePrompt(g, want.look);
  if (!prompt.ok) throw prompt.error;
  const drawn = await drawOne(c, `sample:${want.artId}:concept`, prompt.value, "16:9", []);
  fence(c.ctx);
  const gone = await goneOr(landSample(c.req.slug, want.artId, { sha: drawn.sha, dry: drawn.dry }, want.seed));
  return madePaid(data({ ...out, sha: drawn.sha, dry: drawn.dry, ...(gone === undefined ? {} : { gone }) }), c.ctx);
}

async function ornamentAct(c: Ctx, slot: HudOrnamentSlot): Promise<StepOutcome> {
  const want = c.req.ornaments;
  if (want === undefined) throw new AppError("internal", `job ${c.ctx.job.id} carries no ornaments`);
  const out = { hud: want.hudId, ornament: slot };
  const first = await readGame(c.req.slug);
  if (!(lookIn(first, want.seed).hud ?? []).some((h) => h.id === want.hudId)) return madePaid(data({ ...out, gone: `${first.slug} no longer holds the HUD style ${want.hudId}` }), c.ctx);
  const prompt = want.prompts[slot];
  const drawn = await drawOne(c, `ornament:${want.hudId}:${slot}`, prompt, ORNAMENT_ASPECT[slot], []);
  fence(c.ctx);
  const ornament = { blobSha: drawn.sha, prompt, at: new Date().toISOString(), ...(drawn.dry ? { dry: true as const } : {}) };
  const gone = await goneOr(landOrnament(c.req.slug, want.hudId, slot, ornament, want.seed));
  return madePaid(data({ ...out, sha: drawn.sha, dry: drawn.dry, ...(gone === undefined ? {} : { gone }) }), c.ctx);
}

/* ── The binding ──────────────────────────────────────────────────────────── */

/** The request an art job carries: the event its confirm wrote beside the enqueue. */
export function artRequestOf(store: Store, jobId: string): Result<ArtRequest> {
  const page = queryEvents(store, { type: [ART_REQUEST], subject: { kind: "job", id: jobId }, limit: 1 });
  if (!page.ok) return page;
  const e = page.value.events[0];
  return e === undefined ? err("not-found", `job ${jobId} carries no game art request`) : parseArtRequest(e.data);
}

const processStore = (): Result<Store> => {
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
};

/** An act inside the step's guard: a lost fence is the new holder's, any other failure is the job's sentence. */
async function guarded(store: () => Result<Store>, e: ArtEngines, req: ArtRequest, ctx: StepContext, act: (c: Ctx) => Promise<StepOutcome>): Promise<StepOutcome> {
  try {
    const s = store();
    if (!s.ok) throw s.error;
    return await act({ e, blobs: blobStore(blobRootOf(s.value)), ctx, req });
  } catch (x) {
    if (isAppError(x) && x.code === "conflict" && (x.detail === "taken-over" || x.detail === "released" || x.detail === "expired")) throw x;
    return { kind: "fatal", code: isAppError(x) ? x.code : "internal", message: errorMessage(x) };
  }
}

/** Production's engines are Codex on the seat and Fable; a test hands fakes. */
export function gameArtProducer(o: { readonly store?: () => Result<Store>; readonly engines?: ArtEngines } = {}): Producer {
  const store = o.store ?? processStore;
  const e = o.engines ?? {};
  return defineGameArt(GAME_ART_LANE, {
    request: (job) => {
      const s = store();
      return s.ok ? artRequestOf(s.value, job.id) : s;
    },
    sheet: (req, roleId, ctx) => guarded(store, e, req, ctx, (c) => sheetAct(c, roleId)),
    plate: (req, locationId, ctx) => guarded(store, e, req, ctx, (c) => plateAct(c, locationId)),
    variant: (req, screenId, variantId, ctx) => guarded(store, e, req, ctx, (c) => variantAct(c, screenId, variantId)),
    sample: (req, ctx) => guarded(store, e, req, ctx, (c) => sampleAct(c)),
    ornament: (req, slot, ctx) => guarded(store, e, req, ctx, (c) => ornamentAct(c, slot)),
  });
}

/** Drive one art job on this process (a CLI after a confirm, a test): the worker's rules. */
export function driveArt(store: Store, jobId: string, o: { readonly dryOnly?: boolean; readonly engines?: ArtEngines } = {}): Promise<Result<RunReport>> {
  const producer = gameArtProducer({ store: () => ok(store), ...(o.engines === undefined ? {} : { engines: o.engines }) });
  return runJob(effectsFor(store, store.location), producer, jobId, { dryOnly: o.dryOnly ?? dryOnlyFrom(process.env) });
}
