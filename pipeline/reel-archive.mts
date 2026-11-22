// THE REEL RETENTION SWEEP, BY HAND OR WEEKLY (spark reel-studio). The weekly Windows scheduled task
// (pipeline/reel-archive-task.ps1) runs this; the worker's `reel-archive` timer runs the same sweep while a worker
// is up. One deleting sweep at a time: a second one prints `busy` and leaves.
//
//   npx tsx pipeline/reel-archive.mts [--dry] [--slug <slug>] [--now <ISO>] [--json]
//
// --dry writes nothing (no recipe, no deletion) and prints what is due. Without --dry it writes each reel's
// recipe.json + RECIPE.md, deletes what lib/reel/retention.ts says is due, records it in reel.json, then sweeps the
// exports root's reel copies whose slots are gone, missed or cancelled. A refusal (a bed with no recorded prompt)
// is printed and keeps that one file; everything else still goes.

import path from "node:path";
import { parseArgs } from "node:util";

import { loadEnvFiles } from "../lib/envFile.ts";

// The env files first, as the worker does: started by Task Scheduler this process inherits no shell's exports.
loadEnvFiles(path.resolve(import.meta.dirname, ".."));
const { sweepReels } = await import("../lib/reel/archive.ts");

const { values } = parseArgs({ options: { dry: { type: "boolean" }, slug: { type: "string" }, now: { type: "string" }, json: { type: "boolean" } } });
const now = values.now === undefined ? new Date() : new Date(values.now);
if (Number.isNaN(now.getTime())) {
  process.stderr.write(`--now ${values.now ?? ""} is not a date\n`);
  process.exit(2);
}
const r = await sweepReels({ now, ...(values.dry === true ? { dry: true } : {}), ...(values.slug === undefined ? {} : { slug: values.slug }) });
if (values.json === true) process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
else {
  const mb = (n: number): string => `${(n / 1e6).toFixed(1)} MB`;
  const out = (s: string): boolean => process.stdout.write(`${s}\n`);
  out(`${now.toISOString()} ${r.dry ? "dry" : "sweep"}`);
  if (r.busy !== undefined) out(`busy: ${r.busy}`);
  for (const s of r.swept) {
    if (s.error !== undefined) out(`${s.slug}: ${s.error}`);
    for (const f of s.deleted) out(`${s.slug}: ${r.dry ? "due" : "deleted"} ${f.file} ${mb(f.bytes)} (${f.rule})`);
    for (const f of s.missing) out(`${s.slug}: already gone ${f.file} (${f.rule})`);
    for (const f of s.refused) out(`${s.slug}: refused ${f.file} (${f.rule}): ${f.reason}`);
  }
  for (const x of r.exports.deleted) out(`${x.slug ?? "(no reel folder)"}: ${r.dry ? "due" : "deleted"} ${x.file.file} ${mb(x.file.bytes)} (${x.file.rule})`);
  if (r.exports.skipped !== undefined) out(`exports root not swept: ${r.exports.skipped}`);
  for (const u of r.exports.unrecorded ?? []) out(`unrecorded: ${u}`);
  out(`${r.dry ? "due" : "archived"}: ${r.files} file(s), ${mb(r.bytes)} over ${r.reels} reel(s)`);
}
process.exit(r.swept.some((s) => s.error !== undefined) ? 1 : 0);
