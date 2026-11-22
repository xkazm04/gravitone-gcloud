// A GAME'S MATERIAL FOLDER INTO THE STORE (spark games S2 WP4) - lib/games/seed.ts: game.json and the pictures drawn
// for it (stills/img/*.png, or data2/img/*.jpg) become a game folder with every picture a kernel blob: a screen's
// picture its variant v1 with the plate and sheets it was drawn against, each plate and sheet on its location and role.
// $0: nothing is drawn and no vendor is asked. A second run writes nothing.
//
//   node --experimental-strip-types pipeline/games-seed.mts <material dir> [--slug <slug>] [--img <dir>] [--json]
//
// The store: GAMES_STORE_DIR, else <cwd>/foundry-out/games (fixtures-out under NEXT_PUBLIC_GRAVITONE_DATA=fixtures).
// The blobs: beside the kernel store file (GRAVITONE_STORE_PATH, else <out>/gravitone.sqlite), which is NOT opened.
// The know-how export of the seeded game is `npm run know:export`'s; this CLI writes no know-how.
//
// Exit 0 seeded (or already seeded), 1 the seed failed (the sentence printed), 2 usage.

import path from "node:path";

import { storeLocation } from "../packages/kernel/src/process.ts";
import { seedGame } from "../lib/games/seed.ts";

const USAGE = "usage: node --experimental-strip-types pipeline/games-seed.mts <material dir> [--slug <slug>] [--img <dir>] [--json]";

function args(argv: readonly string[]): { material: string; slug?: string; img?: string; json: boolean } | undefined {
  let material: string | undefined;
  let slug: string | undefined;
  let img: string | undefined;
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i] as string;
    if (a === "--slug") slug = argv[++i];
    else if (a === "--img") img = argv[++i];
    else if (a === "--json") json = true;
    else if (a.startsWith("--") || material !== undefined) return undefined;
    else material = a;
  }
  if (material === undefined || (slug === undefined && argv.includes("--slug")) || (img === undefined && argv.includes("--img"))) return undefined;
  return { material, json, ...(slug === undefined ? {} : { slug }), ...(img === undefined ? {} : { img }) };
}

const a = args(process.argv.slice(2));
if (a === undefined) {
  console.error(USAGE);
  process.exit(2);
}
const out = process.env["NEXT_PUBLIC_GRAVITONE_DATA"] === "fixtures" ? "fixtures-out" : "foundry-out";
const named = process.env["GAMES_STORE_DIR"]?.trim();
const gamesRoot = named ? path.resolve(named) : path.join(process.cwd(), out, "games");
const location = storeLocation(out);
const blobRoot = location === ":memory:" ? path.resolve(out, "blobs") : path.join(path.dirname(location), "blobs");

const r = await seedGame({ material: path.resolve(a.material), gamesRoot, blobRoot, ...(a.slug === undefined ? {} : { slug: a.slug }), ...(a.img === undefined ? {} : { img: a.img }) });
if (!r.ok) {
  console.error(`games-seed: ${r.error.message}`);
  process.exit(1);
}
const s = r.value;
if (a.json) console.log(JSON.stringify({ ...s, gamesRoot, blobRoot }, null, 2));
else {
  console.log(`${s.slug}: ${s.screens} screens, ${s.pictured} with a picture, ${s.plates} plates, ${s.sheets} sheets; ${s.findings.length} findings`);
  console.log(`  blobs ${s.blobs.added} added, ${s.blobs.held} already held, from ${s.img}`);
  console.log(`  game.json ${s.created ? "created" : s.written ? "filled in" : "unchanged"} at ${path.join(gamesRoot, s.slug)}; blobs under ${blobRoot}`);
  if (s.missing.length > 0) console.log(`  no picture for: ${s.missing.join(", ")}`);
  for (const f of s.findings.slice(0, 20)) console.log(`  finding ${f.kind}${f.screenId === undefined ? "" : ` ${f.screenId}`}: ${f.message}`);
}
