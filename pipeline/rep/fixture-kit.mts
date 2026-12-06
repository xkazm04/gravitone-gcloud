// A PLACEHOLDER KIT - what the Repertory's packages and their tests play against before the real art exists.
//
//   npx tsx pipeline/rep/fixture-kit.mts <root>
//
// Writes `<root>/kit/` (kit.json; two robots r1 r2 and one human h1, each with cards stand, point, slump, look;
// one set `counter` with two plates and the marks door, counter, window) and `<root>/sketches/sk-fixture/`
// (6 s, seven beats, four captions, one cut-in, one button). Flat-colour silhouettes drawn as SVG and rasterised
// by sharp: a colour per cast member, a visibly different outline per pose, a transparent ground, 500x900.
// No shelf: the kit's beds and hits are empty and the sketch names neither - the shelf is another package's.
//
// <root> is explicit and has no default, so this can never be pointed at the operator's world by forgetting an
// argument (foundry-out/robot-world/ holds the real kit).

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import type { Kit, Sketch } from "../../lib/rep/types.ts";

export const FIXTURE_POSES = ["stand", "point", "slump", "look"] as const;
type Pose = (typeof FIXTURE_POSES)[number];

export const FIXTURE_KIT: Kit = {
  cast: [
    { id: "r1", name: "Unit One", voice: { baseHz: 220, stepHz: 30, wave: "square" }, cards: FIXTURE_POSES },
    { id: "r2", name: "Unit Two", voice: { baseHz: 330, stepHz: 40, wave: "triangle" }, cards: FIXTURE_POSES },
    { id: "h1", name: "The Customer", voice: { baseHz: 160, stepHz: 20, wave: "sine" }, cards: FIXTURE_POSES },
  ],
  sets: [
    {
      id: "counter",
      plates: ["plate-0.png", "plate-1.png"],
      marks: [
        { id: "door", x: 220, y: 1230, scale: 0.8 },
        { id: "counter", x: 540, y: 1290, scale: 0.9 },
        { id: "window", x: 860, y: 1230, scale: 0.8 },
      ],
    },
  ],
  skins: [],
  beds: [],
  hits: [],
};

export const FIXTURE_SKETCH: Sketch = {
  id: "sk-fixture",
  format: "sketch",
  state: "kept",
  engine: "test",
  set: "counter",
  skin: "house",
  pitch: { coldOpen: "A robot runs the counter and a customer wants a coffee with no robot in it.", button: "The second robot takes it personally." },
  beats: [
    { t: 0, who: "r1", card: "stand", at: "counter", cam: "wide", say: "Next customer, please." },
    { t: 0.3, who: "h1", card: "stand", at: "door" },
    { t: 1.3, who: "h1", card: "point", at: "window", say: "One coffee. No robot stuff." },
    { t: 2.6, who: "r2", card: "look", at: "door" },
    { t: 3, who: "r1", card: "point", cam: "cut-in", say: "Define robot stuff." },
    { t: 4.2, who: "h1", card: "slump", cam: "wide" },
    { t: 4.8, who: "r2", card: "slump", say: "He means us.", hold: 1, button: true },
  ],
  seconds: 6,
};

const COLOUR: Readonly<Record<string, string>> = { r1: "#e8a33d", r2: "#3fb6c9", h1: "#d9667c" };
const CARD_W = 500;
const CARD_H = 900;

/** Arms and lean per pose: the silhouette's outline is what tells two cards apart at a glance. */
function arms(pose: Pose): string {
  switch (pose) {
    case "stand":
      return `<rect x="96" y="240" width="44" height="290" rx="20"/><rect x="360" y="240" width="44" height="290" rx="20"/>`;
    case "point":
      return `<rect x="96" y="240" width="44" height="290" rx="20"/><rect x="350" y="250" width="150" height="44" rx="20"/>`;
    case "slump":
      return `<rect x="110" y="300" width="44" height="340" rx="20" transform="rotate(8 132 300)"/><rect x="346" y="300" width="44" height="340" rx="20" transform="rotate(-8 368 300)"/>`;
    case "look":
      return `<path d="M140 250 L40 380 L140 470 L140 420 L96 380 L140 320 Z"/><rect x="360" y="240" width="44" height="290" rx="20"/>`;
  }
}

function figure(id: string, pose: Pose): string {
  const robot = id !== "h1";
  // The head stays where the stage's speech light sits (16% down the card); a pose moves the body under it.
  const tilt = pose === "slump" ? 14 : 0;
  const shift = pose === "look" ? 34 : 0;
  const head = robot
    ? `<g transform="translate(${shift} 0) rotate(${tilt} 250 140)"><rect x="170" y="70" width="160" height="140" rx="26"/><rect x="244" y="20" width="12" height="56"/><circle cx="250" cy="20" r="14"/></g>`
    : `<g transform="translate(${shift} 0) rotate(${tilt} 250 140)"><ellipse cx="250" cy="138" rx="74" ry="84"/></g>`;
  const visor = robot ? `<g transform="translate(${shift * 1.6} 0) rotate(${tilt} 250 140)"><rect x="192" y="120" width="116" height="46" rx="14" fill="#1c1c24"/></g>` : "";
  const torso =
    pose === "slump"
      ? `<path d="M170 250 Q250 215 330 250 L345 580 L155 580 Z"/>`
      : robot
        ? `<rect x="150" y="222" width="200" height="350" rx="30"/>`
        : `<path d="M160 250 Q250 205 340 250 L360 572 L140 572 Z"/>`;
  const legs = robot
    ? `<rect x="172" y="560" width="62" height="340" rx="12"/><rect x="266" y="560" width="62" height="340" rx="12"/>`
    : `<path d="M150 560 L238 560 L232 900 L168 900 Z"/><path d="M262 560 L350 560 L332 900 L268 900 Z"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}"><g fill="${COLOUR[id]}">${legs}${torso}${arms(pose)}<rect x="226" y="196" width="48" height="40"/>${head}</g>${visor}</svg>`;
}

const PLATE_0 = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
<rect width="1080" height="1920" fill="#2a2f45"/>
<rect y="1150" width="1080" height="770" fill="#1b1e2c"/>
<rect y="1140" width="1080" height="14" fill="#3c4362"/></svg>`;
const PLATE_1 = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
<rect x="90" y="470" width="260" height="680" rx="8" fill="#39405e"/><circle cx="318" cy="830" r="12" fill="#8b93b8"/>
<rect x="730" y="520" width="260" height="330" rx="8" fill="#56628f"/><rect x="856" y="520" width="8" height="330" fill="#2a2f45"/><rect x="730" y="681" width="260" height="8" fill="#2a2f45"/>
<rect x="360" y="960" width="360" height="200" rx="10" fill="#444c70"/><rect x="340" y="940" width="400" height="30" rx="8" fill="#6a7399"/></svg>`;

const png = (svg: string): Promise<Buffer> => sharp(Buffer.from(svg)).png().toBuffer();

/** The placeholder kit and its sketch, written under `root`. Returns every file written. */
export async function writeFixtureKit(root: string): Promise<readonly string[]> {
  const kit = path.join(path.resolve(root), "kit");
  const files: { file: string; body: Buffer | string }[] = [{ file: path.join(kit, "kit.json"), body: `${JSON.stringify(FIXTURE_KIT, null, 2)}\n` }];
  for (const c of FIXTURE_KIT.cast) for (const pose of FIXTURE_POSES) files.push({ file: path.join(kit, "cast", c.id, "cards", `${pose}.png`), body: await png(figure(c.id, pose)) });
  files.push({ file: path.join(kit, "sets", "counter", "plate-0.png"), body: await png(PLATE_0) });
  files.push({ file: path.join(kit, "sets", "counter", "plate-1.png"), body: await png(PLATE_1) });
  files.push({ file: path.join(path.resolve(root), "sketches", FIXTURE_SKETCH.id, "sketch.json"), body: `${JSON.stringify(FIXTURE_SKETCH, null, 2)}\n` });
  for (const f of files) {
    await mkdir(path.dirname(f.file), { recursive: true });
    await writeFile(f.file, f.body);
  }
  return files.map((f) => f.file);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = process.argv[2];
  if (root === undefined || root.trim() === "") {
    process.stderr.write("usage: fixture-kit.mts <root>\n");
    process.exitCode = 2;
  } else {
    writeFixtureKit(root).then(
      (files) => process.stdout.write(`${files.length} files under ${path.resolve(root)}\n`),
      (e: unknown) => {
        process.stderr.write(`fixture-kit: ${e instanceof Error ? e.message : String(e)}\n`);
        process.exitCode = 1;
      },
    );
  }
}
