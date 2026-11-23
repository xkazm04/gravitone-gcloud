// THE NEWEST BATCH (spark audio-compose-unify WP-F2): the overview's Batch card foot, read from what a batch leaves
// behind - there is no batch record of its own (./batch.ts):
//   music  N Suno drafts `sj-<batch>-<i>` in suno.json (./batch.ts draftIds), each with the fields it sends and the
//          instant it was queued; a confirm that did not launch takes its drafts back out (dropUnlaunched), so
//          the drafts held are the batch's launched ones;
//   sfx    the brief file `<sound store>/batches/sfx_<batch>_<n>.json` (./sfxJob.ts writeBrief), written once on the
//          confirm, right before its Run; the run id carries the clip count, the batch id the instant it was minted.
// The cheapest honest read: one suno.json read, or one directory listing plus ONE brief file. Anything that does not
// read throws - the overview holds each room's read on its own (app/(studio)/audio/_overview/read.ts `held`).
//
// Known gap: an sfx brief whose Run then failed to launch (a launch refused after the token matched) is still a file
// here, so it is counted as the newest batch. The kernel Run is not consulted, to keep this read off the store.
import { readdir } from "node:fs/promises";
import path from "node:path";

import type { BatchKind } from "@gt/ui/components/audio/batch.ts";

import { readBrief, sfxRunId } from "./sfxJob.ts";
import { storeRoot } from "./store.ts";
import { readSuno } from "./suno/store.ts";

/** A batch as the overview says it: its brief's first words, how many it asked for, and when (epoch ms; null unknown). */
export type NewestBatch = { readonly batch: string; readonly words: string; readonly units: number; readonly at: number | null };

/** The most words of a brief the card shows. */
export const BATCH_WORDS = 6;

/** The hex a minted batch id ends in (app/(studio)/audio/_insight/acts.ts: randomBytes(3)). */
const MINT_HEX = 6;

/** When a batch id was minted (./batch.ts mintBatchId: `b` + base-36 epoch ms + hex), or null when it does not say. */
export function batchMintedAt(batch: string): number | null {
  if (!/^b[a-z0-9]+$/.test(batch) || batch.length <= 1 + MINT_HEX) return null;
  const t = Number.parseInt(batch.slice(1, -MINT_HEX), 36);
  return Number.isSafeInteger(t) && t > 0 ? t : null;
}

/** The first few words of a brief, one space between. */
export const fewWords = (text: string, n = BATCH_WORDS): string => text.trim().split(/\s+/).filter((w) => w !== "").slice(0, n).join(" ");

const SUNO_BATCH = /^sj-(b[a-z0-9]{6,30})-[1-9][0-9]?$/;
const SFX_BATCH = /^sfx_(b[a-z0-9]{6,30})_([1-9])\.json$/;

async function newestMusic(): Promise<NewestBatch | null> {
  const by = new Map<string, { words: string; units: number; at: number }>();
  for (const j of (await readSuno()).jobs) {
    const m = SUNO_BATCH.exec(j.id);
    if (m === null) continue;
    const batch = m[1] ?? "";
    const held = by.get(batch);
    if (held === undefined) by.set(batch, { words: fewWords(j.fields.title || j.fields.style), units: 1, at: j.enqueuedAt });
    else by.set(batch, { ...held, units: held.units + 1, at: Math.max(held.at, j.enqueuedAt) });
  }
  let best: NewestBatch | null = null;
  for (const [batch, b] of by) {
    const at = b.at > 0 ? b.at : batchMintedAt(batch);
    if (best === null || (at ?? 0) > (best.at ?? 0)) best = { batch, words: b.words, units: b.units, at };
  }
  return best;
}

async function newestSfx(): Promise<NewestBatch | null> {
  let names: string[];
  try {
    names = await readdir(path.join(storeRoot(), "batches"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
  let top: { batch: string; units: number; at: number | null } | null = null;
  for (const name of names) {
    const m = SFX_BATCH.exec(name);
    if (m === null) continue;
    const batch = m[1] ?? "";
    const at = batchMintedAt(batch);
    if (top === null || (at ?? 0) > (top.at ?? 0)) top = { batch, units: Number(m[2]), at };
  }
  if (top === null) return null;
  const brief = await readBrief(sfxRunId(top.batch, top.units));
  return { ...top, words: fewWords(brief?.prompt || brief?.terms.sfxCategory || "") };
}

/** The newest batch of `kind` this server holds, or null when there is none. Throws when its store does not read. */
export function newestBatch(kind: BatchKind): Promise<NewestBatch | null> {
  return kind === "music" ? newestMusic() : newestSfx();
}
