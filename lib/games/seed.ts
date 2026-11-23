import { createHash, randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Game, ImageVariant, Screen } from "@gt/domain/game";
import { parseGame } from "@gt/domain/game.schema";
import { validateGame, type Finding } from "@gt/domain/gameValidate";
import { blobStore } from "@gt/kernel/blob";

import { lookOf, refsOf, screenPrompt } from "./draw.ts";

// A MATERIAL FOLDER INTO THE GAMES' STORE (spark games S2 WP4): the game an author agent wrote (game.json) and the
// pictures drawn for it on the Codex seat (img/: `screen-<id>`, `plate-<locationId>`, `sheet-<roleId>`), as the store
// holds them - every picture a kernel blob, each screen's picture its variant `v1` with the refs it was drawn against,
// each plate on its location (`plateSha`), each sheet on its role (`sheetSha`). $0: nothing is drawn, no vendor asked.
//
// IDEMPOTENT: a second run over the same folder writes nothing (blobs are content-addressed; game.json is written only
// when a fill-in changed it). Over a game already in the store it only FILLS what is absent - a plate, a sheet, a
// screen's v1 - and never replaces a picture, a pick, a take or an edit; a read-only game (another device's) is refused.
//
// Node-loadable with plain type stripping (`node --experimental-strip-types pipeline/games-seed.mts`), so it imports
// only the packages and ./draw.ts, never lib/games/store.ts: it writes game.json itself, tmp + rename, through the same
// door, and leaves the know-how export to `npm run know:export` (the store's save runs it; this path does not).
// The variant's prompt is the one the material's draw queue recorded for the picture (stills/queue*.json) when present,
// else the prompt game-art would write; a picture is PNG unless its file says otherwise.

const IMG_DIRS = ["stills/img", "data2/img", "data/img", "img"] as const;
const GAME_FILES = ["game.json", "data2/game.json", "data/game.json"] as const;
const EXT_MIME: Readonly<Record<string, string>> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

export type SeedOptions = {
  readonly material: string;
  /** The store's games root (GAMES_STORE_DIR, else <out>/games) and the kernel blob root beside the store file. */
  readonly gamesRoot: string;
  readonly blobRoot: string;
  readonly slug?: string;
  /** The pictures folder; absent, the first of IMG_DIRS under the material that holds a `screen-*` picture. */
  readonly img?: string;
};

export type SeedReport = {
  readonly slug: string;
  readonly created: boolean;
  readonly written: boolean;
  readonly screens: number;
  /** Screens holding at least one picture variant after the seed. */
  readonly pictured: number;
  readonly plates: number;
  readonly sheets: number;
  readonly blobs: { readonly added: number; readonly held: number };
  /** Screens, locations and roles the folder has no picture for. */
  readonly missing: readonly string[];
  readonly img: string;
  readonly findings: readonly Finding[];
};

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

function pictures(dir: string): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const name of readdirSync(dir)) {
    const ext = path.extname(name).toLowerCase();
    if (EXT_MIME[ext] === undefined || name.startsWith(".")) continue;
    const key = name.slice(0, -ext.length);
    // One picture per name; a png wins over a jpg of the same picture.
    if (!out.has(key) || ext === ".png") out.set(key, path.join(dir, name));
  }
  return out;
}

function imgDir(material: string, asked: string | undefined): Result<string> {
  if (asked !== undefined) return existsSync(asked) ? ok(path.resolve(asked)) : err("not-found", `${asked} does not exist`);
  for (const d of IMG_DIRS) {
    const at = path.join(material, d);
    if (existsSync(at) && readdirSync(at).some((n) => n.startsWith("screen-"))) return ok(at);
  }
  return err("not-found", `${material} has no pictures folder (${IMG_DIRS.join(", ")})`);
}

/** The prompts the material's draw queues recorded, by picture name, with the refs a queue named. */
function queued(material: string): ReadonlyMap<string, { readonly prompt: string; readonly refs?: readonly string[] }> {
  const out = new Map<string, { prompt: string; refs?: readonly string[] }>();
  const dir = path.join(material, "stills");
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir).filter((n) => /^queue\d*\.json$/.test(n)).sort()) {
    let rows: unknown;
    try {
      rows = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
    } catch {
      continue;
    }
    if (!Array.isArray(rows)) continue;
    for (const r of rows as unknown[]) {
      if (typeof r !== "object" || r === null) continue;
      const { name: n, prompt, refs } = r as { name?: unknown; prompt?: unknown; refs?: unknown };
      if (typeof n !== "string" || typeof prompt !== "string") continue;
      const named = Array.isArray(refs) ? refs.filter((x): x is string => typeof x === "string").map((x) => path.basename(x).replace(/\.[a-z]+$/i, "").replace(/^(plate|sheet)-/, "$1:")) : undefined;
      out.set(n, { prompt, ...(named === undefined ? {} : { refs: named }) });
    }
  }
  return out;
}

function readGameAt(file: string): Result<Game | undefined> {
  if (!existsSync(file)) return ok(undefined);
  try {
    return parseGame(JSON.parse(readFileSync(file, "utf8")));
  } catch (e) {
    return err("invalid", `${file} is not JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function writeAtomic(file: string, g: Game): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, `${JSON.stringify(g, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    await rename(tmp, file);
  } catch (e) {
    await rm(tmp, { force: true }).catch(() => undefined /* drop: the write's own error is the one thrown */);
    throw e;
  }
}

export async function seedGame(o: SeedOptions): Promise<Result<SeedReport>> {
  const gameFile = GAME_FILES.map((f) => path.join(o.material, f)).find((f) => existsSync(f));
  if (gameFile === undefined) return err("not-found", `${o.material} has no game.json`);
  const material = readGameAt(gameFile);
  if (!material.ok) return material;
  if (material.value === undefined) return err("not-found", `${gameFile} is gone`);
  const slug = o.slug ?? material.value.slug;
  if (!SLUG_RE.test(slug)) return err("invalid", `\`${slug}\` is not a game slug`);
  const dir = imgDir(o.material, o.img);
  if (!dir.ok) return dir;
  const pics = pictures(dir.value);
  const prompts = queued(o.material);

  const file = path.join(o.gamesRoot, slug, "game.json");
  const held = readGameAt(file);
  if (!held.ok) return held;
  if (held.value?.readOnly !== undefined) return err("refused", `${slug} is read-only here: the device ${held.value.readOnly.ownerName ?? held.value.readOnly.owner} owns it`);
  const base: Game = held.value ?? { ...material.value, slug };

  const blobs = blobStore(o.blobRoot);
  let added = 0;
  let kept = 0;
  /** The picture as a blob: one already held is counted as held, never written again. */
  const counted = async (picFile: string): Promise<Result<string>> => {
    const bytes = new Uint8Array(await readFile(picFile));
    const mime = EXT_MIME[path.extname(picFile).toLowerCase()] ?? "image/png";
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (await blobs.has({ sha256: sha, bytes: bytes.byteLength, mime })) {
      kept += 1;
      return ok(sha);
    }
    const r = await blobs.put(bytes, mime);
    if (!r.ok) return r;
    added += 1;
    return ok(r.value.sha256);
  };

  const missing: string[] = [];
  const locations = [];
  for (const l of base.locations) {
    const pic = pics.get(`plate-${l.id}`);
    if (l.plateSha !== undefined || pic === undefined) {
      if (l.plateSha === undefined) missing.push(`plate:${l.id}`);
      locations.push(l);
      continue;
    }
    const sha = await counted(pic);
    if (!sha.ok) return sha;
    locations.push({ ...l, plateSha: sha.value });
  }
  const roles = [];
  for (const r of base.roles) {
    const pic = pics.get(`sheet-${r.id}`);
    if (r.sheetSha !== undefined || pic === undefined) {
      if (r.sheetSha === undefined) missing.push(`sheet:${r.id}`);
      roles.push(r);
      continue;
    }
    const sha = await counted(pic);
    if (!sha.ok) return sha;
    roles.push({ ...r, sheetSha: sha.value });
  }
  const withRefs: Game = { ...base, locations, roles };
  const look = lookOf(withRefs) ?? "";
  const screens: Screen[] = [];
  for (const s of base.screens) {
    const name = `screen-${s.id}`;
    const pic = pics.get(name);
    if (pic === undefined || (s.image?.variants.length ?? 0) > 0) {
      if (pic === undefined && (s.image?.variants.length ?? 0) === 0) missing.push(s.id);
      screens.push(s);
      continue;
    }
    const sha = await counted(pic);
    if (!sha.ok) return sha;
    const q = prompts.get(name);
    const drawn = screenPrompt(withRefs, s, "v1", look);
    const prompt = (q?.prompt ?? (drawn.ok ? drawn.value : s.happens)).slice(0, 4000);
    const at = statSync(pic).mtime.toISOString();
    const v: ImageVariant = { id: "v1", blobSha: sha.value, prompt: prompt.trim() === "" ? s.title : prompt, refs: q?.refs ?? refsOf(withRefs, s), at };
    // The material's one picture per screen is the one the owner kept: picked, so the stage reads past `art`.
    screens.push({ ...s, image: { ...s.image, variants: [v], picked: v.id } });
  }
  const next = parseGame({ ...withRefs, screens });
  if (!next.ok) return next;
  const changed = held.value === undefined || JSON.stringify(next.value) !== JSON.stringify(held.value);
  const now = new Date().toISOString();
  const out: Game = changed ? { ...next.value, updatedAt: held.value !== undefined && Date.parse(held.value.updatedAt) >= Date.parse(now) ? new Date(Date.parse(held.value.updatedAt) + 1).toISOString() : now } : next.value;
  if (changed) await writeAtomic(file, out);
  return ok({
    slug,
    created: held.value === undefined,
    written: changed,
    screens: out.screens.length,
    pictured: out.screens.filter((s) => (s.image?.variants.length ?? 0) > 0).length,
    plates: out.locations.filter((l) => l.plateSha !== undefined).length,
    sheets: out.roles.filter((r) => r.sheetSha !== undefined).length,
    blobs: { added, held: kept },
    missing,
    img: dir.value,
    findings: validateGame(out),
  });
}
