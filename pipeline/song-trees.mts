// SONG-TREES - the music rubric's song trees from a shell (the owner, 2026-11-23: "a headless API for organizing
// tracks into the trees"). The CLI twin of the agent door's `gt_trees` (app/_server/mcp/tools/songTrees.ts): the same
// lib acts (lib/sound/songTrees.ts, ./songTrees/group.ts), the same store lock and audit events, actor the operator.
//
//   node pipeline/song-trees.mts read [--q <title words>]
//   node pipeline/song-trees.mts group [--write] [--real]          same titles: plan, or --write it
//   node pipeline/song-trees.mts match <key> <song> <parent> [--how version|master|cover|remake] [--real]
//   node pipeline/song-trees.mts new <key> [--real]
//   node pipeline/song-trees.mts unmatch <key> [--real]
//
// A key is take:<id> or clip:<id>; a song is st-<12 hex> or derived:<root key>. THE STORE IS NAMED: a write without
// SOUND_STORE_DIR refuses unless --real says the operator's own.
//
//   Exit 0 done or planned · 1 the store refused · 2 usage or could not run.
//
// PLAIN `node`: lib-hooks gives this process what Next gives the server.

import "./lib-hooks.mts";

import { randomUUID } from "node:crypto";

const USAGE = "usage: node pipeline/song-trees.mts read [--q words] | group [--write] | match <key> <song> <parent> [--how h] | new <key> | unmatch <key>   [--real]";
const args = process.argv.slice(2);
const [verb, ...rest] = args;
const flag = (n: string): boolean => rest.includes(n);
const value = (n: string): string | undefined => {
  const i = rest.indexOf(n);
  return i >= 0 ? rest[i + 1] : undefined;
};
const positional = rest.filter((a, i) => !a.startsWith("--") && !["--q", "--how"].includes(rest[i - 1] ?? ""));
function fail(line: string, code = 2): never {
  console.error(line);
  process.exit(code);
}

const writes = verb === "match" || verb === "new" || verb === "unmatch" || (verb === "group" && flag("--write"));
if (verb === undefined || !["read", "group", "match", "new", "unmatch"].includes(verb)) fail(USAGE);
if (writes && (process.env["SOUND_STORE_DIR"] ?? "").trim() === "" && !flag("--real")) fail("song-trees: name the sound store: SOUND_STORE_DIR=<dir>, or --real for the operator's own. Refusing to write the default store.");

const trees = await import("../lib/sound/songTrees.ts");
const opId = (): string => `cli-${randomUUID().replace(/-/g, "")}`;
type Key = `take:${string}` | `clip:${string}`;
const asKey = (k: string | undefined): Key => (k !== undefined && /^(take|clip):/.test(k) ? (k as Key) : fail(`song-trees: ${k ?? "a key"} is not take:<id> or clip:<id>`));
const done = (r: { ok: true; value: unknown } | { ok: false; error: { code: string; message: string } }): never => {
  if (!r.ok) fail(`song-trees: ${r.error.code}: ${r.error.message}`, 1);
  console.log(JSON.stringify((r as { value: unknown }).value));
  process.exit(0);
};

if (verb === "read") {
  const r = await trees.readSongTrees();
  if (!r.ok) fail(`song-trees: ${r.error.code}: ${r.error.message}`, 1);
  const { tracks, songs, loose } = r.value;
  const q = value("--q")?.toLowerCase();
  const title = (k: Key): string => tracks[k]?.title ?? k;
  const hit = (k: Key): boolean => q === undefined || title(k).toLowerCase().includes(q);
  for (const s of songs) {
    if (!hit(s.root) && !s.edges.some((e) => hit(e.child))) continue;
    console.log(`${s.id}  ${s.title}  (${s.edges.length + 1} tracks)`);
    console.log(`  root     ${s.root}  ${title(s.root)}`);
    for (const e of s.edges) console.log(`  ${e.how.padEnd(8)} ${e.child}  ${title(e.child)}  under ${e.parent}`);
  }
  const shown = loose.filter((l) => hit(l.key));
  console.log(`loose ${shown.length}`);
  for (const l of shown) console.log(`  ${l.key}  ${title(l.key)}${l.suggestions.length > 0 ? `  -> ${l.suggestions.map((g) => `${g.how} under ${g.parent} in ${g.song}`).join("; ")}` : ""}`);
  process.exit(0);
}

if (verb === "group") {
  const { groupByTitle } = await import("../lib/sound/songTrees/group.ts");
  const r = await groupByTitle({ apply: flag("--write") });
  if (!r.ok) fail(`song-trees: ${r.error.code}: ${r.error.message}`, 1);
  const v = r.value;
  for (const s of v.plan.steps) console.log(s.kind === "new" ? `new      ${s.key}  ${s.title}` : `version  ${s.key}  ${s.title}  under ${s.parent} in ${s.song}`);
  console.log(`${v.plan.titles} titles, ${v.plan.steps.length} steps${v.applied ? `, ${v.done} done` : " (plan only: --write files it)"}`);
  process.exit(0);
}

const ctx = {};
if (verb === "match") {
  const [k, song, parent] = positional;
  if (song === undefined) fail(USAGE);
  const how = value("--how") ?? "version";
  if (!["version", "master", "cover", "remake"].includes(how)) fail(`song-trees: --how is version, master, cover or remake; got ${how}`);
  done(await trees.matchTrack({ key: asKey(k), tree: song!, parent: asKey(parent), how: how as "version", opId: opId() }, ctx));
}
if (verb === "new") done(await trees.newSongTree({ key: asKey(positional[0]), opId: opId() }, ctx));
if (verb === "unmatch") done(await trees.unmatchTrack({ key: asKey(positional[0]), opId: opId() }, ctx));
