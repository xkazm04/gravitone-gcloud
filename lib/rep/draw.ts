// ONE IMAGE TURN, COUNTED - a pose card or a model sheet drawn on the operator's flat-rate image seat, and one
// line in `ledger/image-turns.jsonl` for every turn made, drawn or refused by the seat.
//
// THE PROMPT IS ASSEMBLED BY RULE, never written (registry: image-prompt-composition, identity split from state):
//   1. the cast member's identity block, VERBATIM from `kit/cast/<id>/chart.md` - what never varies;
//   2. the not-have line, VERBATIM from `kit/cast/<id>/not-have.txt`. Measured on the owner's films: "a robot
//      described by its paint and visor drew a man in armor with cloth trousers"; what held was wording the cast
//      by what it must not have (no human face, no skin, no clothes);
//   3. ONE state sentence, exactly as the caller gave it - what the figure is doing now;
//   4. the style sentence;
//   5. the card rules: one whole figure, nothing cropped, a flat key ground.
// Identity is never paraphrased and never reordered, so two cards of one cast member differ only in line 3.
//
// NO STORE. `drawCodex` (lib/imaging/local/codex.ts) IS the lowest call that draws: one `codex exec` spawn in a
// fresh empty workspace. The kernel lane a producer waits on (seat.text) lives above it, in lib/producers, and
// is not on this path - so a CLI draws without opening the store, and nothing here books a receipt: the seat is
// a quota, and the quota is what the ledger and the weekly cap count.

import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { drawCodex } from "../imaging/local/codex.ts";

import { KEY_COLOUR, keyCard } from "./key.ts";
import { cardFile, castDir, imageTurnsFile, setDir, skinDir } from "./paths.ts";
import { REP_HEIGHT, REP_WIDTH, RepError, type ImageTurn } from "./types.ts";

/** The image turns the week may use; REP_TURN_CAP overrides. */
export const TURN_CAP_DEFAULT = 300;

/** What draws. The real one is the seat; a test hands a fake and no turn is made. */
export type Drawer = (req: { readonly prompt: string; readonly aspect: "9:16" | "16:9"; readonly refs: readonly Uint8Array[] }) => Promise<{ readonly png: Uint8Array }>;
export type DrawDeps = { readonly draw?: Drawer; readonly now?: () => Date };

const seatDraw: Drawer = (req) => drawCodex(req);

/** The ISO-8601 week a moment falls in, in UTC: `2026-W49`. The week owns its Thursday's year. */
export function isoWeek(d: Date): string {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const week = Math.ceil(((day.getTime() - Date.UTC(day.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function turnCap(): number {
  const raw = process.env["REP_TURN_CAP"]?.trim();
  if (raw === undefined || raw === "") return TURN_CAP_DEFAULT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) throw new RepError(`REP_TURN_CAP is "${raw}", not a count of image turns.`);
  return n;
}

/** Every line of the ledger, oldest first. A line that does not read is refused, never skipped: a skipped line is
 *  a turn the cap forgot. */
export async function readAllTurns(): Promise<readonly ImageTurn[]> {
  let text: string;
  try {
    text = await readFile(imageTurnsFile(), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  const out: ImageTurn[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    if (line.trim() === "") continue;
    let t: Partial<ImageTurn>;
    try {
      t = JSON.parse(line) as Partial<ImageTurn>;
    } catch {
      throw new RepError(`line ${i + 1} of ${imageTurnsFile()} is not JSON.`);
    }
    if (typeof t.at !== "string" || Number.isNaN(Date.parse(t.at)) || typeof t.what !== "string" || typeof t.ok !== "boolean") throw new RepError(`line ${i + 1} of ${imageTurnsFile()} is not an image turn.`);
    out.push(t as ImageTurn);
  }
  return out;
}

/** THIS ISO WEEK's turns - the ones the cap counts, which is what `status` prints against it. */
export async function readTurns(): Promise<readonly ImageTurn[]> {
  const week = isoWeek(new Date());
  return (await readAllTurns()).filter((t) => isoWeek(new Date(t.at)) === week);
}

async function readText(file: string): Promise<string | undefined> {
  try {
    return (await readFile(file, "utf8")).replace(/^﻿/, "").trim();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
}

async function readBytes(file: string): Promise<Uint8Array | undefined> {
  try {
    return new Uint8Array(await readFile(file));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
}

const KEY_WORDS: Readonly<Record<string, string>> = { "#00ff00": "pure green", "#ff00ff": "pure magenta" };

/** What a cast member is, read off the kit: the two verbatim blocks, the skin's style and sheet, the key. */
async function castBrief(cast: string, skin: string, style: string | undefined, key: string | undefined) {
  const dir = castDir(cast);
  const chart = await readText(path.join(dir, "chart.md"));
  if (chart === undefined || chart === "") throw new RepError(`${cast} has no identity block: ${path.join(dir, "chart.md")} is missing or empty.`);
  const notHave = await readText(path.join(dir, "not-have.txt"));
  if (notHave === undefined || notHave === "") throw new RepError(`${cast} has no not-have line: ${path.join(dir, "not-have.txt")} is missing or empty.`);
  const look = style?.trim() || (await readText(path.join(skinDir(skin), "style.txt")));
  // A cast member whose own colours collide with green (green eyes, a green prop) says so once, in the kit.
  const ground = (key ?? (await readText(path.join(dir, "key.txt"))) ?? KEY_COLOUR).toLowerCase();
  return { chart, notHave, look: look === "" ? undefined : look, ground };
}

const SEAT_RULE = "Open no file on this machine other than the attached picture, if one is attached.";

/** The card prompt, by the rule in this file's header. Exported so the rule can be read off a string. */
export function cardPrompt(b: { readonly chart: string; readonly notHave: string; readonly state: string; readonly look?: string | undefined; readonly ground: string; readonly sheet: boolean }): string {
  const colour = KEY_WORDS[b.ground] === undefined ? b.ground : `${b.ground} ${KEY_WORDS[b.ground]}`;
  return [
    b.chart,
    b.notHave,
    b.state,
    ...(b.look === undefined ? [] : [b.look]),
    `One whole figure, head to feet, nothing cropped, centred, with clear ground on every side. The background is one flat ${colour}, edge to edge: no shadow, no floor, no gradient, no text, no second figure.${b.sheet ? " The attached picture is this figure's model sheet: the figure is that one." : ""} ${SEAT_RULE}`,
  ].join("\n\n");
}

async function underCap(now: Date): Promise<void> {
  const cap = turnCap();
  const week = isoWeek(now);
  const used = (await readAllTurns()).filter((t) => isoWeek(new Date(t.at)) === week).length;
  if (used >= cap) throw new RepError(`${used} of ${cap} image turns are used in ${week}: no turn is drawn past the cap.`);
}

/** One turn, timed and written to the ledger whether it drew or not. `after` files what was drawn. */
async function turn<T>(o: { readonly what: string; readonly skin: string; readonly sketch?: string | undefined; readonly now: () => Date; readonly draw: () => Promise<{ readonly png: Uint8Array }>; readonly after: (raw: Buffer) => Promise<T> }): Promise<T> {
  const at = o.now();
  const started = Date.now();
  let ok = false;
  try {
    let raw: Buffer;
    try {
      raw = Buffer.from((await o.draw()).png);
    } catch (e) {
      throw new RepError(`the image seat did not draw ${o.what}: ${e instanceof Error ? e.message : String(e)}`);
    }
    const out = await o.after(raw);
    ok = true;
    return out;
  } finally {
    const line: ImageTurn = { at: at.toISOString(), what: o.what, skin: o.skin, ...(o.sketch === undefined ? {} : { sketch: o.sketch }), ok, seconds: Math.round((Date.now() - started) / 100) / 10 };
    await mkdir(path.dirname(imageTurnsFile()), { recursive: true });
    await appendFile(imageTurnsFile(), `${JSON.stringify(line)}\n`);
  }
}

/** One pose card: the cast member's identity block verbatim, then `state` as its own sentence; keyed and filed. */
export async function drawCard(
  o: { readonly cast: string; readonly pose: string; readonly skin: string; readonly state: string; readonly style?: string; readonly sketch?: string; readonly key?: string },
  deps: DrawDeps = {},
): Promise<{ readonly file: string }> {
  const file = cardFile(o.skin, o.cast, o.pose);
  const state = o.state.trim();
  if (state === "") throw new RepError("a card needs its state: one sentence of what the figure is doing.");
  const b = await castBrief(o.cast, o.skin, o.style, o.key);
  const sheet = await readBytes(path.join(skinDir(o.skin), "cast", o.cast, "sheet.png"));
  const prompt = cardPrompt({ ...b, state, sheet: sheet !== undefined });
  const now = deps.now ?? (() => new Date());
  await underCap(now());
  const draw = deps.draw ?? seatDraw;
  return turn({
    what: `cast/${o.cast}/cards/${o.pose}`,
    skin: o.skin,
    sketch: o.sketch,
    now,
    draw: () => draw({ prompt, aspect: "9:16", refs: sheet === undefined ? [] : [sheet] }),
    after: async (raw) => {
      // The raw turn is kept even when keying refuses it: a cut-off figure is seen, not guessed at.
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(path.join(path.dirname(file), `${o.pose}.raw.png`), raw);
      const card = await keyCard(raw, { key: b.ground });
      await writeFile(file, card.png);
      return { file };
    },
  });
}

/** A cast member's model sheet for a skin: front, three-quarter and side, 16:9, not keyed. Every later card of
 *  that skin attaches it as its reference. */
export async function drawSheet(o: { readonly cast: string; readonly skin: string; readonly style?: string }, deps: DrawDeps = {}): Promise<{ readonly file: string }> {
  castDir(o.cast);
  const file = path.join(skinDir(o.skin), "cast", o.cast, "sheet.png");
  const b = await castBrief(o.cast, o.skin, o.style, undefined);
  const prompt = [
    b.chart,
    b.notHave,
    ...(b.look === undefined ? [] : [b.look]),
    `A model sheet of this one figure: three views side by side at the same height - front, three-quarter, side - each whole, head to feet, standing at rest, on one flat neutral light-grey ground. No text, no labels, no arrows, no other figure. ${SEAT_RULE}`,
  ].join("\n\n");
  const now = deps.now ?? (() => new Date());
  await underCap(now());
  const draw = deps.draw ?? seatDraw;
  return turn({
    what: `cast/${o.cast}/sheet`,
    skin: o.skin,
    now,
    draw: () => draw({ prompt, aspect: "16:9", refs: [] }),
    after: async (raw) => {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, raw);
      return { file };
    },
  });
}

/** A set's back plate: the place alone, no figure, read from `kit/sets/<set>/chart.md`; filed 1080x1920 as
 *  `plate-0.png` under the skin. One turn, counted like a card. */
export async function drawPlate(o: { readonly set: string; readonly skin: string; readonly style?: string }, deps: DrawDeps = {}): Promise<{ readonly file: string }> {
  const chart = await readText(path.join(setDir(o.set), "chart.md"));
  if (chart === undefined || chart === "") throw new RepError(`${o.set} has no description: ${path.join(setDir(o.set), "chart.md")} is missing or empty.`);
  const look = o.style?.trim() || (await readText(path.join(skinDir(o.skin), "style.txt")));
  const file = path.join(skinDir(o.skin), "sets", o.set, "plate-0.png");
  const prompt = [
    chart,
    ...(look === undefined || look === "" ? [] : [look]),
    `The place alone, seen straight on from standing height: no person, no robot, no figure of any kind, no text. The lower third of the picture is open, empty floor where figures will stand later. ${SEAT_RULE}`,
  ].join("\n\n");
  const now = deps.now ?? (() => new Date());
  await underCap(now());
  const draw = deps.draw ?? seatDraw;
  return turn({
    what: `sets/${o.set}/plate-0`,
    skin: o.skin,
    now,
    draw: () => draw({ prompt, aspect: "9:16", refs: [] }),
    after: async (raw) => {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, await sharp(raw).resize(REP_WIDTH, REP_HEIGHT, { fit: "cover" }).png().toBuffer());
      return { file };
    },
  });
}
