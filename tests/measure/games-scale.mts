// GAMES-SCALE - a synthetic decision-story game of N screens, written into a games store for the Production Room's
// scale measure (spark games S2 WP5: "a synthetic 1,000-screen game keeps the stage at ~30 mounted cards and scrolls
// without long tasks over 50 ms").
//
//   GAMES_STORE_DIR=<temp store>/games node --experimental-strip-types tests/measure/games-scale.mts [--screens 1000]
//       [--slug scale-1000] [--pictures-from <slug>]
//
// The graph is deterministic (a seeded generator): beats of one to eight screens, every screen choosing one to three
// screens of the next beat, every screen of a beat reached, merges where two choices land on one screen, one flag
// written and read, ten acts of a hundred ids, the last beat all endings. `--pictures-from` reuses the picture
// variants of a game already in the SAME store (cycled), so the room draws real bytes without a picture being made,
// copied or committed. It writes the game folder and nothing else; it refuses to run without GAMES_STORE_DIR, or with
// one inside foundry-out.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { parseGame } from "../../packages/domain/src/game.schema.ts";

type Img = { readonly variants: readonly unknown[]; readonly picked?: string };

function args(argv: readonly string[]): { screens: number; slug: string; from?: string } {
  const at = (k: string): string | undefined => {
    const i = argv.indexOf(k);
    return i < 0 ? undefined : argv[i + 1];
  };
  const screens = Number(at("--screens") ?? 1000);
  const from = at("--pictures-from");
  return { screens: Number.isInteger(screens) && screens >= 20 ? screens : 1000, slug: at("--slug") ?? `scale-${screens}`, ...(from === undefined ? {} : { from }) };
}

/** mulberry32: the same graph on every run. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const root = process.env["GAMES_STORE_DIR"]?.trim();
if (root === undefined || root === "" || path.resolve(root).split(path.sep).includes("foundry-out")) {
  console.error("games-scale: set GAMES_STORE_DIR to a temp store (never foundry-out)");
  process.exit(2);
}
const a = args(process.argv.slice(2));
const rand = rng(1000);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;

const images: Img[] = [];
let plates: Record<string, string> = {};
let sheets: Record<string, string> = {};
if (a.from !== undefined) {
  const src = JSON.parse(await readFile(path.join(root, a.from, "game.json"), "utf8")) as { screens: { image?: Img }[]; locations: { id: string; plateSha?: string }[]; roles: { id: string; sheetSha?: string }[] };
  for (const s of src.screens) if (s.image !== undefined) images.push(s.image);
  plates = Object.fromEntries(src.locations.filter((l) => l.plateSha !== undefined).map((l) => [l.id, l.plateSha as string]));
  sheets = Object.fromEntries(src.roles.filter((r) => r.sheetSha !== undefined).map((r) => [r.id, r.sheetSha as string]));
}
const locIds = Object.keys(plates).length > 0 ? Object.keys(plates) : ["dock", "yard", "tower", "market"];
const roleIds = Object.keys(sheets).length > 0 ? Object.keys(sheets) : ["ana", "bo", "cy"];

// Beats: sizes drawn like a real game's (mostly one or two screens, a few crowded merges), summing to N.
const sizes: number[] = [1];
for (let left = a.screens - 1; left > 0; ) {
  const r = rand();
  // A beat at most three times its predecessor, so no screen needs more than six choices to reach the next one.
  const n = Math.min(left, 3 * (sizes[sizes.length - 1] ?? 1), r < 0.5 ? 1 : r < 0.75 ? 2 : r < 0.87 ? 3 : r < 0.94 ? 4 : r < 0.98 ? 6 : 8);
  sizes.push(n);
  left -= n;
}
let next = 1;
const beats = sizes.map((n) => Array.from({ length: n }, () => `s-${next++}`));
const last = beats.length - 1;
const AT = "2026-11-23T00:00:00.000Z";

const screens = beats.flatMap((col, b) =>
  col.map((id, k) => {
    const n = Number(id.slice(2));
    const ahead = beats[b + 1] ?? [];
    const outs = b === last ? [] : [...new Set(Array.from({ length: 1 + Math.floor(rand() * 3) }, () => pick(ahead)))];
    // Every screen of the next beat is reached from somewhere in this one.
    if (b < last) ahead.forEach((t, i) => i % col.length === k && !outs.includes(t) && outs.push(t));
    const roles = [pick(roleIds), pick(roleIds)].filter((r, i, xs) => xs.indexOf(r) === i);
    const img = images.length > 0 ? images[(n - 1) % images.length] : undefined;
    return {
      id,
      title: `Screen ${n} of the long night`,
      happens: `Beat ${b + 1}. Rain on brass; the courier weighs a choice at screen ${n}, and the city waits on it.`,
      locationId: pick(locIds),
      roleIds: roles,
      lines: Array.from({ length: 1 + Math.floor(rand() * 3) }, (_, i) => ({ id: `l${i + 1}`, roleId: i === 0 ? "narrator" : (roles[0] as string), text: `Line ${i + 1} at ${id}: the lamps hiss and the hour is up.`, takes: [] })),
      choices: outs.map((to, i) => ({
        id: `c${i + 1}`,
        label: `Go on to ${to}`,
        to,
        ...(i === 1 && b % 9 === 2 ? { when: { flag: "trusted", op: "eq", value: true } } : {}),
        ...(i === 0 && b % 7 === 1 ? { sets: [{ flag: "trusted", op: "set", value: true }] } : {}),
      })),
      ...(b === last ? { ending: { kind: pick(["good", "bad", "neutral"] as const), name: `Ending at ${id}` } } : {}),
      ...(img === undefined ? {} : { image: img }),
    };
  }),
);

const parsed = parseGame({
  slug: a.slug,
  title: `Scale ${a.screens}`,
  concepts: [{ id: "c-1", title: `Scale ${a.screens}`, premise: "A synthetic game for the room's scale measure.", look: "The look of the game its pictures came from.", roles: [{ name: "Courier", card: "A courier automaton." }], picked: true }],
  start: "s-1",
  flags: [{ name: "trusted", type: "bool", initial: false }],
  roles: roleIds.map((id) => ({ id, name: id, card: `The role ${id}.`, ...(sheets[id] === undefined ? {} : { sheetSha: sheets[id] }) })),
  locations: locIds.map((id) => ({ id, name: id, card: `The place ${id}.`, ...(plates[id] === undefined ? {} : { plateSha: plates[id] }) })),
  screens,
  createdAt: AT,
  updatedAt: AT,
});
if (!parsed.ok) {
  console.error(`games-scale: the door refused the game: ${parsed.error.message}`);
  process.exit(1);
}
const game = parsed.value;
const dir = path.join(root, a.slug);
await mkdir(dir, { recursive: true });
await writeFile(path.join(dir, "game.json"), JSON.stringify(game, null, 2));
console.log(`${a.slug}: ${game.screens.length} screens over ${beats.length} beats, ${game.screens.reduce((s, x) => s + x.choices.length, 0)} choices, ${images.length > 0 ? "pictures from " + a.from : "no pictures"} -> ${dir}`);
