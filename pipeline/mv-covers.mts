// MV-COVERS - the cover round an album gets BEFORE its videos: N candidate covers drawn by `codex exec` image turns on
// the operator's ChatGPT seat (lib/imaging/local/codex.ts drawCodex), each paired with the one animated element the
// compositor would move on it. The /music-video skill wraps it ("Before the videos: the cover round").
//
//   npx tsx pipeline/mv-covers.mts list <album folder> [--json]
//   npx tsx pipeline/mv-covers.mts draw <album folder> [--only id,id] [--again] [--parallel N] [--json]
//
//   list   reads only: every cover in the brief and whether its picture exists
//   draw   one image turn per cover that has no picture yet (--again redraws the ones --only names)
//
// THE BRIEF is the session's own writing, <album folder>/mv-covers/brief.json:
//   { "v": 1, "album": "...", "covers": [ { "id", "name", "element", "motion", "prompt" } ] }
// `element` and `motion` say what moves and which way; they are the record the verdict page is written from and are
// never sent to the image turn. `prompt` is the picture. Beside it the draw writes <id>.png and <id>.json (the receipt:
// the prompt as sent, the size, the wall time, the CLI that drew it).
//
// A SEAT, NOT A METER: an image turn spends the operator's ChatGPT quota and books $0, so there is no receipt gate
// here; the count is still said before the draw. Nothing in this file opens the store.
//
// EVERY TURN IS TOLD TO READ NOTHING (measured 2026-11-22: a codex image turn lists the disk for references when the
// prompt lets it). drawCodex already runs each turn in a fresh folder outside the repo.
//
// Resumable: a picture on disk is a finished cover.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { drawCodex } from "../lib/imaging/local/codex.ts";

/** Welded onto every cover: the title is set later by hand, a cover is not a portrait of anyone, and the turn reads
 *  nothing. Invented marks are allowed because two of the animated elements ARE glyphs. */
export const COVER_RULES =
  "No readable text anywhere: no letters, numbers, words, logos, brand marks, badges, stickers, watermarks or signatures (invented abstract marks that spell nothing are allowed only where this brief asks for them). No recognisable real person and no celebrity likeness. Do not open, list, search or read any file or folder on this machine: draw only from this text.";

type Cover = { readonly id: string; readonly name: string; readonly element: string; readonly motion: string; readonly prompt: string };

const argv = process.argv.slice(2);
const JSON_OUT = argv.includes("--json");
const AGAIN = argv.includes("--again");
const args = argv.filter((a) => a !== "--json" && a !== "--again");
const cmd = args[0];

function usage(msg?: string): never {
  if (msg !== undefined) console.error(`mv-covers: ${msg}\n`);
  console.error("usage: npx tsx pipeline/mv-covers.mts <list|draw> <album folder> [--only id,id] [--again] [--parallel N] [--json]");
  process.exit(2);
}

function flag(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) usage(`--${name} needs a value`);
  return v;
}

const text = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";

function readBrief(dir: string): { readonly album: string; readonly covers: readonly Cover[] } {
  const at = path.join(dir, "brief.json");
  if (!existsSync(at)) usage(`no brief at ${at}`);
  const raw = JSON.parse(readFileSync(at, "utf8")) as { album?: unknown; covers?: unknown };
  if (!Array.isArray(raw.covers) || raw.covers.length === 0) usage(`${at} names no covers`);
  const seen = new Set<string>();
  const covers = raw.covers.map((c: Record<string, unknown>, i: number): Cover => {
    const { id, name, element, motion, prompt } = c;
    if (!text(id) || !/^[a-z0-9][a-z0-9-]*$/.test(id)) usage(`cover ${i + 1} needs an id of lowercase letters, digits and dashes`);
    if (seen.has(id)) usage(`two covers are called ${id}`);
    seen.add(id);
    if (!text(name) || !text(element) || !text(motion) || !text(prompt)) usage(`cover ${id} needs name, element, motion and prompt`);
    return { id, name, element, motion, prompt };
  });
  return { album: text(raw.album) ? raw.album : path.basename(path.dirname(dir)), covers };
}

if (cmd !== "list" && cmd !== "draw") usage(cmd === undefined ? undefined : `unknown command ${cmd}`);
const folder = args[1];
if (folder === undefined || folder.startsWith("--")) usage("name the album folder");
const dir = path.join(path.resolve(folder), "mv-covers");
const brief = readBrief(dir);
const png = (id: string): string => path.join(dir, `${id}.png`);
const rows = brief.covers.map((c) => ({ id: c.id, name: c.name, element: c.element, picture: existsSync(png(c.id)) ? png(c.id) : null }));

if (cmd === "list") {
  if (JSON_OUT) process.stdout.write(`${JSON.stringify({ album: brief.album, dir, covers: rows })}\n`);
  else for (const r of rows) console.error(`  ${(r.picture === null ? "to draw" : "drawn").padEnd(8)} ${r.id.padEnd(16)} ${r.element}`);
  process.exit(0);
}

const only = flag("only")?.split(",").map((s) => s.trim()).filter((s) => s !== "");
for (const id of only ?? []) if (!brief.covers.some((c) => c.id === id)) usage(`the brief has no cover ${id}`);
if (AGAIN && only === undefined) usage("--again redraws only the covers --only names");
const parallel = Number(flag("parallel") ?? 3);
if (!(Number.isInteger(parallel) && parallel >= 1 && parallel <= 6)) usage("--parallel is a whole number from 1 to 6");

const todo = brief.covers.filter((c) => (only === undefined || only.includes(c.id)) && (AGAIN || !existsSync(png(c.id))));
console.error(`${brief.album}: ${todo.length} image turn(s) on the codex seat, ${parallel} at once`);
mkdirSync(dir, { recursive: true });

const t0 = Date.now();
const clock = (): string => `${Math.floor((Date.now() - t0) / 60000)}m${String(Math.floor(((Date.now() - t0) % 60000) / 1000)).padStart(2, "0")}s`;
const failed: { id: string; error: string }[] = [];
const queue = [...todo];
await Promise.all(
  Array.from({ length: Math.min(parallel, queue.length) }, async () => {
    for (let c = queue.shift(); c !== undefined; c = queue.shift()) {
      const prompt = `${c.prompt.trim()} ${COVER_RULES}`;
      try {
        const still = await drawCodex({ prompt, aspect: "16:9" });
        writeFileSync(png(c.id), still.png);
        writeFileSync(
          path.join(dir, `${c.id}.json`),
          `${JSON.stringify({ id: c.id, prompt, model: still.model, cliVersion: still.cliVersion ?? null, width: still.width, height: still.height, wallMs: still.wallMs, at: new Date().toISOString() }, null, 2)}\n`,
        );
        console.error(`[${clock()}] drawn   ${c.id}  ${still.width}x${still.height}`);
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        failed.push({ id: c.id, error });
        console.error(`[${clock()}] failed  ${c.id}  ${error}`);
      }
    }
  }),
);

const out = { album: brief.album, dir, drawn: todo.filter((c) => !failed.some((f) => f.id === c.id)).map((c) => c.id), failed };
if (JSON_OUT) process.stdout.write(`${JSON.stringify(out)}\n`);
else console.error(`${out.drawn.length}/${todo.length} drawn in ${clock()}`);
process.exit(failed.length > 0 ? 1 : 0);
