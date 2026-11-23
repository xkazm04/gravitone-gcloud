// BACKFILL LIKED SUNO SONGS — `npm run suno:backfill -- <manifest.json> [--apply]`.
//
// Files a REVIEWED manifest (lib/sound/suno/backfill.ts names its shape) into
// suno.json in the sound store (foundry-out/sound, or SOUND_STORE_DIR): each
// song kept, on its genre lane, waiting at Mastering. Bare, it prints what it
// would add / update / leave and writes nothing; `--apply` writes. Free: no
// Suno call, no audio bytes, no receipt. Idempotent by song id.
//
// `--awaiting` prints the songs waiting at Mastering, by genre, after the run.

import { readFile } from "node:fs/promises";

import { errorMessage } from "@gt/domain/errors";
import { applyBackfill, parseBackfillManifest, planBackfill, songsAwaitingMaster } from "../lib/sound/suno/backfill";
import { sunoFile } from "../lib/sound/suno/store";

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const awaiting = args.includes("--awaiting");
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    console.error("usage: suno-backfill <manifest.json> [--apply] [--awaiting]");
    return 2;
  }
  const parsed = parseBackfillManifest(JSON.parse(await readFile(file, "utf8")));
  if (!parsed.ok) {
    console.error(parsed.error);
    return 1;
  }
  console.log(`${apply ? "filing" : "plan (dry; --apply writes)"}: ${parsed.value.songs.length} songs -> ${sunoFile()}`);
  const plan = apply ? await applyBackfill(parsed.value) : await planBackfill(parsed.value);
  console.log(`add ${plan.add.length}, update ${plan.update.length}, unchanged ${plan.unchanged.length}, dropped-left ${plan.dropped.length}`);
  for (const t of plan.dropped) console.log(`  dropped on the gate, left: ${t}`);
  if (awaiting) {
    const a = await songsAwaitingMaster();
    console.log(`waiting at Mastering: ${a.total}`);
    for (const g of a.groups) console.log(`  ${g.genre} ${g.songs.length}: ${g.songs.map((s) => s.title).join(" · ")}`);
    if (a.ungenred.length > 0) console.log(`  (no genre) ${a.ungenred.length}`);
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(errorMessage(e));
    process.exit(1);
  },
);
