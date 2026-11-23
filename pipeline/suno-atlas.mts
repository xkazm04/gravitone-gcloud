// THE SUNO v6 ATLAS - `npm run suno:atlas -- <verb>` (spark suno-prompt-atlas, 2026-11-21).
//
//   render [--in <prompts.json>] [--out <atlas.html>]   validate the atlas, write ONE self-contained page
//   ingest <atlas-verdicts.json> [--into <verdicts.json>] [--in <prompts.json>]
//                                                       append the page's export, print the tallies
//   tally [--into <verdicts.json>] [--in <prompts.json>] print the tallies from the store only
//
// Logic and the schemas live in lib/sound/suno/atlas.ts; the page template is
// pipeline/suno-atlas/page.html. Free: no Suno call, local files only.

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { errorMessage } from "@gt/domain/errors";
import { formatTallies, ingestVerdictsFile, readAtlasFile, readVerdictStore, renderAtlasFile, tallyVerdicts, type Atlas } from "../lib/sound/suno/atlas";

const DIR = "knowledge/audio/suno-atlas";
const TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "suno-atlas", "page.html");
const USAGE = "usage: suno-atlas render [--in f] [--out f] | ingest <verdicts.json> [--into f] [--in f] | tally [--into f] [--in f]";

function flag(args: string[], name: string, fallback: string): string {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1]! : fallback;
}

/** The atlas for angle labels, when it reads; tallies fall back to recipe ids without it. */
async function atlasForLabels(path: string): Promise<Atlas | undefined> {
  const a = await readAtlasFile(path);
  return a.ok ? a.value : undefined;
}

async function main(): Promise<number> {
  const [verb, ...args] = process.argv.slice(2);
  const input = flag(args, "--in", `${DIR}/prompts.json`);
  const into = flag(args, "--into", `${DIR}/verdicts.json`);
  if (verb === "render") {
    const out = flag(args, "--out", `${DIR}/atlas.html`);
    const r = await renderAtlasFile({ in: input, out, template: TEMPLATE });
    if (!r.ok) {
      console.error(r.error.message);
      return 1;
    }
    console.log(`${out}: ${r.value.recipes} recipes, ${r.value.bytes} bytes`);
    return 0;
  }
  if (verb === "ingest") {
    const from = args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
    if (!from) {
      console.error(USAGE);
      return 2;
    }
    const r = await ingestVerdictsFile({ from, into });
    if (!r.ok) {
      console.error(r.error.message);
      return 1;
    }
    console.log(`${into}: added ${r.value.added}, already held ${r.value.skipped}, total ${r.value.store.verdicts.length}`);
    for (const l of formatTallies(tallyVerdicts(r.value.store.verdicts, await atlasForLabels(input)))) console.log(l);
    return 0;
  }
  if (verb === "tally") {
    const store = await readVerdictStore(into);
    if (!store.ok) {
      console.error(store.error.message);
      return 1;
    }
    for (const l of formatTallies(tallyVerdicts(store.value.verdicts, await atlasForLabels(input)))) console.log(l);
    return 0;
  }
  console.error(USAGE);
  return 2;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(errorMessage(e));
    process.exit(1);
  },
);
