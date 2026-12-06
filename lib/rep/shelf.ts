// THE SHELF - the recorded sounds a sketch may place by id: `kit/shelf/shelf.json` beside `hits/` and `beds/`
// (spark robot-repertory WP2).
//
// WHY A SHELF AND NOT A MODEL: the owner named model-made sound the studio's weakest part, so an effect here is
// a RECORDING of a real thing (a servo, a clank, a relay) with a page that says who made it and under what
// licence. A SOUND WITH NO SOURCE AND NO LICENCE IS NOT ON THE SHELF: `addSound` refuses it, because a Short
// that goes public carries every sound's licence with it and "found it somewhere" cannot be published.
//
// Every sound is stored as 48 kHz 16-bit WAV (one or two channels, as recorded). A HIT is trimmed of the
// silence before and after it (below -50 dB), so a hit placed at a beat's `t` LANDS at `t`. A bed is kept whole.
// The record carries what was measured of the stored file: its loudness, its true peak, its length.
//
// A HIT'S LOUDNESS is metered with 0.4 s of silence appended: the R128 meter gates in 400 ms blocks and a
// 90 ms click alone fills none (measured: it reads as silence). So a hit's `lufs` is its loudness inside the
// meter's shortest window - shorter sounds read quieter, as they are heard - and is comparable between hits,
// not with a bed's.

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { ffmpeg, measureLoudness, MIX_RATE, secondsOf } from "./mix.ts";
import { isRepId, shelfDir, shelfFile } from "./paths.ts";
import { RepError, SHELF_KINDS, type ShelfEntry, type ShelfKind } from "./types.ts";

/** Below this a hit's head and tail are silence and are cut. */
const TRIM_DB = -50;
const HIT_METER_PAD_S = 0.4;

const isEntry = (x: unknown): x is ShelfEntry => {
  if (typeof x !== "object" || x === null) return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e["id"] === "string" &&
    typeof e["file"] === "string" &&
    (SHELF_KINDS as readonly unknown[]).includes(e["kind"]) &&
    typeof e["source"] === "string" &&
    typeof e["licence"] === "string" &&
    typeof e["lufs"] === "number" &&
    typeof e["peakDb"] === "number" &&
    typeof e["seconds"] === "number"
  );
};

export async function readShelf(): Promise<readonly ShelfEntry[]> {
  let text: string;
  try {
    text = await readFile(shelfFile(), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new RepError(`${shelfFile()} is not JSON.`);
  }
  if (!Array.isArray(doc)) throw new RepError(`${shelfFile()} is not a list of sounds.`);
  return doc.map((x, k) => {
    if (!isEntry(x)) throw new RepError(`${shelfFile()}: sound ${String(k)} is missing a field of the shelf record.`);
    return x;
  });
}

/** shelf.json written whole: a temp file beside it, then a rename, so a reader never meets half a list. */
async function writeShelf(shelf: readonly ShelfEntry[]): Promise<void> {
  const file = shelfFile();
  const tmp = `${file}.${String(process.pid)}.tmp`;
  await writeFile(tmp, `${JSON.stringify(shelf, null, 2)}\n`, "utf8");
  await rename(tmp, file);
}

const folderOf = (kind: ShelfKind): string => (kind === "bed" ? "beds" : "hits");

/** Copies `from` onto the shelf as a 48 kHz WAV, measures it, records it. Refuses a sound with no source or licence. */
export async function addSound(o: { readonly id: string; readonly from: string; readonly kind: ShelfKind; readonly source: string; readonly licence: string }): Promise<ShelfEntry> {
  if (!isRepId(o.id)) throw new RepError(`"${o.id}" is not a sound id.`);
  if (!(SHELF_KINDS as readonly string[]).includes(o.kind)) throw new RepError(`${o.id}: a sound is one of ${SHELF_KINDS.join(", ")}, not "${String(o.kind)}".`);
  const source = o.source.trim();
  const licence = o.licence.trim();
  if (source === "") throw new RepError(`${o.id} has no source: a sound with no source is not on the shelf.`);
  if (licence === "") throw new RepError(`${o.id} has no licence: a sound with no licence is not on the shelf.`);
  const shelf = await readShelf();
  if (shelf.some((e) => e.id === o.id)) throw new RepError(`${o.id} is already on the shelf.`);

  const rel = `${folderOf(o.kind)}/${o.id}.wav`;
  const file = path.join(shelfDir(), folderOf(o.kind), `${o.id}.wav`);
  await mkdir(path.dirname(file), { recursive: true });
  // Trim the head, reverse, trim what is now the head, reverse back: silenceremove's own tail mode also eats
  // quiet passages in the middle of a sound.
  const cut = `silenceremove=start_periods=1:start_threshold=${String(TRIM_DB)}dB:detection=peak`;
  const chain = o.kind === "hit" ? `${cut},areverse,${cut},areverse` : "anull";
  try {
    await ffmpeg(["-i", o.from, "-vn", "-map", "0:a:0", "-af", `aresample=${String(MIX_RATE)},aformat=channel_layouts=mono|stereo,${chain}`, "-ar", String(MIX_RATE), "-c:a", "pcm_s16le", file]);
    const seconds = await secondsOf(file).catch(() => {
      throw new RepError(`${o.id}: nothing of ${o.from} is above ${String(TRIM_DB)} dB; there is no sound to shelve.`);
    });
    const m = await measureLoudness(file, o.kind === "hit" ? HIT_METER_PAD_S : 0);
    if (m.silent) throw new RepError(`${o.id}: ${o.from} measures as silence; there is no sound to shelve.`);
    const entry: ShelfEntry = { id: o.id, file: rel, kind: o.kind, source, licence, lufs: m.lufs, peakDb: m.peakDb, seconds: Math.round(seconds * 1000) / 1000 };
    // Read again just before the write: a second `shelf add` that ran while this one was converting keeps its line.
    const now = await readShelf();
    if (now.some((e) => e.id === o.id)) throw new RepError(`${o.id} is already on the shelf.`);
    await writeShelf([...now, entry]);
    return entry;
  } catch (e) {
    const listed = (await readShelf().catch(() => [] as readonly ShelfEntry[])).some((x) => x.id === o.id && x.file === rel); // drop: an unreadable shelf lists nothing, and the original failure is rethrown below
    if (!listed) await rm(file, { force: true });
    throw e;
  }
}

/** Takes a sound off the shelf, file and record. Answers whether it was there. */
export async function removeSound(id: string): Promise<boolean> {
  const shelf = await readShelf();
  const entry = shelf.find((e) => e.id === id);
  if (entry === undefined) return false;
  await writeShelf(shelf.filter((e) => e.id !== id));
  await rm(path.join(shelfDir(), entry.file), { force: true });
  return true;
}

/** The stored file of a shelf sound, absolute. */
export const shelfSoundFile = (entry: ShelfEntry): string => path.join(shelfDir(), entry.file);
