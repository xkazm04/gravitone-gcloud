// GAMES INTO THE PROJECTION (spark games WP4b; owner, 2026-11-22: "Lets not commit pictures. Similarly to videos should
// not commit their outputs. Other machines may see which projects are made elsewhere and gain from their practices.
// Parallel work on game though is not in scope for now.") - `knowhow/games/<slug>.json` is the game graph as its owning
// device holds it, every picture (screen variants, sheets, portraits, plates, a look's ornaments and samples), take and
// track a MediaRef to the blob store, no bytes.
//
//   export  only a game owned here (its game.json carries no `readOnly`); a know-how file another device owns is never
//           overwritten. The record's `at` is the game's `updatedAt`, so an export that changes nothing writes nothing.
//   import  a foreign game becomes a store folder (lib/games/store.ts gamesRoot) whose game.json carries
//           `readOnly: { owner, at }`; a local game with no `readOnly` (owned here, or ownerless) is never overwritten,
//           and a second run over the same folder changes nothing. The import writes the game's shas back from the
//           MediaRefs: whether the bytes are on this device is a question the room asks when it draws a screen.
//
// The import writes outside the store's lock: a read-only game takes no owner act, so the import is its only writer.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { Game, Role, Screen } from "@gt/domain/game";
import type { GameLook, HudOrnament, HudStyle } from "@gt/domain/gameLook";
import { parseGame } from "@gt/domain/game.schema";
import { isForeign, knowhowPaths, type Device, type KnowhowGame, type KnowhowGameRole, type KnowhowHud, type KnowhowLook, type KnowhowOrnament, type KnowhowScreen } from "@gt/domain/knowhow";
import { parseKnowhowGame } from "@gt/domain/knowhow.game.schema";

import { gamesRoot, isGameSlug } from "../games/store.ts";
import { blobMediaRef } from "./media.ts";
import { writeJsonFile } from "./mirror.ts";
import { fileOf, knowhowRoot, put, readRecord, serialize, type ExportSummary } from "./write.ts";

const GAME_FILE = "game.json";
const gameFileOf = (slug: string): string => path.join(gamesRoot(), slug, GAME_FILE);
const isRec = (x: unknown): x is Readonly<Record<string, unknown>> => typeof x === "object" && x !== null && !Array.isArray(x);

function readRaw(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as unknown;
  } catch {
    return undefined;
  }
}

/* ── the graph without bytes, and back ─────────────────────────────────── */

function screenOut(s: Screen): KnowhowScreen {
  const { lines, image, ...rest } = s;
  return {
    ...rest,
    lines: lines.map((l) => ({ ...l, takes: l.takes.map(({ blobSha, ...t }) => ({ ...t, media: blobMediaRef(blobSha, "audio") })) })),
    ...(image === undefined ? {} : { image: { ...image, variants: image.variants.map(({ blobSha, ...v }) => ({ ...v, media: blobMediaRef(blobSha, "image") })) } }),
  };
}

function screenIn(s: KnowhowScreen): Screen {
  const { lines, image, ...rest } = s;
  return {
    ...rest,
    lines: lines.map((l) => ({ ...l, takes: l.takes.map(({ media, ...t }) => ({ ...t, blobSha: media.hash })) })),
    ...(image === undefined ? {} : { image: { ...image, variants: image.variants.map(({ media, ...v }) => ({ ...v, blobSha: media.hash })) } }),
  };
}

function roleOut({ sheetSha, portraits, ...r }: Role): KnowhowGameRole {
  return {
    ...r,
    ...(sheetSha === undefined ? {} : { sheet: blobMediaRef(sheetSha, "image") }),
    ...(portraits === undefined ? {} : { portraits: portraits.map(({ blobSha, ...p }) => ({ ...p, media: blobMediaRef(blobSha, "image") })) }),
  };
}

function roleIn({ sheet, portraits, ...r }: KnowhowGameRole): Role {
  return {
    ...r,
    ...(sheet === undefined ? {} : { sheetSha: sheet.hash }),
    ...(portraits === undefined ? {} : { portraits: portraits.map(({ media, ...p }) => ({ ...p, blobSha: media.hash })) }),
  };
}

type Slots<T> = { readonly corner?: T; readonly frame?: T; readonly buttonPlate?: T };
const SLOTS = ["corner", "frame", "buttonPlate"] as const;
function eachSlot<A, B>(o: Slots<A>, f: (a: A) => B): Slots<B> {
  const out: { corner?: B; frame?: B; buttonPlate?: B } = {};
  for (const k of SLOTS) {
    const a = o[k];
    if (a !== undefined) out[k] = f(a);
  }
  return out;
}

/** A look's drawn parts as MediaRefs (a HUD's ornaments, an art style's sample), the rest as held. */
function lookOut(l: GameLook): KnowhowLook {
  const { hud, art, ...picks } = l;
  return {
    ...picks,
    ...(hud === undefined ? {} : { hud: hud.map(({ ornaments, ...h }): KnowhowHud => ({ ...h, ...(ornaments === undefined ? {} : { ornaments: eachSlot(ornaments, ({ blobSha, ...o }): KnowhowOrnament => ({ ...o, media: blobMediaRef(blobSha, "image") })) }) })) }),
    ...(art === undefined ? {} : { art: art.map(({ sampleSha, ...a }) => ({ ...a, ...(sampleSha === undefined ? {} : { sample: blobMediaRef(sampleSha, "image") }) })) }),
  };
}

function lookIn(l: KnowhowLook): GameLook {
  const { hud, art, ...picks } = l;
  return {
    ...picks,
    ...(hud === undefined ? {} : { hud: hud.map(({ ornaments, ...h }): HudStyle => ({ ...h, ...(ornaments === undefined ? {} : { ornaments: eachSlot(ornaments, ({ media, ...o }): HudOrnament => ({ ...o, blobSha: media.hash })) }) })) }),
    ...(art === undefined ? {} : { art: art.map(({ sample, ...a }) => ({ ...a, ...(sample === undefined ? {} : { sampleSha: sample.hash }) })) }),
  };
}

/** The owned game as its know-how record. */
export function knowhowGameOf(g: Game, owner: string, ownerName: string): KnowhowGame {
  const { roles, locations, screens, proposals, look, tracks, readOnly: _held, ...rest } = g;
  return {
    v: 1,
    owner,
    ownerName,
    at: g.updatedAt,
    ...rest,
    roles: roles.map(roleOut),
    locations: locations.map(({ plateSha, ...l }) => ({ ...l, ...(plateSha === undefined ? {} : { plate: blobMediaRef(plateSha, "image") }) })),
    screens: screens.map(screenOut),
    ...(proposals === undefined ? {} : { proposals: proposals.map((p) => ({ ...p, options: p.options.map((o) => o.map(screenOut)) })) }),
    ...(look === undefined ? {} : { look: lookOut(look) }),
    ...(tracks === undefined ? {} : { tracks: tracks.map(({ blobSha, ...t }) => ({ ...t, media: blobMediaRef(blobSha, "audio") })) }),
  };
}

/** A foreign record as the read-only game this device holds (not yet through the game door). */
export function readOnlyGameOf(k: KnowhowGame): Game {
  const { v: _v, owner, ownerName, at, roles, locations, screens, proposals, look, tracks, ...rest } = k;
  return {
    ...rest,
    roles: roles.map(roleIn),
    locations: locations.map(({ plate, ...l }) => ({ ...l, ...(plate === undefined ? {} : { plateSha: plate.hash }) })),
    screens: screens.map(screenIn),
    ...(proposals === undefined ? {} : { proposals: proposals.map((p) => ({ ...p, options: p.options.map((o) => o.map(screenIn)) })) }),
    ...(look === undefined ? {} : { look: lookIn(look) }),
    ...(tracks === undefined ? {} : { tracks: tracks.map(({ media, ...t }) => ({ ...t, blobSha: media.hash })) }),
    readOnly: { owner, ...(ownerName === undefined ? {} : { ownerName }), at },
  };
}

/* ── export ────────────────────────────────────────────────────────────── */

/** Every game folder on this device holding a game.json, by slug. */
export function gameSlugs(): readonly string[] {
  try {
    return readdirSync(gamesRoot())
      .filter((n) => isGameSlug(n) && existsSync(gameFileOf(n)))
      .sort();
  } catch {
    return [];
  }
}

/** One game's folder into its know-how file. */
export function exportGame(s: ExportSummary, self: Device, slug: string, dry: boolean): void {
  if (!isGameSlug(slug) || !existsSync(gameFileOf(slug))) {
    s.refused.push({ id: slug, reason: `no game ${slug} on this device` });
    return;
  }
  const g = parseGame(readRaw(gameFileOf(slug)));
  if (!g.ok) {
    s.refused.push({ id: slug, reason: g.error.message });
    return;
  }
  // Another device's game, mirrored here by the import: its owner exports it, never this device.
  if (g.value.readOnly !== undefined) return;
  const contract = knowhowPaths.game(slug);
  const held = readRecord(fileOf(contract));
  const owner = typeof held?.["owner"] === "string" ? held["owner"] : self.id;
  if (isForeign(owner, self.id)) {
    s.refused.push({ id: slug, reason: `${g.value.title} belongs to another device (${owner}); its know-how is read-only here` });
    return;
  }
  put(s, slug, contract, knowhowGameOf(g.value, owner, self.name), { dry });
}

/** Every game owned here. */
export function exportGames(s: ExportSummary, self: Device, dry: boolean): void {
  for (const slug of gameSlugs()) exportGame(s, self, slug, dry);
}

/* ── import ────────────────────────────────────────────────────────────── */

export type GameTally = { created: number; updated: number; skipped: number; readonly problems: string[] };

/** Every foreign game in `knowhow/games/` into a read-only store folder. Never throws for a bad record. */
export function importGames(self: Device, dry: boolean, t: GameTally): void {
  const dir = path.join(knowhowRoot(), "games");
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
  } catch {
    // drop: no knowhow/games folder is no foreign game to import
    return;
  }
  for (const name of names) {
    const k = parseKnowhowGame(readRaw(path.join(dir, name)));
    if (!k.ok) {
      t.problems.push(`${name} is not a know-how game: ${k.error.message}`);
      t.skipped++;
      continue;
    }
    if (k.value.owner === self.id) {
      t.skipped++; // this device's own: it is the mirror's source, never its target
      continue;
    }
    if (path.posix.basename(knowhowPaths.game(k.value.slug)) !== name) {
      t.problems.push(`${name} names the game ${k.value.slug}: not imported`);
      t.skipped++;
      continue;
    }
    const g = parseGame(readOnlyGameOf(k.value));
    if (!g.ok) {
      t.problems.push(`${k.value.title}: ${g.error.message}`);
      t.skipped++;
      continue;
    }
    const target = gameFileOf(k.value.slug);
    const before = existsSync(target) ? readRaw(target) : null;
    if (before !== null && (!isRec(before) || !isRec(before["readOnly"]))) {
      t.problems.push(`${k.value.title} is held here as this device's own: not overwritten by ${k.value.owner}'s copy`);
      t.skipped++;
      continue;
    }
    if (before !== null && serialize(before) === serialize(g.value)) {
      t.skipped++;
      continue;
    }
    if (!dry) {
      try {
        writeJsonFile(target, g.value);
      } catch (e) {
        t.problems.push(`${k.value.title} could not be written: ${e instanceof Error ? e.message : String(e)}`);
        t.skipped++;
        continue;
      }
    }
    if (before === null) t.created++;
    else t.updated++;
  }
}
