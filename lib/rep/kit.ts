// THE KIT AND THE SKETCH, READ AND CHECKED. A sketch is data and the kit says what its ids mean, so the two
// doors here are the only places unknown JSON becomes a `Kit` or a `Sketch`: hand-written checks, each refusal a
// RepError naming the field (`beats[3].t`), because the reader is a writer of sketches and the field is what
// they go and fix.
//
// PARSE asks "is this a sketch at all" (shapes, types, the closed words) and stops at the first wrong field.
// LINT asks "can THIS kit play it" (ids, order, time) and answers every problem at once, one line each: a
// sketch written against a kit that lost a card should hear about all four beats, not one a run.

import { readFile } from "node:fs/promises";

import { isRepId, kitFile, sketchFile } from "./paths.ts";
import { CAMS, RepError, SKETCH_FORMATS, SKETCH_STATES, TONE_WAVES, type Beat, type Cam, type CastMember, type Kit, type Mark, type Sketch, type StageSet, type Voice } from "./types.ts";

/** A sketch runs 3 s to 180 s: under three there is no room for a cold open and a button, 180 is a Short's ceiling. */
export const SKETCH_MIN_S = 3;
export const SKETCH_MAX_S = 180;

/** A plate is a file name inside its set's folder: no slash, so a kit cannot point a plate outside the kit. */
const PLATE_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}\.(png|jpe?g|webp)$/i;

type Rec = Record<string, unknown>;

const bad = (field: string, want: string): never => {
  throw new RepError(`${field} ${want}.`);
};
function rec(x: unknown, field: string): Rec {
  if (typeof x !== "object" || x === null || Array.isArray(x)) bad(field, "is not an object");
  return x as Rec;
}
function arr(x: unknown, field: string): readonly unknown[] {
  if (!Array.isArray(x)) bad(field, "is not a list");
  return x as readonly unknown[];
}
function str(x: unknown, field: string): string {
  if (typeof x !== "string" || x.trim() === "") bad(field, x === undefined ? "is missing" : "is not a non-empty string");
  return x as string;
}
function idOf(x: unknown, field: string): string {
  const s = str(x, field);
  if (!isRepId(s)) bad(field, `"${s}" is not an id (letters, digits, - and _, 60 at most)`);
  return s;
}
function num(x: unknown, field: string): number {
  if (typeof x !== "number" || !Number.isFinite(x)) bad(field, x === undefined ? "is missing" : "is not a number");
  return x as number;
}
function oneOf<T extends string>(x: unknown, words: readonly T[], field: string): T {
  if (typeof x !== "string" || !(words as readonly string[]).includes(x)) bad(field, `is not one of ${words.join(", ")}`);
  return x as T;
}
function ids(x: unknown, field: string): readonly string[] {
  const out = arr(x, field).map((v, i) => idOf(v, `${field}[${i}]`));
  const twice = out.find((v, i) => out.indexOf(v) !== i);
  if (twice !== undefined) bad(field, `names "${twice}" twice`);
  return out;
}

function parseVoice(x: unknown, field: string): Voice {
  const o = rec(x, field);
  const baseHz = num(o["baseHz"], `${field}.baseHz`);
  if (baseHz <= 0) bad(`${field}.baseHz`, "is not above 0");
  return { baseHz, stepHz: num(o["stepHz"], `${field}.stepHz`), wave: oneOf(o["wave"], TONE_WAVES, `${field}.wave`) };
}
function parseCast(x: unknown, field: string): CastMember {
  const o = rec(x, field);
  return { id: idOf(o["id"], `${field}.id`), name: str(o["name"], `${field}.name`), voice: parseVoice(o["voice"], `${field}.voice`), cards: ids(o["cards"], `${field}.cards`) };
}
function parseMark(x: unknown, field: string): Mark {
  const o = rec(x, field);
  const scale = num(o["scale"], `${field}.scale`);
  if (scale <= 0) bad(`${field}.scale`, "is not above 0");
  return { id: idOf(o["id"], `${field}.id`), x: num(o["x"], `${field}.x`), y: num(o["y"], `${field}.y`), scale };
}
function parseSet(x: unknown, field: string): StageSet {
  const o = rec(x, field);
  const plates = arr(o["plates"], `${field}.plates`).map((p, i) => {
    const s = str(p, `${field}.plates[${i}]`);
    if (!PLATE_RE.test(s)) bad(`${field}.plates[${i}]`, `"${s}" is not a plate file name (plate-0.png)`);
    return s;
  });
  const marks = arr(o["marks"], `${field}.marks`).map((m, i) => parseMark(m, `${field}.marks[${i}]`));
  const twice = marks.find((m, i) => marks.findIndex((n) => n.id === m.id) !== i);
  if (twice !== undefined) bad(`${field}.marks`, `names "${twice.id}" twice`);
  return { id: idOf(o["id"], `${field}.id`), plates, marks };
}

/** A kit from unknown JSON; throws RepError naming the first field that is wrong. */
export function parseKit(x: unknown): Kit {
  const o = rec(x, "kit");
  const cast = arr(o["cast"], "kit.cast").map((c, i) => parseCast(c, `kit.cast[${i}]`));
  const sets = arr(o["sets"], "kit.sets").map((s, i) => parseSet(s, `kit.sets[${i}]`));
  const castTwice = cast.find((c, i) => cast.findIndex((d) => d.id === c.id) !== i);
  if (castTwice !== undefined) bad("kit.cast", `names "${castTwice.id}" twice`);
  const setTwice = sets.find((s, i) => sets.findIndex((d) => d.id === s.id) !== i);
  if (setTwice !== undefined) bad("kit.sets", `names "${setTwice.id}" twice`);
  const skins = ids(o["skins"], "kit.skins");
  // `house` is the kit's own art (paths.ts skinDir); a skin of that name would be two folders under one word.
  if (skins.includes("house")) bad("kit.skins", 'names "house", which is the kit itself');
  return { cast, sets, skins, beds: ids(o["beds"], "kit.beds"), hits: ids(o["hits"], "kit.hits") };
}

function parseBeat(x: unknown, field: string): Beat {
  const o = rec(x, field);
  const t = num(o["t"], `${field}.t`);
  if (t < 0) bad(`${field}.t`, "is before 0");
  const hold = o["hold"] === undefined ? undefined : num(o["hold"], `${field}.hold`);
  if (hold !== undefined && hold <= 0) bad(`${field}.hold`, "is not above 0 (a beat with no hold omits the key)");
  // The absent value is an omitted key (types.ts): `button: false` is a third state nobody reads.
  if (o["button"] !== undefined && o["button"] !== true) bad(`${field}.button`, "is not true (a beat that is not the button omits the key)");
  return {
    t,
    who: idOf(o["who"], `${field}.who`),
    card: idOf(o["card"], `${field}.card`),
    ...(o["at"] === undefined ? {} : { at: idOf(o["at"], `${field}.at`) }),
    ...(o["cam"] === undefined ? {} : { cam: oneOf<Cam>(o["cam"], CAMS, `${field}.cam`) }),
    ...(o["say"] === undefined ? {} : { say: str(o["say"], `${field}.say`) }),
    ...(o["hit"] === undefined ? {} : { hit: idOf(o["hit"], `${field}.hit`) }),
    ...(hold === undefined ? {} : { hold }),
    ...(o["button"] === true ? { button: true as const } : {}),
  };
}

/** A sketch from unknown JSON; throws RepError naming the first field that is wrong. */
export function parseSketch(x: unknown): Sketch {
  const o = rec(x, "sketch");
  const id = idOf(o["id"], "id");
  const pitch = rec(o["pitch"], "pitch");
  const seconds = num(o["seconds"], "seconds");
  if (seconds <= 0) bad("seconds", "is not above 0");
  const law = o["law"] === undefined ? undefined : num(o["law"], "law");
  if (law !== undefined && (!Number.isInteger(law) || law < 1)) bad("law", "is not a whole number from 1");
  const turns = o["newTurns"] === undefined ? undefined : rec(o["newTurns"], "newTurns");
  const beats = arr(o["beats"], "beats").map((b, i) => parseBeat(b, `beats[${i}]`));
  if (beats.length === 0) bad("beats", "is empty");
  return {
    id,
    format: oneOf(o["format"], SKETCH_FORMATS, "format"),
    state: oneOf(o["state"], SKETCH_STATES, "state"),
    engine: str(o["engine"], "engine"),
    ...(law === undefined ? {} : { law }),
    set: idOf(o["set"], "set"),
    skin: idOf(o["skin"], "skin"),
    ...(o["bed"] === undefined ? {} : { bed: idOf(o["bed"], "bed") }),
    pitch: { coldOpen: str(pitch["coldOpen"], "pitch.coldOpen"), button: str(pitch["button"], "pitch.button") },
    beats,
    seconds,
    ...(turns === undefined ? {} : { newTurns: { used: num(turns["used"], "newTurns.used"), cap: num(turns["cap"], "newTurns.cap") } }),
  };
}

async function readJson(file: string, noun: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") throw new RepError(`There is no ${noun} at ${file}.`);
    throw e;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (e) {
    throw new RepError(`${file} is not JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** `kit/kit.json`, checked. */
export async function readKit(): Promise<Kit> {
  return parseKit(await readJson(kitFile(), "kit"));
}

/** `sketches/<id>/sketch.json`, parsed. */
export async function readSketch(id: string): Promise<Sketch> {
  const file = sketchFile(id);
  const sketch = parseSketch(await readJson(file, "sketch"));
  // The folder is the address every other verb uses (animatic.mp4, gates.json, the verdict doc id).
  if (sketch.id !== id) throw new RepError(`${file} says its id is "${sketch.id}", and it lives in "${id}".`);
  return sketch;
}

/** Every id the sketch names that the kit does not hold, and every beat out of order or out of time. Empty = clean. */
export function lintSketch(sketch: Sketch, kit: Kit): readonly string[] {
  const out: string[] = [];
  const set = kit.sets.find((s) => s.id === sketch.set);
  if (set === undefined) out.push(`set "${sketch.set}" is not in the kit (sets: ${kit.sets.map((s) => s.id).join(", ") || "none"}).`);
  if (sketch.skin !== "house" && !kit.skins.includes(sketch.skin)) out.push(`skin "${sketch.skin}" is not in the kit (skins: ${["house", ...kit.skins].join(", ")}).`);
  if (sketch.bed !== undefined && !kit.beds.includes(sketch.bed)) out.push(`bed "${sketch.bed}" is not on the shelf.`);
  if (sketch.seconds < SKETCH_MIN_S || sketch.seconds > SKETCH_MAX_S) out.push(`seconds is ${sketch.seconds}; a sketch runs ${SKETCH_MIN_S} to ${SKETCH_MAX_S} s.`);

  const seen = new Set<string>();
  sketch.beats.forEach((b, i) => {
    const at = `beat ${i} (t ${b.t})`;
    const member = kit.cast.find((c) => c.id === b.who);
    if (member === undefined) out.push(`${at}: cast "${b.who}" is not in the kit (cast: ${kit.cast.map((c) => c.id).join(", ") || "none"}).`);
    else if (!member.cards.includes(b.card)) out.push(`${at}: "${b.who}" has no card "${b.card}" (cards: ${member.cards.join(", ") || "none"}).`);
    if (b.at !== undefined && set !== undefined && !set.marks.some((m) => m.id === b.at)) out.push(`${at}: set "${set.id}" has no mark "${b.at}" (marks: ${set.marks.map((m) => m.id).join(", ") || "none"}).`);
    if (b.hit !== undefined && !kit.hits.includes(b.hit)) out.push(`${at}: hit "${b.hit}" is not on the shelf.`);
    // Two cast members may move on the same instant; the SAME member twice on one instant has no "current card".
    const prev = sketch.beats[i - 1];
    if (prev !== undefined && b.t < prev.t) out.push(`${at}: comes after beat ${i - 1} (t ${prev.t}); beats ascend in t.`);
    if (sketch.beats.some((p, j) => j < i && p.who === b.who && p.t === b.t)) out.push(`${at}: "${b.who}" already has a beat at t ${b.t}.`);
    if (b.t >= sketch.seconds) out.push(`${at}: is at or past the sketch's ${sketch.seconds} s.`);
    if (!seen.has(b.who)) {
      seen.add(b.who);
      if (b.at === undefined) out.push(`${at}: the first beat of "${b.who}" names no mark (at).`);
    }
  });

  const buttons = sketch.beats.filter((b) => b.button === true).length;
  if (buttons !== 1) out.push(`${buttons} button beats; a sketch has exactly one.`);
  return out;
}
