// THE KNOW-HOW, HEADLESS (spark device-metadata-sync) - the verbs that move this device's know-how through the tracked
// `knowhow/` folder: `export` (KS1, lib/knowhow/export.ts) writes it, `import` and `redraw` (KS2, lib/knowhow/import.ts,
// lib/knowhow/redraw.ts) fold another device's into this one after a pull.
//
//   npx tsx pipeline/knowhow.mts export [--dry] [--json]                 (npm run know:export)
//   npx tsx pipeline/knowhow.mts import [--dry] [--real] [--quiet]       (npm run know:import; the git hooks run it)
//   npx tsx pipeline/knowhow.mts redraw [--dry] [--ids chr:a,chr:b]      (npm run know:redraw)
//
// export: the running app exports on every write; this is the full backfill, and an export that changes nothing writes
// nothing. The file streams always run: the production cores, every production state file, every game owned here
// (GAMES_STORE_DIR, else foundry-out/games), the experiment's FINDINGS and bible, the music-clip and scout skills' LESSONS. The kernel streams (character records, accepted production
// lessons) run only when GRAVITONE_STORE_PATH names a store explicitly: a session never opens the operator's. A record
// refused for carrying a machine fact is printed and skipped.
//
// import prints {created, updated, conflicts, skipped} and, when characters wait for pictures, one line naming
// `npm run know:redraw`. It spends nothing and draws nothing. The kernel character store is written only when this
// process names a store (GRAVITONE_STORE_PATH) or `--real` asks for the app's own; without either, characters reach the
// production's mirror only. The git hooks pass `--real` only outside an agent session.
//
// redraw draws the queue (foundry-out/knowhow-redraw.json) on the operator's ChatGPT seat through codexImage: three
// characters at a time, each picture retried once; `--dry` prints the plan.
//
// Exit 0 done, 1 a write, a record or a draw failed (the sentence printed), 2 usage.

import { mkdirSync } from "node:fs";

import { codexImage } from "./trailer/codex.mts";
import { CHARACTER_ID_RE } from "../packages/domain/src/production.machine.ts";
import type { KnowhowCharacter } from "../packages/domain/src/knowhow.ts";
import { openKernel, type Kernel } from "../packages/kernel/src/kernel.ts";
import { thisDevice } from "../lib/knowhow/device.ts";
import { exportAll } from "../lib/knowhow/export.ts";
import { localFileOf } from "../lib/knowhow/media.ts";
import { importKnowhow, type KernelSink } from "../lib/knowhow/import.ts";
import { readRedrawQueue, redraw } from "../lib/knowhow/redraw.ts";

const argv = process.argv.slice(2);
const verb = argv[0];
const has = (f: string): boolean => argv.includes(f);
const value = (f: string): string | undefined => {
  const i = argv.indexOf(f);
  return i >= 0 ? argv[i + 1] : undefined;
};
const USAGE = "usage: knowhow.mts export [--dry] [--json] | import [--dry] [--real] [--quiet] | redraw [--dry] [--ids chr:a,chr:b]";

/* ── export (KS1) ─────────────────────────────────────────────────────── */

function runExport(): number {
  if (argv.slice(1).some((a) => a !== "--dry" && a !== "--json")) {
    console.error(USAGE);
    return 2;
  }
  const named = process.env["GRAVITONE_STORE_PATH"]?.trim() ?? "";
  let k: Kernel | undefined;
  if (named !== "") {
    const s = openKernel(named);
    if (!s.ok) {
      console.error(`know:export: ${s.error.message}`);
      return 1;
    }
    k = s.value;
  }
  const device = thisDevice();
  const dry = has("--dry");
  const out = exportAll({ dry, device, ...(k === undefined ? {} : { store: k.store }) });
  k?.close();
  if (has("--json")) {
    console.log(JSON.stringify({ device: device.name, dry, ...out }, null, 1));
  } else {
    const by = (dir: string): number => out.written.filter((w) => w.startsWith(`knowhow/${dir}/`)).length;
    console.log(`know:export${dry ? " (dry): would write" : ": wrote"} ${out.written.length} (characters ${by("characters")}, lanes ${by("lanes")}, productions ${by("productions")}, games ${by("games")}); unchanged ${out.unchanged}; device ${device.name}`);
    console.log(`filled from: ${out.filled.join("; ")}`);
    if (k === undefined) console.log("kernel streams skipped: GRAVITONE_STORE_PATH names no store");
    for (const r of out.refused) console.log(`refused ${r.id}: ${r.reason}`);
  }
  return out.refused.some((r) => r.reason.startsWith("could not write")) ? 1 : 0;
}

/* ── import and redraw (KS2) ──────────────────────────────────────────── */

const POOLS = ["scout-character", "muse-army", "codex-kept"] as const;
type Pool = (typeof POOLS)[number];

/** The kernel's half, when this process may open a store: the card by id, the origin from her source key's pool. */
async function kernelSink(): Promise<{ readonly sink: KernelSink; readonly close: () => void } | null> {
  if (process.env["GRAVITONE_STORE_PATH"] === undefined && !has("--real")) return null;
  const { openKernel } = await import("../packages/kernel/src/kernel.ts");
  const { adoptCharacterIn } = await import("../packages/kernel/src/characters/store.ts");
  const { storeLocation } = await import("../lib/kernelStore.ts");
  const k = openKernel(storeLocation());
  if (!k.ok) {
    console.error(`know:import: the kernel store did not open, characters reach the production only: ${k.error.message}`);
    return null;
  }
  const store = k.value.store;
  const sink: KernelSink = (c: KnowhowCharacter) => {
    const card = c.card;
    if (!CHARACTER_ID_RE.test(c.id) || typeof card.personality !== "string" || card.personality === "" || card.look === "") return "skipped";
    const pool = POOLS.find((p) => c.sourceKey?.startsWith(`${p}:`) === true) ?? ("scout-character" satisfies Pool);
    const { name, look, personality, age } = card;
    const r = store.tx((t) => adoptCharacterIn(t, { id: c.id, card: { name, look, personality, ...(typeof age === "number" ? { age } : {}) }, origin: pool }, { kind: "machine", id: "knowhow-import" }));
    if (!r.ok) throw r.error;
    return r.value.did === "covered" ? "unchanged" : r.value.did;
  };
  return { sink, close: () => k.value.close() };
}

async function runImport(): Promise<number> {
  const dry = has("--dry");
  const kernel = dry ? null : await kernelSink();
  const self = thisDevice();
  const s = importKnowhow({ self, localFileOf, dry, ...(kernel === null ? {} : { kernel: kernel.sink }) });
  kernel?.close();
  const line = `know:import${dry ? " (dry)" : ""}: created ${s.created} · updated ${s.updated} · conflicts ${s.conflicts} · skipped ${s.skipped}`;
  if (!has("--quiet") || s.created + s.updated + s.conflicts > 0 || s.problems.length > 0) console.log(line);
  for (const p of s.problems) console.log(`  ${p}`);
  if (s.conflicts > 0) console.log(`  ${s.conflicts} conflict(s) kept in knowhow/conflicts/`);
  if (s.redraw > 0) console.log(`${s.redraw} characters to redraw: npm run know:redraw`);
  return s.problems.length > 0 ? 1 : 0;
}

async function runRedraw(): Promise<number> {
  const ids = value("--ids")?.split(",").map((x) => x.trim()).filter((x) => x !== "");
  const queue = readRedrawQueue().filter((i) => ids === undefined || ids.includes(i.id));
  if (has("--dry")) {
    console.log(`know:redraw (dry): ${queue.length} character(s)`);
    for (const i of queue) console.log(`- ${i.id} ${i.name}${i.look === null ? "" : ` (${i.look})`}\n  portrait: ${i.portraitPrompt}\n  sheet: ${i.sheetPrompt}`);
    return 0;
  }
  if (queue.length === 0) {
    console.log("know:redraw: nothing to draw");
    return 0;
  }
  const done = await redraw(
    thisDevice().id,
    (dir, name, prompt, refs) => {
      mkdirSync(dir, { recursive: true }); // codex writes into it
      return codexImage(dir, name, prompt, refs);
    },
    ids,
  );
  for (const d of done) console.log(`- ${d.id}: ${d.ok ? "drawn" : `FAILED (${d.sentence ?? ""})`}`);
  return done.every((d) => d.ok) ? 0 : 1;
}

if (verb === "export") process.exit(runExport());
else if (verb === "import") process.exit(await runImport());
else if (verb === "redraw") process.exit(await runRedraw());
else {
  console.error(USAGE);
  process.exit(2);
}
