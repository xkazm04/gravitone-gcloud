import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor, EventData } from "@gt/domain/event";
import type { Game } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { LANE_CAPACITY } from "@gt/domain/lane";
import type { Pose } from "@gt/domain/gameStaging";
import type { Receipt } from "@gt/domain/produce";
import { SPEECH_V3 } from "@gt/domain/voiceCast";
import { armLive, dryOnlyFrom, DRY } from "@gt/kernel/dryrun";
import { append, rowsToEvents } from "@gt/kernel/events";
import { enqueueIn, loadJob } from "@gt/kernel/job";
import { readQueue } from "@gt/kernel/records/read";
import { receiptFor, type PlanLine } from "@gt/kernel/records/receipt";
import type { Reader, Store } from "@gt/kernel/store";
import { ART_REQUEST, GAME_ART } from "@gt/producers/game-art/define";
import { GAME_LINES, LINES_REQUEST } from "@gt/producers/game-lines/define";

import { kernel } from "../kernelProcess.ts";
import { artDrawOption, DRAW_SECONDS, GAME_ART_LANE } from "../producers/gameArt.ts";
import { GAME_LINES_LANE, lineEstimate, linesOption, lineWork } from "../producers/gameLines.ts";
import { artChunks } from "./chunks.ts";
import { artWork, portraitChunks, type DrawLook } from "./draw.ts";
import { isLookScope, lookWork, type LookScope } from "./lookDraw.ts";
import { gameDir, isGameSlug } from "./store.ts";

// WHAT A GAME ASKS THE KERNEL TO MAKE (spark games). The outside agent never spends: it calls these through the MCP
// door (WP2) and gets a RECEIPT back; the owner confirms it in the app (S2) or a confirm call. The producers are
// `game-art` (Codex on the seat, $0, references: a location plate + up to two role sheets; lib/producers/gameArt.ts)
// and `game-lines` (ElevenLabs in the role's cast voice, on the engine it was cast on, priced per character; lib/producers/gameLines.ts).
//
// A RECEIPT IS ITS TOKEN. An ask prices the work through the kernel receipt path (`receiptFor`: the lines, their
// options, the queue as read) and records `game.ask` {slug, producer, scope} under the subject `game-ask:<token>`. The
// confirm finds that record, prices the same scope again and launches only when the token still matches; otherwise it
// answers with the fresh ask (the Confirmed<T> pattern: nothing launched, the receipt as it reads now). The token is
// computed for a live launch whatever mode the owner later confirms in: a dry confirm of a live-priced receipt spends
// nothing, and the agent never chooses the mode.
//
// A SCREENS ART ASK SPLITS ACROSS THE SEAT (S2): one receipt, one confirm, up to LANE_CAPACITY["seat.text"] jobs
// (./chunks.ts says how; job ids gameChunkJobId). A read-only game (another device's) prices nothing. `usd` is null where
// the price row has no rate, never a guessed figure.
//
// PORTRAITS LEAVE A SLOT FREE (spark game-engine WP-D): a portraits receipt splits over one job fewer than the seat has
// slots, so the seat's other work is not behind a whole cast's faces. A job holds one slot for its life (the kernel
// leases `seat.text#<i>`), so the number of jobs is the number of slots.
//
// A RECEIPT REHEARSED DRY can still be confirmed live: its dry jobs settled, and if what they left did not change the
// price (a dry portrait never replaces a drawn one), the live jobs launch beside them under `<job>:live`.
//
// THE PICKED ART STYLE (S3 WP-L4): an art ask on a game with a picked art style is drawn in it - the receipt names it
// ("in Woodcut broadside") and the request carries it (./draw.ts drawLookOf), so the job draws what was priced.
//
// THE LOOK'S DRAWS (S3 WP-L3) ride the same producer, receipt and confirm: an art style's sample and a HUD's three
// ornaments are `game-art` work too (./lookDraw.ts names it), priced per draw at the seat's $0, one job each.
//
// SYNCHRONOUS, as the WP0 contract has it: an ask reads game.json with a synchronous read through the same door
// (`parseGame`) the store's own read passes; the acts that run later read through lib/games/store.ts.

/** What to draw. `cast` = an invariant sheet per role without one; `locations` = a plate per location without one;
 *  `screens` = three variants per screen (every screen without a picked variant, or the named ones); `portraits` = one
 *  per pose (./draw.ts DEFAULT_POSES, or the named ones) that a speaking role, or a named one, has not had drawn - naming
 *  both roles and poses draws those again. Sheets and plates a screen or a portrait needs are drawn first, unasked. */
export type ArtScope =
  | { readonly kind: "cast" }
  | { readonly kind: "locations" }
  | { readonly kind: "screens"; readonly screenIds?: readonly string[] }
  | { readonly kind: "portraits"; readonly roleIds?: readonly string[]; readonly poses?: readonly Pose[] };

/** What to voice. `uncovered` = every line with no recorded take (optionally only on the named screens); `line` = one line,
 *  a new take (the screen modal's regenerate). */
export type LineScope =
  | { readonly kind: "uncovered"; readonly screenIds?: readonly string[] }
  | { readonly kind: "line"; readonly screenId: string; readonly lineId: string };

/** A priced ask, not yet launched. `usd` is 0 for seat work and null where the price row declares no rate (speech:
 *  ElevenLabs credits, read per call), never a guessed figure; `units` = draws or characters. */
export type GameAsk = {
  readonly receiptId: string;
  readonly producer: "game-art" | "game-lines";
  readonly units: number;
  readonly usd: number | null;
  /** One line, the work's subject: "41 screens x 3 variants on the Codex seat". */
  readonly what: string;
};

/** A confirm's answer: launched, or stale with the ask as it reads now. */
export type GameConfirmed = { readonly kind: "launched"; readonly jobIds: readonly string[] } | { readonly kind: "stale"; readonly fresh: GameAsk };

/** Test and CLI seams; the app passes none. */
/** `actor`: who asked - the agent principal through the MCP door; absent, the owner asking in the app. */
export type AskOptions = { readonly store?: Store; readonly now?: number; readonly actor?: Actor };
export type ConfirmOptions = AskOptions & { readonly dryOnly?: boolean };

/** The event an ask leaves, so a confirm by receipt id knows what was priced. */
export const GAME_ASK_EVENT = "game.ask";
const ASK_SUBJECT = "game-ask";
const OWNER: Actor = { kind: "operator", id: "operator" };

const data = (x: unknown): EventData => JSON.parse(JSON.stringify(x)) as EventData;
const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function storeOf(o: AskOptions): Result<Store> {
  if (o.store !== undefined) return ok(o.store);
  const k = kernel();
  return k.ok ? ok(k.value.store) : k;
}

/** game.json, read now through the door. */
export function readGameNow(slug: string): Result<Game> {
  if (!isGameSlug(slug)) return err("not-found", `${slug.slice(0, 64)} is not a game`);
  let raw: string;
  try {
    raw = readFileSync(path.join(gameDir(slug), "game.json"), "utf8");
  } catch {
    return err("not-found", `there is no game ${slug}`);
  }
  try {
    return parseGame(JSON.parse(raw));
  } catch {
    return err("invalid", `${slug}/game.json is not JSON`);
  }
}

/* ── Pricing ──────────────────────────────────────────────────────────────── */

/** `requests`: the job requests a confirm launches, one per chunk (an art ask splits across the seat; ./chunks.ts). */
type Priced = { readonly ask: Omit<GameAsk, "receiptId">; readonly receipt: Receipt; readonly requests: readonly EventData[] };
type Scope = { readonly producer: "game-art"; readonly scope: ArtScope | LookScope } | { readonly producer: "game-lines"; readonly scope: LineScope };

function priceLook(r: Reader, g: Game, scope: LookScope, now: number): Result<Priced> {
  const w = lookWork(g, scope);
  if (!w.ok) return w;
  const { units } = w.value;
  const line: PlanLine = { key: `game-art:${g.slug}/${scope.kind}:${scope.kind === "sample" ? scope.artId : scope.hudId}@${w.value.digest}`, label: `game art · ${plural(units, "draw")}`, lane: GAME_ART_LANE, units, option: artDrawOption(), after: [], order: 0, status: "pending" };
  const receipt = receiptFor({ subject: { kind: "run", lane: "image" }, lines: [line], plan: [line], queue: readQueue(r), capacity: LANE_CAPACITY, now, mode: "live" });
  const item = w.value.sample !== undefined ? { sample: w.value.sample } : w.value.ornaments !== undefined ? { ornaments: w.value.ornaments } : {};
  const look = w.value.look === undefined ? {} : { look: requestLook(w.value.look) };
  const request = data({ slug: g.slug, sheets: w.value.sheets, plates: w.value.plates, variants: [], ...item, ...look, estimates: { draw: { seconds: DRAW_SECONDS, usd: 0 } } });
  return ok({ ask: { producer: GAME_ART, units, usd: 0, what: w.value.what }, receipt, requests: [request] });
}

/** The look a job's request carries (WP-L4): a picked art style only; the game's own look travels as nothing. */
function requestLook(l: DrawLook): { readonly artId: string; readonly name: string; readonly words: string } | undefined {
  return l.artId === undefined ? undefined : { artId: l.artId, name: l.name ?? l.artId, words: l.words };
}

function priceArt(r: Reader, g: Game, scope: ArtScope, now: number): Result<Priced> {
  const w = artWork(g, scope);
  if (!w.ok) return w;
  const { sheets, plates, variants, portraits } = w.value;
  const units = sheets.length + plates.length + variants.length + portraits.length;
  const skipped = w.value.skipped.length === 0 ? "" : `; ${plural(w.value.skipped.length, "screen")} not drawable: ${w.value.skipped.join("; ")}`;
  if (units === 0) return err("refused", `${g.slug}: nothing to draw for ${scope.kind}${skipped}`);
  const screens = new Set(variants.map((v) => v.screenId)).size;
  const parts = [variants.length === 0 ? "" : `${plural(screens, "screen")}, ${plural(variants.length, "variant")}`, portraits.length === 0 ? "" : `${plural(new Set(portraits.map((p) => p.roleId)).size, "role")}, ${plural(portraits.length, "portrait")}`, sheets.length === 0 ? "" : plural(sheets.length, "cast sheet"), plates.length === 0 ? "" : plural(plates.length, "location plate")].filter((p) => p !== "");
  const line: PlanLine = { key: `game-art:${g.slug}/${scope.kind}@${w.value.digest}`, label: `game art · ${plural(units, "draw")}`, lane: GAME_ART_LANE, units, option: artDrawOption(), after: [], order: 0, status: "pending" };
  const receipt = receiptFor({ subject: { kind: "run", lane: "image" }, lines: [line], plan: [line], queue: readQueue(r), capacity: LANE_CAPACITY, now, mode: "live" });
  const slots = LANE_CAPACITY[GAME_ART_LANE];
  const faces = scope.kind === "portraits";
  const chunks = faces ? portraitChunks({ sheets, portraits }, slots - 1).map((c) => ({ ...c, plates: [], variants: [] })) : artChunks(g, { sheets, plates, variants }, slots);
  const carried = requestLook(w.value.look);
  const look = carried === undefined ? {} : { look: carried };
  const requests = chunks.map((c) => data({ slug: g.slug, ...c, ...look, estimates: { draw: { seconds: DRAW_SECONDS, usd: 0 } } }));
  const split = chunks.length > 1 ? `, as ${chunks.length} jobs side by side on ${faces ? `${slots - 1} of ` : ""}the seat's ${slots} slots` : "";
  const style = carried === undefined ? "" : ` in ${carried.name}`;
  return ok({ ask: { producer: GAME_ART, units, usd: 0, what: `${parts.join(" + ")}${style} on the Codex seat${split}${skipped}` }, receipt, requests });
}

function priceLines(r: Reader, g: Game, scope: LineScope, now: number): Result<Priced> {
  const w = lineWork(g, scope);
  if (!w.ok) return w;
  const skipped = w.value.skipped === 0 ? "" : `; ${plural(w.value.skipped, "line")} skipped: no cast voice for ${w.value.skipped === 1 ? "its role" : "their roles"}`;
  if (w.value.units.length === 0) return err("refused", `${g.slug}: no line to voice${skipped}`);
  const on = new Date(now).toISOString();
  const units = w.value.units.map((u) => ({ ...u, estimate: lineEstimate(u.chars, on, u.model) }));
  const digestOf = (some: typeof units): string => createHash("sha256").update(some.map((u) => `${u.screenId}/${u.lineId}#${g.screens.find((s) => s.id === u.screenId)?.lines.find((l) => l.id === u.lineId)?.takes.length ?? 0}:${u.voiceId}:${u.chars}:${u.text}:${u.direction ?? ""}${u.model === undefined ? "" : `:${u.model}`}${u.settings === undefined ? "" : `:${u.settings.stability}/${u.settings.similarity}`}`).join("\u0000")).digest("hex").slice(0, 16);
  // One receipt line per engine: each is another price row, and a game can hold voices cast on both.
  const engines = [...new Set(units.map((u) => u.model ?? SPEECH_V3))].sort();
  const lines = engines.map((model, order): PlanLine => {
    const some = units.filter((u) => (u.model ?? SPEECH_V3) === model);
    return { key: `game-lines:${g.slug}/${scope.kind}@${digestOf(some)}`, label: `game lines · ${plural(some.length, "line")}`, lane: GAME_LINES_LANE, units: some.reduce((n, u) => n + u.chars, 0), option: linesOption(on, model), after: [], order, status: "pending" };
  });
  const receipt = receiptFor({ subject: { kind: "run", lane: "audio" }, lines, plan: lines, queue: readQueue(r), capacity: LANE_CAPACITY, now, mode: "live" });
  const usd = receipt.totals.unpriced === 0 ? receipt.totals.usd : null;
  const priced = usd !== null ? `$${usd.toFixed(2)}` : `unpriced (${linesOption(on, engines[0]).unpricedReason ?? "ElevenLabs credits"})`;
  return ok({ ask: { producer: GAME_LINES, units: w.value.chars, usd, what: `${plural(units.length, "line")}, ${plural(w.value.chars, "character")} in cast voices on ElevenLabs ${engines.map((m) => m.replace("eleven_", "")).join(" and ")}, ${priced}${skipped}` }, receipt, requests: [data({ slug: g.slug, lines: units })] });
}

function priced(r: Reader, slug: string, s: Scope, now: number): Result<Priced> {
  const g = readGameNow(slug);
  if (!g.ok) return g;
  if (g.value.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${g.value.readOnly.owner} owns it`);
  if (s.producer === "game-lines") return priceLines(r, g.value, s.scope, now);
  return isLookScope(s.scope) ? priceLook(r, g.value, s.scope, now) : priceArt(r, g.value, s.scope, now);
}

/** The ask as the caller sees it, its record left in the ledger for the confirm. */
function ask(slug: string, s: Scope, o: AskOptions): Result<GameAsk> {
  const store = storeOf(o);
  if (!store.ok) return store;
  const now = o.now ?? Date.now();
  const out = store.value.tx((t): Result<GameAsk> => {
    const p = priced(t, slug, s, now);
    if (!p.ok) return p;
    const receiptId = p.value.receipt.token;
    if (askOf(t, receiptId) === undefined) append(t, { actor: o.actor ?? OWNER, type: GAME_ASK_EVENT, subject: { kind: ASK_SUBJECT, id: receiptId }, data: data({ slug, ...s }) });
    return ok({ receiptId, ...p.value.ask });
  });
  return out.ok ? out.value : out;
}

export function askArt(slug: string, scope: ArtScope, o: AskOptions = {}): Result<GameAsk> {
  return ask(slug, { producer: GAME_ART, scope }, o);
}

/** An art style's sample, or a HUD's ornaments (S3 WP-L3): priced like any art ask, confirmed by the same confirm. */
export function askLook(slug: string, scope: LookScope, o: AskOptions = {}): Result<GameAsk> {
  return ask(slug, { producer: GAME_ART, scope }, o);
}

export function askLines(slug: string, scope: LineScope, o: AskOptions = {}): Result<GameAsk> {
  return ask(slug, { producer: GAME_LINES, scope }, o);
}

/* ── The confirm ──────────────────────────────────────────────────────────── */

type Asked = { readonly slug: string } & Scope;

function askOf(r: Reader, receiptId: string): Asked | undefined {
  const rows = r.all("SELECT * FROM events WHERE type = ? AND subject_kind = ? AND subject_id = ? ORDER BY seq DESC LIMIT 1", GAME_ASK_EVENT, ASK_SUBJECT, receiptId);
  const events = rowsToEvents(rows);
  if (!events.ok) return undefined;
  const d = events.value[0]?.data as Readonly<Record<string, unknown>> | undefined;
  if (d === undefined || typeof d["slug"] !== "string" || (d["producer"] !== GAME_ART && d["producer"] !== GAME_LINES) || typeof d["scope"] !== "object") return undefined;
  return d as unknown as Asked;
}

export const gameJobId = (producer: string, slug: string, receiptId: string): string => `job:${producer}:${slug}:${receiptId.slice(0, 16)}`;
/** A receipt's i-th job (0-based): the first keeps gameJobId, so a one-chunk receipt reads as before. */
export const gameChunkJobId = (base: string, i: number): string => (i === 0 ? base : `${base}:c${i + 1}`);

/** The jobs a receipt launched, in chunk order. */
function launchedOf(r: Reader, base: string): readonly string[] {
  if (r.get("SELECT id FROM jobs WHERE id = ?", base) === undefined) return [];
  const prefix = `${base}:c`;
  const more = r.all("SELECT id FROM jobs WHERE substr(id, 1, ?) = ?", prefix.length, prefix).map((row) => String(row["id"]));
  const n = (id: string): number => Number(/:c(\d+)$/.exec(id)?.[1] ?? 0);
  return [base, ...more.sort((a, b) => n(a) - n(b))];
}

/** Whether these jobs were a rehearsal that is over: all dry, none still to run. */
const rehearsed = (r: Reader, ids: readonly string[]): boolean =>
  ids.length > 0 &&
  ids.every((id) => {
    const { job } = loadJob(r, id);
    return job.mode.kind === "dry" && (job.state === "done" || job.state === "cancelled");
  });

/** Launches a receipt the owner confirmed (never the agent). `mode` live arms spend; dry runs stand-ins. */
export function confirmAsk(receiptId: string, mode: "dry" | "live", o: ConfirmOptions = {}): Result<GameConfirmed> {
  const actor = o.actor ?? OWNER;
  if (actor.kind === "agent") return err("refused", "a game's receipt is confirmed by its owner, never by the agent that asked for it");
  const store = storeOf(o);
  if (!store.ok) return store;
  const now = o.now ?? Date.now();
  const dryOnly = o.dryOnly ?? dryOnlyFrom(process.env);
  const out = store.value.tx((t): Result<GameConfirmed> => {
    const asked = askOf(t, receiptId);
    if (asked === undefined) return err("not-found", `no game ask has the receipt ${receiptId.slice(0, 80)}`);
    const first = gameJobId(asked.producer, asked.slug, receiptId);
    const jobId = mode === "live" && rehearsed(t, launchedOf(t, first)) ? `${first}:live` : first;
    // Confirmed twice in one mode: the jobs it launched, never a second set.
    const held = launchedOf(t, jobId);
    if (held.length > 0) return ok({ kind: "launched", jobIds: held });
    const p = priced(t, asked.slug, asked, now);
    if (!p.ok) return p;
    if (p.value.receipt.token !== receiptId) {
      const fresh = p.value.receipt.token;
      if (askOf(t, fresh) === undefined) append(t, { actor, type: GAME_ASK_EVENT, subject: { kind: ASK_SUBJECT, id: fresh }, data: data(asked) });
      return ok({ kind: "stale", fresh: { receiptId: fresh, ...p.value.ask } });
    }
    const m = mode === "dry" ? ok(DRY) : armLive(actor, t.at, `game ${asked.producer} receipt ${receiptId.slice(0, 12)} confirmed`, { dryOnly });
    if (!m.ok) return m;
    const art = asked.producer === GAME_ART;
    const jobIds = p.value.requests.map((request, i) => {
      const id = gameChunkJobId(jobId, i);
      enqueueIn(t, { id, of: { kind: "run", id: `game:${asked.slug}/${receiptId.slice(0, 16)}` }, producer: asked.producer, lane: art ? GAME_ART_LANE : GAME_LINES_LANE, mode: m.value }, actor);
      append(t, { actor, type: art ? ART_REQUEST : LINES_REQUEST, subject: { kind: "job", id }, data: data({ ...(request as object), receiptId, by: actor.id }) });
      return id;
    });
    return ok({ kind: "launched", jobIds });
  });
  return out.ok ? out.value : out;
}
