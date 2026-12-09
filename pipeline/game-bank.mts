// A GAME'S PICTURE BANK FROM THE CLI (spark dating-sim WP-C) - lib/games/bank.ts.
//
//   npx tsx pipeline/game-bank.mts file-prepared <slug> [--json]   the picked screen pictures and location plates, filed
//                                                                    as `prepared` (a second run files nothing)
//   npx tsx pipeline/game-bank.mts stats <slug> [--json]           entries, hits, draws, misses and the draw time saved
//
// $0: nothing is drawn and no seat is asked. The store: GAMES_STORE_DIR, else <cwd>/foundry-out/games; the bank is
// `<store>/<slug>/bank.json`. The kernel store is not opened.
//
// Exit 0 done, 1 refused (the sentence printed), 2 usage.

import { filePrepared, localBank } from "../lib/games/bank.ts";
import { gamesRoot } from "../lib/games/store.ts";

const USAGE = "usage: npx tsx pipeline/game-bank.mts <file-prepared|stats> <slug> [--json]";

const argv = process.argv.slice(2);
const json = argv.includes("--json");
const [verb, slug, ...rest] = argv.filter((a) => a !== "--json");
if ((verb !== "file-prepared" && verb !== "stats") || slug === undefined || rest.length > 0) {
  console.error(USAGE);
  process.exit(2);
}

if (verb === "file-prepared") {
  const r = filePrepared(slug);
  if (!r.ok) {
    console.error(`game-bank: ${r.error.message}`);
    process.exit(1);
  }
  if (json) console.log(JSON.stringify({ slug, ...r.value, root: gamesRoot() }, null, 2));
  else {
    console.log(`${slug}: ${r.value.filed} filed, ${r.value.held} already in the bank, ${r.value.skipped.length} skipped`);
    for (const s of r.value.skipped) console.log(`  skipped ${s}`);
  }
} else {
  const b = localBank.read(slug);
  if (!b.ok) {
    console.error(`game-bank: ${b.error.message}`);
    process.exit(1);
  }
  const { entries, stats } = b.value;
  const prepared = entries.filter((e) => e.from === "prepared").length;
  const uses = entries.reduce((n, e) => n + e.uses, 0);
  if (json) console.log(JSON.stringify({ slug, entries: entries.length, prepared, live: entries.length - prepared, uses, stats }, null, 2));
  else {
    console.log(`${slug}: ${entries.length} pictures (${prepared} prepared, ${entries.length - prepared} live), reused ${uses} times`);
    console.log(`  hits ${stats.hits}, draws ${stats.draws}, misses ${stats.misses}, ~${Math.round(stats.savedSeconds / 60)} min of drawing saved (illustrative)`);
  }
}
