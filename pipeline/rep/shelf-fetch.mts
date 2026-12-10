// THE SHELF, FETCHED - recorded sounds downloaded from pages that state their licence, onto the shelf
// (spark robot-repertory WP2).
//
//   npx tsx pipeline/rep/shelf-fetch.mts <list.json> [--cache <dir>] [--json]
//
// The list is `[{ id, url, page, licence, kind?, from?, to?, long? }]`:
//   url      the audio file itself, fetchable with no login
//   page     the page a person can open that states the licence; it becomes the shelf record's `source`
//   licence  the licence line AS THAT PAGE STATES IT, with the author; it becomes the record's `licence`
//   kind     `hit` (default) or `bed`
//   from,to  seconds of the recording to keep, when the wanted sound is one event of a longer take
//   long     true for the one hit allowed past MAX_HIT_S (the long servo)
//
// WHO READS THE LICENCE: a person or a session, on the page, BEFORE the line goes in the list. This script
// does not parse pages and cannot vouch for one; it carries the line it was given onto the record. A sound whose
// page does not state a licence stays out of the list.
//
// LISTENING BY MEASUREMENT: after a hit is shelved it is read back and taken off again, reported as dropped
// with the number that dropped it, when it is
//   - longer than MAX_HIT_S (unless `long`);
//   - mostly the recording's noise floor: more than half of its 20 ms windows sit over FLOOR_DB under its
//     loudest one (a small event in a long hiss that was too loud to trim);
//   - recorded too quietly to lift: its true peak is under QUIET_PEAK_DB. A hit is placed by its peak, so such
//     a take is raised 25 dB or more and what arrives is the recorder's own floor. Measured on a roof-window
//     motor that peaks at -36.5 dBFS and sits 9 dB over its room tone: the window test cannot see it, because
//     a steady sound has no quiet windows.
//
// SPEND: none. The only network is the GET of each `url`, with a generic client name and nothing else.
// An id already on the shelf is skipped, so a list can be run again after a line is added.
//
// THE HOST IS SOMEONE ELSE'S. Measured 2026-12-06 against upload.wikimedia.org with a generic client name: a
// GET every 1.2 s was answered 429 from the fifth file on, one every 40 s from the eleventh, each time with
// `Retry-After: 600`. So GETs are GAP_MS apart, a 429 is waited out once when the host asks for two minutes
// or less, and otherwise the item is reported as failed with the wait the host named - never hammered. `--cache <dir>` keeps each
// download under its URL's file name and reads it from there the next time: a list that is run twice (once
// to find the event inside a long take, once to shelve it) asks the host once.

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { ffmpeg } from "../../lib/rep/mix.ts";
import { addSound, readShelf, removeSound, shelfSoundFile } from "../../lib/rep/shelf.ts";
import { RepError, SHELF_KINDS, type ShelfEntry, type ShelfKind } from "../../lib/rep/types.ts";

export const MAX_HIT_S = 3;
export const FLOOR_DB = 35;
export const QUIET_PEAK_DB = -30;
const CLIENT = "shelf-fetch/1.0";
const GAP_MS = 40_000;

export interface FetchItem {
  readonly id: string;
  readonly url: string;
  readonly page: string;
  readonly licence: string;
  readonly kind?: ShelfKind;
  readonly from?: number;
  readonly to?: number;
  readonly long?: true;
}
export type FetchOutcome =
  | { readonly id: string; readonly outcome: "added"; readonly entry: ShelfEntry; readonly floorShare: number }
  | { readonly id: string; readonly outcome: "skipped" | "dropped" | "failed"; readonly why: string };

export function parseList(x: unknown): readonly FetchItem[] {
  if (!Array.isArray(x)) throw new RepError("the list is not a JSON array.");
  return x.map((raw, k) => {
    const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
    const str = (key: string): string => {
      const v = o[key];
      if (typeof v !== "string" || v.trim() === "") throw new RepError(`item ${String(k)}: "${key}" is missing.`);
      return v.trim();
    };
    const num = (key: string): number | undefined => {
      const v = o[key];
      if (v === undefined) return undefined;
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new RepError(`item ${String(k)}: "${key}" is not a time in seconds.`);
      return v;
    };
    const kind = o["kind"] === undefined ? "hit" : o["kind"];
    if (!(SHELF_KINDS as readonly unknown[]).includes(kind)) throw new RepError(`item ${String(k)}: "kind" is one of ${SHELF_KINDS.join(", ")}.`);
    const from = num("from");
    const to = num("to");
    if (from !== undefined && to !== undefined && to <= from) throw new RepError(`item ${String(k)}: "to" is not after "from".`);
    return { id: str("id"), url: str("url"), page: str("page"), licence: str("licence"), kind: kind as ShelfKind, ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}), ...(o["long"] === true ? { long: true as const } : {}) };
  });
}

/** The share of a stored WAV's 20 ms windows that sit more than FLOOR_DB under its loudest window. */
export async function floorShare(wavFile: string): Promise<number> {
  const wav = await readFile(wavFile);
  const data = wav.indexOf("data", 12, "ascii");
  if (data === -1) throw new RepError(`${wavFile} has no data chunk.`);
  const channels = wav.readUInt16LE(22);
  const rate = wav.readUInt32LE(24);
  const frames = Math.floor(Math.min(wav.readUInt32LE(data + 4), wav.length - data - 8) / (2 * channels));
  const win = Math.round(rate * 0.02);
  const levels: number[] = [];
  for (let at = 0; at + win <= frames; at += win) {
    let sum = 0;
    for (let i = 0; i < win * channels; i++) {
      const v = wav.readInt16LE(data + 8 + (at * channels + i) * 2) / 32768;
      sum += v * v;
    }
    levels.push(10 * Math.log10(sum / (win * channels) + 1e-12));
  }
  if (levels.length === 0) return 0;
  const top = Math.max(...levels);
  return levels.filter((l) => l < top - FLOOR_DB).length / levels.length;
}

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The bytes of `url`, from the cache when it holds them. `fetched` says the host was asked. */
async function download(url: URL, cache: string | undefined): Promise<{ readonly bytes: Buffer; readonly fetched: boolean } | { readonly why: string }> {
  const kept = cache === undefined ? undefined : path.join(cache, decodeURIComponent(path.basename(url.pathname)));
  if (kept !== undefined) {
    const bytes = await readFile(kept).catch(() => {
      // drop: not in the cache yet is the ordinary case, and the host is asked below
      return undefined;
    });
    if (bytes !== undefined) return { bytes, fetched: false };
  }
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": CLIENT }, signal: AbortSignal.timeout(90_000) });
    if (res.status === 429) {
      const after = Number(res.headers.get("retry-after"));
      const waitS = Number.isFinite(after) && after > 0 ? after : 60;
      if (attempt > 0 || waitS > 120) return { why: `${url.href} answered 429; the host asks for ${String(waitS)} s before the next request.` };
      await pause(waitS * 1000);
      continue;
    }
    if (!res.ok) return { why: `${url.href} answered ${String(res.status)}.` };
    const bytes = Buffer.from(await res.arrayBuffer());
    if (kept !== undefined) {
      await mkdir(path.dirname(kept), { recursive: true });
      await writeFile(kept, bytes);
    }
    return { bytes, fetched: true };
  }
}

async function fetchOne(item: FetchItem, tmp: string, cache: string | undefined): Promise<FetchOutcome & { readonly fetched?: boolean }> {
  const kind = item.kind ?? "hit";
  if (!URL.canParse(item.url)) return { id: item.id, outcome: "failed", why: `"${item.url}" is not a URL.` };
  const url = new URL(item.url);
  const raw = path.join(tmp, `${item.id}${path.extname(url.pathname).slice(0, 8)}`);
  let fetched = false;
  try {
    const got = await download(url, cache);
    if ("why" in got) return { id: item.id, outcome: "failed", why: got.why, fetched: true };
    fetched = got.fetched;
    await writeFile(raw, got.bytes);
    let from = raw;
    if (item.from !== undefined || item.to !== undefined) {
      // One event out of a longer take. The cut edges get 5 ms and 20 ms fades: a cut inside a recording's
      // room tone is a step, and a step clicks.
      from = path.join(tmp, `${item.id}.cut.wav`);
      const start = item.from ?? 0;
      const trim = `atrim=start=${String(start)}${item.to !== undefined ? `:end=${String(item.to)}` : ""},asetpts=PTS-STARTPTS`;
      const fade = item.to !== undefined ? `,afade=t=in:d=0.005,afade=t=out:st=${String(Math.max(0, item.to - start - 0.02))}:d=0.02` : ",afade=t=in:d=0.005";
      await ffmpeg(["-i", raw, "-vn", "-af", `${trim}${fade}`, "-c:a", "pcm_s16le", from]);
    }
    const entry = await addSound({ id: item.id, from, kind, source: item.page, licence: item.licence });
    if (kind !== "hit") return { id: item.id, outcome: "added", entry, floorShare: 0, fetched };
    const share = await floorShare(shelfSoundFile(entry));
    const why =
      entry.seconds > MAX_HIT_S && item.long !== true
        ? `${entry.seconds.toFixed(2)} s is past the ${String(MAX_HIT_S)} s a hit may run`
        : share > 0.5
          ? `${(share * 100).toFixed(0)}% of it sits over ${String(FLOOR_DB)} dB under its loudest 20 ms`
          : entry.peakDb < QUIET_PEAK_DB
            ? `it peaks at ${entry.peakDb.toFixed(1)} dBFS, under the ${String(QUIET_PEAK_DB)} dBFS a recording can be lifted from`
            : undefined;
    if (why !== undefined) {
      await removeSound(item.id);
      return { id: item.id, outcome: "dropped", why, fetched };
    }
    return { id: item.id, outcome: "added", entry, floorShare: Math.round(share * 100) / 100, fetched };
  } catch (e) {
    return { id: item.id, outcome: "failed", why: e instanceof Error ? e.message : String(e), fetched };
  }
}

/** Every item of the list fetched and shelved in order, one at a time (the host is someone else's). */
export async function fetchShelf(items: readonly FetchItem[], cache?: string): Promise<readonly FetchOutcome[]> {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "rep-fetch-"));
  const out: FetchOutcome[] = [];
  try {
    for (const item of items) {
      if ((await readShelf()).some((e) => e.id === item.id)) {
        out.push({ id: item.id, outcome: "skipped", why: "already on the shelf" });
        continue;
      }
      const { fetched, ...outcome } = await fetchOne(item, tmp, cache);
      out.push(outcome);
      if (fetched === true && item !== items.at(-1)) await pause(GAP_MS);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  return out;
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--cache");
  const cache = at === -1 ? undefined : argv[at + 1];
  const list = argv.find((a, i) => !a.startsWith("--") && (at === -1 || i !== at + 1));
  if (list === undefined || (at !== -1 && (cache === undefined || cache.startsWith("--")))) {
    process.stderr.write("usage: shelf-fetch.mts <list.json> [--cache <dir>] [--json]\n");
    return 2;
  }
  let doc: unknown;
  try {
    doc = JSON.parse(await readFile(list, "utf8"));
  } catch (e) {
    throw new RepError(`${list} cannot be read as JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const results = await fetchShelf(parseList(doc), cache === undefined ? undefined : path.resolve(cache));
  if (argv.includes("--json")) process.stdout.write(`${JSON.stringify(results)}\n`);
  else for (const r of results) process.stdout.write(r.outcome === "added" ? `added    ${r.id.padEnd(22)} ${r.entry.seconds.toFixed(2)} s  ${r.entry.lufs.toFixed(1)} LUFS  ${r.entry.peakDb.toFixed(1)} dBTP  floor ${(r.floorShare * 100).toFixed(0)}%\n` : `${r.outcome.padEnd(8)} ${r.id.padEnd(22)} ${r.why}\n`);
  return results.some((r) => r.outcome === "failed") ? 1 : 0;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().then(
    (code) => process.exit(code),
    (e: unknown) => {
      process.stderr.write(`${e instanceof RepError ? e.message : e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
      process.exit(1);
    },
  );
}
