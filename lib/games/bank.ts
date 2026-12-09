import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import { NARRATOR, type Game, type Location, type Screen } from "@gt/domain/game";
import { BANK_ENTRY_RE, BANK_MAX, EMPTY_STATS, rankShots, type Bank, type BankEntry, type Framing, type ShotCard } from "@gt/domain/gameBank";
import { parseBank, parseShot } from "@gt/domain/gameBank.schema";
import { renameRetryingSync } from "@gt/kernel/renameRetrySync";

import { DRAW_SECONDS } from "../producers/gameArt.ts";
import { reason as routerReason } from "../text/router.ts";
import type { TurnClass } from "../text/types.ts";
import { drawLookOf, platePrompt } from "./draw.ts";
import { readGameNow } from "./jobs.ts";
import { promptText, type ReasonFn } from "./live.ts";
import { gameDir } from "./store.ts";

// THE PICTURE BANK (spark dating-sim WP-C): `<GAMES_STORE_DIR>/<slug>/bank.json` through @gt/domain/gameBank.schema.
// `lookup` = hard key -> word rank (@gt/domain/gameBank rankShots) -> one `game-bank-match` seat turn over the top three
// (pipeline/GAME-BANK-PROMPT.md); a hit counts a use. `file` adds a drawn picture. This interface is the seam a hosted
// service implements later (owner, 2026-12-09: "bank ready, service later").
//
// SYNCHRONOUS READ AND WRITE, as the contract has `read` and `file`: each change is one read and one atomic write with no
// await between them, so two changes in this process never interleave. A lookup's stats are written after its seat turn
// from a FRESH read, never from the bank it ranked. A missing bank.json is an empty bank; one that fails the door is the
// door's sentence verbatim, and nothing is written over it.
//
// THE SEAT DECIDES, THE CODE BOUNDS IT. The answer is `{ match }`: an id that is not one of the candidates shown, an
// answer outside the shape, a seat that cannot answer and one later than 8 s are all a miss - a wrong yes shows a player
// another moment's picture, a wrong no costs one draw. A hit saves DRAW_SECONDS (lib/producers/gameArt.ts, illustrative).

export type BankDeps = { readonly reason?: ReasonFn; readonly template?: string; readonly timeoutMs?: number };

export type PictureBank = {
  readonly read: (slug: string) => Result<Bank>;
  readonly lookup: (slug: string, shot: ShotCard, d?: BankDeps) => Promise<Result<BankEntry | null>>;
  readonly file: (slug: string, e: Omit<BankEntry, "id" | "uses">) => Result<BankEntry>;
};

export const GAME_BANK_TURN = "game-bank-match" satisfies TurnClass;
export const BANK_PROMPT_FILE = path.join("pipeline", "GAME-BANK-PROMPT.md");
export const BANK_TIMEOUT_MS = 8_000;
const BANK_FILE = "bank.json";

function bankFile(slug: string): Result<string> {
  try {
    return ok(path.join(gameDir(slug), BANK_FILE));
  } catch {
    return err("not-found", `${slug.slice(0, 64)} is not a game`);
  }
}

function readBank(slug: string): Result<Bank> {
  const file = bankFile(slug);
  if (!file.ok) return file;
  let raw: string;
  try {
    raw = readFileSync(file.value, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return ok({ slug, entries: [], stats: EMPTY_STATS });
    return err("unavailable", `${slug}/${BANK_FILE} could not be read: ${(e as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err("invalid", `${slug}/${BANK_FILE} is not JSON`);
  }
  const b = parseBank(json);
  if (!b.ok) return b;
  return b.value.slug === slug ? b : err("invalid", `${slug}/${BANK_FILE} names the game ${b.value.slug}`);
}

function writeBank(b: Bank): Result<Bank> {
  const file = bankFile(b.slug);
  if (!file.ok) return file;
  const checked = parseBank(b);
  if (!checked.ok) return checked;
  const tmp = `${file.value}.${process.pid}.${Date.now()}.tmp`;
  try {
    mkdirSync(path.dirname(file.value), { recursive: true });
    writeFileSync(tmp, JSON.stringify(checked.value, null, 2), "utf8");
    renameRetryingSync(tmp, file.value, { retries: 20, delayMs: () => 5 });
  } catch (e) {
    rmSync(tmp, { force: true });
    return err("unavailable", `${b.slug}/${BANK_FILE} could not be written: ${(e as Error).message}`);
  }
  return checked;
}

/** One change of the bank: read, change, write, with no await between. */
function change<T>(slug: string, f: (b: Bank) => Result<{ readonly bank: Bank; readonly out: T }>): Result<T> {
  const b = readBank(slug);
  if (!b.ok) return b;
  const next = f(b.value);
  if (!next.ok) return next;
  const w = writeBank(next.value.bank);
  return w.ok ? ok(next.value.out) : w;
}

const entryNo = (id: string): number => Number(id.slice(2));

function fileEntry(slug: string, e: Omit<BankEntry, "id" | "uses">): Result<BankEntry> {
  return change(slug, (b) => {
    if (b.entries.length >= BANK_MAX.entries) return err("refused", `${slug}'s picture bank holds its most, ${BANK_MAX.entries} pictures`);
    const id = `b-${b.entries.reduce((n, x) => Math.max(n, entryNo(x.id)), 0) + 1}`;
    if (!BANK_ENTRY_RE.test(id)) return err("refused", `${slug}'s picture bank has no entry id left`);
    const entry: BankEntry = { id, blobSha: e.blobSha, shot: e.shot, prompt: e.prompt, at: e.at, uses: 0, from: e.from };
    const stats = e.from === "live" ? { ...b.stats, draws: b.stats.draws + 1 } : b.stats;
    return ok({ bank: { ...b, entries: [...b.entries, entry], stats }, out: entry });
  });
}

const missed = (slug: string, why: string): Result<null> => {
  console.log(`[game-bank] ${slug}: no filed picture fits (${why}); one is drawn`);
  const r = change(slug, (b) => ok({ bank: { ...b, stats: { ...b.stats, misses: b.stats.misses + 1 } }, out: null }));
  return r.ok ? ok(null) : r;
};

const hit = (slug: string, id: string): Result<BankEntry | null> =>
  change(slug, (b) => {
    const e = b.entries.find((x) => x.id === id);
    if (e === undefined) return ok({ bank: { ...b, stats: { ...b.stats, misses: b.stats.misses + 1 } }, out: null });
    const used: BankEntry = { ...e, uses: e.uses + 1 };
    const stats = { ...b.stats, hits: b.stats.hits + 1, savedSeconds: b.stats.savedSeconds + DRAW_SECONDS };
    return ok({ bank: { ...b, entries: b.entries.map((x) => (x.id === id ? used : x)), stats }, out: used });
  });

/** The whole prompt of one match turn. Pure, so a test reads exactly what would be sent; slots filled in one pass. */
export function bankPrompt(template: string, shot: ShotCard, candidates: readonly BankEntry[]): string {
  const slots: Readonly<Record<string, string>> = {
    SHOT: JSON.stringify(shot),
    CANDIDATES: candidates.map((c) => `### ${c.id}\n\nShot: ${JSON.stringify(c.shot)}\n\nDrawn from: ${JSON.stringify(c.prompt)}`).join("\n\n"),
  };
  return template.replace(/\{\{([A-Z_]+)\}\}/g, (all, key: string) => slots[key] ?? all);
}

export const BANK_SCHEMA: Record<string, unknown> = { type: "object", required: ["match"], properties: { match: { type: ["string", "null"] } } };

/** The model's answer through the door: one of the candidates' ids, else null. */
export function matchOf(raw: unknown, ids: readonly string[]): string | null {
  if (typeof raw !== "object" || raw === null) return null;
  const m = (raw as Record<string, unknown>)["match"];
  return typeof m === "string" && ids.includes(m) ? m : null;
}

async function lookup(slug: string, shot: ShotCard, d: BankDeps = {}): Promise<Result<BankEntry | null>> {
  const b = readBank(slug);
  if (!b.ok) return b;
  const ranked = rankShots(shot, b.value.entries);
  if (ranked.length === 0) return missed(slug, "none filed with this place, people, framing and time");
  const template = d.template === undefined ? await promptText(path.join(process.cwd(), BANK_PROMPT_FILE)) : ok(d.template);
  if (!template.ok) return template;
  const candidates = ranked.map((r) => r.entry);
  const ids = candidates.map((c) => c.id);
  const reason = d.reason ?? routerReason;
  const ms = d.timeoutMs ?? BANK_TIMEOUT_MS;
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => {
      ctl.abort();
      resolve("late");
    }, ms);
  });
  const asked = reason({ turn: GAME_BANK_TURN, prompt: bankPrompt(template.value, shot, candidates), schema: BANK_SCHEMA, signal: ctl.signal }).then(
    (out) => ({ out }),
    (e: unknown) => ({ failed: e instanceof Error ? e.message : String(e) }),
  );
  try {
    const got = await Promise.race([asked, late]);
    if (got === "late") return missed(slug, `the seat was later than ${ms} ms`);
    if ("failed" in got) return missed(slug, got.failed.slice(0, 200));
    const id = matchOf(got.out.json, ids);
    return id === null ? missed(slug, "the seat named none of the candidates") : hit(slug, id);
  } finally {
    clearTimeout(timer);
  }
}

export const localBank: PictureBank = { read: readBank, lookup, file: fileEntry };

/* ── Shot cards from the written game ─────────────────────────────────────── */

const trimmed = (s: string): string => s.replace(/\s+/g, " ").trim().slice(0, BANK_MAX.action).trim();

/** A screen's shot card: its place, its roles (sorted), the first line's pose, the framing its role count gives, the
 *  weather it is staged in, its title and moment as the action. Through the shot door. */
export function shotOfScreen(g: Pick<Game, "roles" | "locations">, s: Screen): Result<ShotCard> {
  const roleIds = s.roleIds.filter((r) => r !== NARRATOR && g.roles.some((x) => x.id === r)).sort();
  const framing: Framing = roleIds.length >= 2 ? "two" : roleIds.length === 1 ? "close" : "wide";
  const weather = s.staging?.weather ?? g.locations.find((l) => l.id === s.locationId)?.weather;
  const pose = s.lines[0]?.pose;
  return parseShot({ locationId: s.locationId, roleIds, framing, action: trimmed(`${s.title}. ${s.happens}`), ...(pose === undefined ? {} : { pose }), ...(weather === undefined || weather === "none" ? {} : { weather }) });
}

/** A location plate's shot card: the empty place, wide. */
export function shotOfPlate(l: Location): Result<ShotCard> {
  return parseShot({ locationId: l.id, roleIds: [], framing: "wide", action: trimmed(`${l.name}. ${l.card}`), ...(l.weather === undefined || l.weather === "none" ? {} : { weather: l.weather }) });
}

export type PreparedFiled = { readonly filed: number; readonly held: number; readonly skipped: readonly string[] };

/** The game's picked screen pictures and its location plates, filed as `prepared`. A picture already filed (by blob) is
 *  held, so a second run files nothing. `game`: a test's; absent, game.json read now. */
export function filePrepared(slug: string, o: { readonly game?: Game; readonly bank?: PictureBank; readonly now?: () => Date } = {}): Result<PreparedFiled> {
  const g = o.game === undefined ? readGameNow(slug) : ok(o.game);
  if (!g.ok) return g;
  const bank = o.bank ?? localBank;
  const b = bank.read(slug);
  if (!b.ok) return b;
  const filedShas = new Set(b.value.entries.map((e) => e.blobSha));
  const at = (o.now ?? (() => new Date()))().toISOString();
  const look = drawLookOf(g.value)?.words;
  const want: { readonly sha: string; readonly shot: Result<ShotCard>; readonly prompt: string; readonly what: string }[] = [];
  for (const l of g.value.locations) if (l.plateSha !== undefined) want.push({ sha: l.plateSha, shot: shotOfPlate(l), prompt: look === undefined ? `${l.name}: ${l.card}` : platePrompt(l, look), what: `plate ${l.id}` });
  for (const s of g.value.screens) {
    const v = s.image?.variants.find((x) => x.id === s.image?.picked);
    if (v !== undefined) want.push({ sha: v.blobSha, shot: shotOfScreen(g.value, s), prompt: v.prompt, what: `screen ${s.id}` });
  }
  let filed = 0;
  let held = 0;
  const skipped: string[] = [];
  for (const w of want) {
    if (filedShas.has(w.sha)) {
      held += 1;
      continue;
    }
    if (!w.shot.ok) {
      skipped.push(`${w.what}: ${w.shot.error.message}`);
      continue;
    }
    const r = bank.file(slug, { blobSha: w.sha, shot: w.shot.value, prompt: w.prompt.slice(0, BANK_MAX.prompt), at, from: "prepared" });
    if (!r.ok) {
      skipped.push(`${w.what}: ${r.error.message}`);
      continue;
    }
    filedShas.add(w.sha);
    filed += 1;
  }
  return ok({ filed, held, skipped });
}
