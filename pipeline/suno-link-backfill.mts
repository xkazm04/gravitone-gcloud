// SUNO-LINK-BACKFILL - give every local music take the suno.com page of the song it is, where that is certain
// (lib/sound/suno/links.ts planSunoLinks: a title that names exactly one live Suno clip), and the clip's lyrics box
// as its structure when the take holds none. Writes through lib/sound/trackFacts.ts saveTrackFacts (the store lock,
// the facts door), so a link it records is the same fact the Edit modal records.
//
//   node pipeline/suno-link-backfill.mts [--write] [--real] [--map <file.json>]
//
// Without --write it lists the plan and writes nothing: linked, ambiguous (two or more clips share the title - the
// person picks in the Edit modal) and unmatched. --map adds links a person chose, as {"<take id>": "<suno url>"}
// (from the Suno library search, say); a mapped take is linked whatever the title rule says.
// THE STORE IS NAMED, never assumed: --write without SOUND_STORE_DIR refuses unless --real says the operator's own.
//
//   Exit 0 planned or written · 1 a write was refused · 2 usage or could not run.
//
// PLAIN `node`: lib-hooks gives this process what Next gives the server.

import "./lib-hooks.mts";

import { readFile } from "node:fs/promises";

const args = process.argv.slice(2);
const flag = (name: string): boolean => args.includes(name);
const mapAt = args.indexOf("--map");
const mapFile = mapAt >= 0 ? args[mapAt + 1] : undefined;
const unknown = args.filter((a, i) => !["--write", "--real", "--map"].includes(a) && args[i - 1] !== "--map");
if (unknown.length > 0 || (mapAt >= 0 && (mapFile === undefined || mapFile.startsWith("--")))) {
  console.error(`usage: node pipeline/suno-link-backfill.mts [--write] [--real] [--map <file.json>]${unknown.length > 0 ? `  (unknown: ${unknown.join(" ")})` : ""}`);
  process.exit(2);
}
const write = flag("--write");
if (write && (process.env["SOUND_STORE_DIR"] ?? "").trim() === "" && !flag("--real")) {
  console.error("suno-link-backfill: name the sound store: SOUND_STORE_DIR=<dir>, or --real for the operator's own. Refusing to write the default store.");
  process.exit(2);
}

const { readTakes } = await import("../lib/sound/store.ts");
const { readSuno } = await import("../lib/sound/suno/store.ts");
const { planSunoLinks } = await import("../lib/sound/suno/links.ts");
const { saveTrackFacts } = await import("../lib/sound/trackFacts.ts");
const { SUNO_URL } = await import("../packages/domain/src/track.ts");

let mapped: Record<string, string> = {};
if (mapFile !== undefined) {
  try {
    mapped = JSON.parse(await readFile(mapFile, "utf8")) as Record<string, string>;
  } catch (e) {
    console.error(`suno-link-backfill: --map ${mapFile}: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  }
  const bad = Object.entries(mapped).filter(([, u]) => typeof u !== "string" || !SUNO_URL.test(u));
  if (bad.length > 0) {
    console.error(`suno-link-backfill: --map holds links that are not Suno pages: ${bad.map(([k]) => k).join(", ")}`);
    process.exit(2);
  }
}

const [takes, suno] = await Promise.all([readTakes(), readSuno()]);
const plan = planSunoLinks(takes.takes, suno.clips);
const writes = [
  ...plan.link.filter((l) => mapped[l.take] === undefined),
  ...Object.entries(mapped).map(([take, sunoUrl]) => ({ take, title: takes.takes.find((t) => t.id === take)?.title ?? take, sunoUrl })),
];

for (const l of writes) console.log(`link       ${l.take}  ${l.title}  ${l.sunoUrl}${"structure" in l && l.structure !== undefined ? "  +structure" : ""}`);
for (const a of plan.ambiguous) if (mapped[a.take] === undefined) console.log(`ambiguous  ${a.take}  ${a.title}  ${a.urls.length} clips: ${a.urls.join(" ")}`);
for (const u of plan.unmatched) if (mapped[u.take] === undefined) console.log(`unmatched  ${u.take}  ${u.title}`);
console.log(`${writes.length} to link, ${plan.ambiguous.length} ambiguous, ${plan.unmatched.length} unmatched${write ? "" : " (plan only: --write records it)"}`);
if (!write) process.exit(0);

let refused = 0;
for (const l of writes) {
  const r = await saveTrackFacts({ store: "take", id: l.take }, { sunoUrl: l.sunoUrl, ...("structure" in l && l.structure !== undefined ? { structure: l.structure.slice(0, 5000) } : {}) });
  if (!r.ok) {
    refused++;
    console.error(`refused    ${l.take}  ${r.error.message}`);
  }
}
console.log(`written ${writes.length - refused} of ${writes.length}`);
process.exit(refused > 0 ? 1 : 0);
