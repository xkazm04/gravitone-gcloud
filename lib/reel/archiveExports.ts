// THE EXPORTS ROOT'S REEL COPIES THAT NO REEL'S RULES TOOK (the owner's cap of 2026-11-22): a `reel-*.mp4` and its
// `.json` sidecar in lib/publish/exports.ts exportsRoot(), landed by a release keep (lib/producers/reelActs.ts
// landExport, `reel-<slug>-<face>[-r<n>]`) or a YouTube draft (lib/publish/draft.ts, `reel-<slug>-<face>-<sha8>`),
// whose slots are gone, missed or cancelled - nobody will publish that copy - or published long enough ago.
// lib/reel/retention.ts `exportFate` decides; this file lists, deletes and records. Run after every reel's own
// sweep, so a copy a reel's rule already took is simply not there any more.
//
// The record goes in the item, as everywhere in the archive: a copy whose name resolves to a reel with a film gets an
// `archived` row in that reel's reel.json. One whose reel folder is gone is said in the sweep's output only.

import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

import { slotItemId } from "@gt/domain/slot";
import { listSlotsIn, publicationOfIn } from "@gt/kernel/slots/read";
import type { Store } from "@gt/kernel/store";

import { exportsRoot } from "../publish/exports.ts";
import { mutateState } from "../producers/reel/folder.ts";
import { exportFate, type ExportSlot } from "./retention.ts";
import { listReelSlugs, reelDir } from "./store.ts";
import type { ArchivedFile, ReelState } from "./types.ts";

/** A deleted exports-root reel copy, and the reel it was recorded in (undefined: no reel folder holds it). */
export type OrphanExport = { readonly slug?: string; readonly file: ArchivedFile };

/** The slots that name an export, as the Calendar holds them; undefined when the Calendar cannot be read. */
export type ExportSlots = (exportId: string) => readonly ExportSlot[] | undefined;

/** The kernel's slots of `video:export:<id>`, each published one with its publication's instant. */
export function kernelExportSlots(store: Store): ExportSlots {
  return (exportId) => {
    const r = store.read((x) =>
      listSlotsIn(x, { item: slotItemId.export(exportId) }).map((row): ExportSlot => {
        const pub = row.slot.state === "published" ? publicationOfIn(x, row.slot.id) : undefined;
        return { state: row.slot.state, dry: row.dry === true, ...(pub === undefined ? {} : { publishedAt: pub.publishedAt }) };
      }),
    );
    return r.ok ? r.value : undefined;
  };
}

const REEL_EXPORT = /^(reel-[A-Za-z0-9_-]+)\.(mp4|json)$/;

/** The reel an export id belongs to: the longest slug whose `reel-<slug>-<face>` prefixes it. */
export function slugOfExport(exportId: string, slugs: readonly string[]): string | undefined {
  const hits = slugs.filter((s) => exportId === `reel-${s}-desktop` || exportId === `reel-${s}-phone` || exportId.startsWith(`reel-${s}-desktop-`) || exportId.startsWith(`reel-${s}-phone-`));
  return hits.sort((a, b) => b.length - a.length)[0];
}

const mtimeOf = (abs: string): Promise<{ size: number; at: string } | undefined> =>
  stat(abs).then((s) => (s.isFile() ? { size: s.size, at: s.mtime.toISOString() } : undefined), () => undefined);

/** Sweep the exports root's reel copies. `slots` undefined: the Calendar is not readable, and nothing is touched. */
/** `taken`: `exports:<name>` rows the reels' own rules took (or, dry, would take) this sweep - not counted twice. */
export async function sweepOrphanExports(o: { readonly now: Date; readonly dry?: boolean; readonly slots: ExportSlots; readonly taken?: ReadonlySet<string> }): Promise<{ readonly deleted: readonly OrphanExport[]; readonly error?: string; readonly unrecorded?: readonly string[] }> {
  const root = exportsRoot();
  const names = await readdir(root).catch((e: NodeJS.ErrnoException) => (e.code === "ENOENT" ? [] : Promise.reject(e)));
  const ids = new Set<string>();
  for (const n of names) {
    const m = REEL_EXPORT.exec(n);
    // `.partial.mp4` fails the pattern: a landing in progress is never an orphan.
    if (m?.[1] !== undefined) ids.add(m[1]);
  }
  const slugs = ids.size === 0 ? [] : await listReelSlugs();
  const at = o.now.toISOString();
  const deleted: OrphanExport[] = [];
  const unrecorded: string[] = [];
  for (const id of [...ids].sort()) {
    const slots = o.slots(id);
    if (slots === undefined) return { deleted, error: `the Calendar could not be read for ${id}: the exports root was left as it is` };
    const mp4 = await mtimeOf(path.join(root, `${id}.mp4`));
    const side = await mtimeOf(path.join(root, `${id}.json`));
    const landedAt = mp4?.at ?? side?.at;
    if (landedAt === undefined) continue;
    const rule = exportFate(slots, landedAt, o.now);
    if (rule === undefined) continue;
    const slug = slugOfExport(id, slugs);
    const rows: ArchivedFile[] = [];
    for (const [ext, f] of [["mp4", mp4], ["json", side]] as const) {
      if (f === undefined || o.taken?.has(`exports:${id}.${ext}`) === true) continue;
      if (o.dry !== true) await rm(path.join(root, `${id}.${ext}`), { force: true });
      rows.push({ file: `exports:${id}.${ext}`, bytes: f.size, rule, at });
    }
    if (rows.length === 0) continue;
    for (const file of rows) deleted.push({ ...(slug === undefined ? {} : { slug }), file });
    const miss = o.dry !== true && slug !== undefined ? await recordIn(slug, rows, at) : undefined;
    if (miss !== undefined) unrecorded.push(miss);
  }
  return { deleted, ...(unrecorded.length === 0 ? {} : { unrecorded }) };
}

/** Append rows to a reel's `film.archived`, skipping any already there (two sweeps that raced record once).
 *  Resolves to the sentence why the record could not be written, or undefined. */
async function recordIn(slug: string, rows: readonly ArchivedFile[], at: string): Promise<string | undefined> {
  try {
    await mutateState(reelDir(slug), (s: ReelState) => {
      if (s.film === undefined) return s;
      const have = s.film.archived ?? [];
      const fresh = rows.filter((r) => !have.some((a) => a.file === r.file && a.at === r.at));
      return fresh.length === 0 ? s : { ...s, film: { ...s.film, archived: [...have, ...fresh] }, updatedAt: at };
    });
    return undefined;
  } catch (e) {
    return `${slug}: deleted ${rows.map((r) => r.file).join(", ")} but could not record it: ${e instanceof Error ? e.message : String(e)}`;
  }
}
