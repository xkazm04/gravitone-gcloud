import { AppError, err, ok, type Result } from "@gt/domain/errors";
import type { Game } from "@gt/domain/game";
import type { BankEntry, Framing, ShotCard } from "@gt/domain/gameBank";
import { laneSlots, LANE_CAPACITY } from "@gt/domain/lane";
import type { LiveRun, LiveScreen } from "@gt/domain/gameWorld";
import { blobStore, type BlobStore } from "@gt/kernel/blob";
import { snapshotOf } from "@gt/kernel/lease";

import { blobRootOf, kernel } from "../kernelProcess.ts";
import { GAME_ART_LANE, LIVE_ART_DRAW, type ArtDraw } from "../producers/gameArt.ts";
import { localBank, shotOfScreen, type PictureBank } from "./bank.ts";
import { drawLookOf, foreground, restyles, screenPrompt } from "./draw.ts";
import { readGameNow } from "./jobs.ts";
import type { ReasonFn } from "./live.ts";
import { readRun, writeRun } from "./runs.ts";

// LATE PAINT (spark dating-sim WP-C): a live scene's picture. Bank first (./bank.ts lookup); on a miss, one Codex draw on
// the seat ($0, no receipt: the owner's own play, capped by mechanics `world.paintsPerRun`) with the place's plate and the
// foreground roles' sheets as references (./draw.ts), filed in the bank and named on the run. A draw already running for
// the screen is answered `pending`; the player shows the prepared still and fades the picture in when it lands.
//
// ONE SEARCH PER SCREEN. The in-flight mark is set before the bank's seat turn, not only before the draw: a player that
// asks again while the bank is still deciding is answered `pending` instead of buying a second seat turn and counting a
// second miss. The first caller waits for the bank (at most its 8 s) and gets a hit at once; a miss starts the draw and
// answers `pending`. The mark is module memory: a restarted server forgets a draw it was running, and the next ask
// starts another (the run's `paints` still counts only the draws that landed).
//
// THE CAP COUNTS WHAT IS RUNNING. `paints` grows when a draw lands; draws still running for the run are counted beside
// it, so three screens asked at once on a run with one paint left start one draw, not three.
//
// THE SEAT KEEPS A SLOT FREE (as lib/games/jobs.ts keeps one for portraits): a late draw is not a kernel job and holds
// no lease, so it starts only while fewer than all but one of `seat.text`'s slots are leased; otherwise no draw now
// (null) and the prepared still stays. A later ask tries again.
//
// WHAT IS NOT DRAWN LATE: a place with no plate or a foreground role with no sheet. The screen prompt names its images
// (image 1 the plate, 2-3 the sheets) and a late draw does not stop to draw a reference first: null, the prepared still.

export type PaintAnswer = { readonly blobSha: string } | { readonly pending: true } | null;

type Blobs = Pick<BlobStore, "put" | "read">;

/** Every dependency, injectable; the app passes none. */
export type PaintDeps = {
  readonly bank?: PictureBank;
  readonly reason?: ReasonFn;
  readonly readGame?: (slug: string) => Result<Game>;
  readonly readRun?: (slug: string, runId: string) => Result<LiveRun>;
  readonly writeRun?: (run: LiveRun) => Result<LiveRun>;
  readonly draw?: ArtDraw;
  readonly blobs?: () => Result<Blobs>;
  /** Whether the seat has a slot to spare for a late draw. */
  readonly seatFree?: () => boolean;
  readonly clock?: () => Date;
};

/** A framing's camera, as ./draw.ts names the three variants. */
const VARIANT_OF: Readonly<Record<Framing, string>> = { wide: "v1", two: "v2", close: "v3" };

/** A screen's search or draw, by `<slug>/<runId>/<screenId>`; `drawing` the keys whose draw is running. */
const running = new Map<string, Promise<void>>();
const drawing = new Set<string>();
const keyOf = (slug: string, runId: string, screenId: string): string => `${slug}/${runId}/${screenId}`;
const drawsFor = (slug: string, runId: string): number => [...drawing].filter((k) => k.startsWith(`${slug}/${runId}/`)).length;

type Deps = Required<Omit<PaintDeps, "reason">> & Pick<PaintDeps, "reason">;

/** The search or draw running for a screen, for a test (or a caller) to wait on. */
export const paintRunning = (slug: string, runId: string, screenId: string): Promise<void> | undefined => running.get(keyOf(slug, runId, screenId));

function processBlobs(): Result<Blobs> {
  const k = kernel();
  return k.ok ? ok(blobStore(blobRootOf(k.value.store))) : k;
}

/** Fewer than all but one of the seat's slots leased. */
export function seatHasRoom(): boolean {
  const k = kernel();
  if (!k.ok) return false;
  const held = k.value.store.read((r) => laneSlots(GAME_ART_LANE).filter((s) => snapshotOf(r, s).row?.held !== undefined).length);
  return held.ok && held.value < LANE_CAPACITY[GAME_ART_LANE] - 1;
}

/** The run with a screen's picture named (and a draw counted): read fresh, written at once. */
function nameOnRun(d: Pick<Deps, "readRun" | "writeRun">, slug: string, runId: string, screenId: string, entryId: string, drew: boolean): Result<LiveRun> {
  const run = d.readRun(slug, runId);
  if (!run.ok) return run;
  return d.writeRun({ ...run.value, pictures: { ...run.value.pictures, [screenId]: entryId }, paints: run.value.paints + (drew ? 1 : 0) });
}

type Drawing = { readonly prompt: string; readonly refs: readonly { readonly what: string; readonly sha: string }[] };

/** What a late draw of the screen needs, or why it is not drawn late. */
function drawingOf(g: Game, s: LiveScreen, shot: ShotCard): Result<Drawing> {
  const look = drawLookOf(g);
  if (look === undefined) return err("refused", `${g.slug} has no look to draw in`);
  const plate = g.locations.find((l) => l.id === s.locationId)?.plateSha;
  if (plate === undefined) return err("refused", `${s.locationId} has no plate yet`);
  const refs = [{ what: `the plate of ${s.locationId}`, sha: plate }];
  for (const r of foreground(g, s)) {
    if (r.sheetSha === undefined) return err("refused", `${r.id} has no sheet yet`);
    refs.push({ what: `the sheet of ${r.id}`, sha: r.sheetSha });
  }
  const prompt = screenPrompt(g, s, VARIANT_OF[shot.framing], look.words, { restyle: restyles(look) });
  return prompt.ok ? ok({ prompt: prompt.value, refs }) : prompt;
}

async function drawAndFile(d: Deps, slug: string, runId: string, s: LiveScreen, shot: ShotCard, w: Drawing): Promise<void> {
  const blobs = d.blobs();
  if (!blobs.ok) throw blobs.error;
  const refs: Uint8Array[] = [];
  for (const r of w.refs) {
    const bytes = await blobs.value.read({ sha256: r.sha, bytes: 0, mime: "image/png" });
    if (!bytes.ok) throw new AppError(bytes.error.code, `${r.what}: ${bytes.error.message}`, { cause: bytes.error });
    refs.push(bytes.value);
  }
  const drawn = await d.draw(w.prompt, { aspect: "16:9", refs });
  const put = await blobs.value.put(drawn.png, "image/png");
  if (!put.ok) throw put.error;
  const filed = d.bank.file(slug, { blobSha: put.value.sha256, shot, prompt: w.prompt, at: d.clock().toISOString(), from: "live" });
  if (!filed.ok) throw filed.error;
  const named = nameOnRun(d, slug, runId, s.id, filed.value.id, true);
  if (!named.ok) throw named.error;
}

/** Bank, then a draw: the screen's search, run once while the mark is held. */
async function search(d: Deps, g: Game, run: LiveRun, s: LiveScreen, key: string, settle: () => void): Promise<Result<PaintAnswer>> {
  const shot = s.shot === undefined ? shotOfScreen(g, s) : ok(s.shot);
  if (!shot.ok) return shot;
  const card = shot.value;
  const found = await d.bank.lookup(g.slug, card, d.reason === undefined ? {} : { reason: d.reason });
  if (!found.ok) return found;
  if (found.value !== null) return named(d, g.slug, run.id, s.id, found.value);
  const cap = g.mechanics?.world?.paintsPerRun ?? 0;
  const fresh = d.readRun(g.slug, run.id);
  if (!fresh.ok) return fresh;
  if (fresh.value.paints + drawsFor(g.slug, run.id) >= cap) return ok(told(g.slug, s.id, `the run drew its ${cap}`));
  if (!d.seatFree()) return ok(told(g.slug, s.id, "the seat has no slot to spare"));
  const w = drawingOf(g, s, card);
  if (!w.ok) return ok(told(g.slug, s.id, w.error.message));
  const job = drawAndFile(d, g.slug, run.id, s, card, w.value).then(
    () => console.log(`[game-paint] ${g.slug} ${run.id} ${s.id}: drawn and filed`),
    (e: unknown) => console.warn(`[game-paint] ${g.slug} ${run.id} ${s.id}: the draw failed - ${e instanceof Error ? e.message : String(e)}`),
  );
  drawing.add(key);
  running.set(
    key,
    job.finally(() => {
      drawing.delete(key);
      settle();
    }),
  );
  return ok({ pending: true });
}

function named(d: Deps, slug: string, runId: string, screenId: string, e: BankEntry): Result<PaintAnswer> {
  const r = nameOnRun(d, slug, runId, screenId, e.id, false);
  return r.ok ? ok({ blobSha: e.blobSha }) : r;
}

function told(slug: string, screenId: string, why: string): null {
  console.log(`[game-paint] ${slug} ${screenId}: not drawn (${why}); the prepared still stays`);
  return null;
}

export async function paintFor(slug: string, runId: string, screenId: string, deps: PaintDeps = {}): Promise<Result<PaintAnswer>> {
  const d: Deps = {
    bank: deps.bank ?? localBank,
    ...(deps.reason === undefined ? {} : { reason: deps.reason }),
    readGame: deps.readGame ?? readGameNow,
    readRun: deps.readRun ?? readRun,
    writeRun: deps.writeRun ?? writeRun,
    draw: deps.draw ?? LIVE_ART_DRAW,
    blobs: deps.blobs ?? processBlobs,
    seatFree: deps.seatFree ?? seatHasRoom,
    clock: deps.clock ?? (() => new Date()),
  };
  const g = d.readGame(slug);
  if (!g.ok) return g;
  if (g.value.mechanics?.world === undefined) return err("refused", `${slug} has the live world switched off`);
  const run = d.readRun(slug, runId);
  if (!run.ok) return run;
  const s = run.value.screens.find((x) => x.id === screenId);
  if (s === undefined) return err("not-found", `run ${runId} has no screen ${screenId}`);
  const pictured = run.value.pictures[screenId];
  if (pictured !== undefined) {
    const b = d.bank.read(slug);
    if (!b.ok) return b;
    const e = b.value.entries.find((x) => x.id === pictured);
    if (e !== undefined) return ok({ blobSha: e.blobSha });
  }
  const key = keyOf(slug, runId, screenId);
  if (running.has(key)) return ok({ pending: true });
  // Held for the search; a draw it starts replaces the mark with its own and clears it when it lands.
  let release = (): void => undefined;
  running.set(key, new Promise<void>((resolve) => (release = resolve)));
  const settle = (): void => {
    running.delete(key);
  };
  try {
    const out = await search(d, g.value, run.value, s, key, settle);
    if (!out.ok || out.value === null || !("pending" in out.value)) settle();
    return out;
  } catch (e) {
    settle();
    throw e;
  } finally {
    release();
  }
}
