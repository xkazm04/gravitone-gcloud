// A SKETCH'S SOUND, ASSEMBLED - the full mix onto the animatic, and the sound proof four ways
// (spark robot-repertory WP2).
//
// THE FOUR LAYERS: a bed (a shelf sound played whole from 0), captions (drawn in the picture, not heard), tone
// speech (lib/rep/tones.ts) and hits (shelf sounds placed at a beat's `t`). No model makes any of them.
//
// THE PROOF is the same sketch heard four ways, so the owner can say which layer earns its place:
//   bed                 the caption-less picture, the bed alone
//   bed-captions        the captioned picture, the bed alone
//   bed-captions-tones  the captioned picture, bed + tone speech
//   all                 the captioned picture, bed + tone speech + hits
// A sketch with NO bed has nothing to play in the first two: they carry silence, and the returned record says
// so (`note`, and `takes/takes.json` per take). No bed is invented to fill them.
//
// LEVELS BEFORE THE MIX. Shelf sounds come from many recordists at many levels, so each is placed by what was
// measured of it: a hit's peak is brought to HIT_PEAK_DB, a bed's loudness to BED_UNDER_DB under the tone
// speech's. The mix then takes the sum to -14 LUFS as one gain (lib/rep/mix.ts), which keeps these ratios.

import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { readKit, readSketch } from "../../lib/rep/kit.ts";
import { mixTracks, muxSound } from "../../lib/rep/mix.ts";
import { sketchDir, takesDir } from "../../lib/rep/paths.ts";
import { readShelf, shelfSoundFile } from "../../lib/rep/shelf.ts";
import { toneSpeech } from "../../lib/rep/tones.ts";
import { RepError, SOUND_TAKES, type Kit, type ShelfEntry, type Sketch, type SoundTake, type Track } from "../../lib/rep/types.ts";
import { shootSketch } from "./shoot.mts";

/** Tone speech peaks at -9 dBFS; a hit lands 3 dB over it, the loudest thing in a sketch. */
export const HIT_PEAK_DB = -6;
/** The bed sits about this far under the tone speech. */
export const BED_UNDER_DB = 8;
/** The loudness of a spoken line at its -9 dBFS peak, as the meter reads it (see tests/next-server/rep-sound.test.ts). */
export const TONE_LUFS = -18;

export type Layer = "bed" | "tones" | "hits";
const LAYERS: Readonly<Record<SoundTake, readonly Layer[]>> = {
  bed: ["bed"],
  "bed-captions": ["bed"],
  "bed-captions-tones": ["bed", "tones"],
  all: ["bed", "tones", "hits"],
};

/** What `rep mix` plays. The owner dropped tone speech on the sound proof (desk, 2026-12-06: "use ElevenLabs for
 *  voice lines"), so a mix is bed + hits and the tones are asked for by name (`--tones`). */
export const MIX_LAYERS: readonly Layer[] = ["bed", "hits"];

/** What a sound assembly reads. The CLI's are the real ones; a test hands in a sketch and a stand-in picture. */
export interface SoundDeps {
  readonly sketch: Sketch;
  readonly kit: Kit;
  readonly shelf: readonly ShelfEntry[];
  /** Draws the sketch silent to `out`; `captions: false` draws none. */
  readonly shoot: (o: { readonly sketch: string; readonly out: string; readonly captions: boolean }) => Promise<unknown>;
}

async function realDeps(sketchId: string): Promise<SoundDeps> {
  return { sketch: await readSketch(sketchId), kit: await readKit(), shelf: await readShelf(), shoot: (o) => shootSketch(o) };
}

const exists = (file: string): Promise<boolean> =>
  access(file).then(
    () => true,
    () => false,
  );

function onShelf(shelf: readonly ShelfEntry[], id: string, kind: "bed" | "hit", sketch: Sketch): ShelfEntry {
  const e = shelf.find((x) => x.id === id);
  if (e === undefined) throw new RepError(`${sketch.id} names the ${kind} "${id}", which is not on the shelf.`);
  if (e.kind !== kind) throw new RepError(`${sketch.id} names "${id}" as a ${kind}; the shelf holds it as a ${e.kind}.`);
  return e;
}

/** The placed tracks of the chosen layers. `tonesWav` is the sketch's tone speech already on disk. */
export function tracksOf(sketch: Sketch, shelf: readonly ShelfEntry[], tonesWav: string, layers: readonly Layer[]): readonly Track[] {
  const tracks: Track[] = [];
  if (layers.includes("bed") && sketch.bed !== undefined) {
    const bed = onShelf(shelf, sketch.bed, "bed", sketch);
    tracks.push({ file: shelfSoundFile(bed), startS: 0, gainDb: Math.round((TONE_LUFS - BED_UNDER_DB - bed.lufs) * 10) / 10 });
  }
  // A sketch nobody speaks in has no tone track: digital silence in the sum is nothing, and says so by absence.
  if (layers.includes("tones") && sketch.beats.some((b) => b.say !== undefined && b.say.trim() !== "")) tracks.push({ file: tonesWav, startS: 0 });
  if (layers.includes("hits")) {
    for (const beat of sketch.beats) {
      if (beat.hit === undefined) continue;
      const hit = onShelf(shelf, beat.hit, "hit", sketch);
      tracks.push({ file: shelfSoundFile(hit), startS: beat.t, gainDb: Math.round((HIT_PEAK_DB - hit.peakDb) * 10) / 10 });
    }
  }
  return tracks;
}

async function writeTones(deps: SoundDeps): Promise<string> {
  const dir = takesDir(deps.sketch.id);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "tones.wav");
  await writeFile(file, toneSpeech(deps.sketch, deps.kit));
  return file;
}

/** `mixSketch` over handed-in parts. */
export async function mixSketchWith(deps: SoundDeps, layers: readonly Layer[] = MIX_LAYERS): Promise<string> {
  const id = deps.sketch.id;
  const animatic = path.join(sketchDir(id), "animatic.mp4");
  if (!(await exists(animatic))) throw new RepError(`${id} has no animatic.mp4 to carry the mix; shoot it first.`);
  const tones = await writeTones(deps);
  const wav = path.join(takesDir(id), "mix.wav");
  await mixTracks(tracksOf(deps.sketch, deps.shelf, tones, layers), deps.sketch.seconds, wav);
  const out = path.join(sketchDir(id), "short.mp4");
  await muxSound(animatic, wav, out);
  return out;
}

export interface TakeRecord {
  readonly file: string;
  readonly layers: readonly Layer[];
  /** Present when the take was measured; a silent take has no loudness. */
  readonly lufs?: number;
  readonly peakDb?: number;
  readonly silent?: true;
}
export type Takes = Readonly<Record<SoundTake, string>> & { readonly note?: string };

/** `soundTakes` over handed-in parts. */
export async function soundTakesWith(deps: SoundDeps): Promise<Takes> {
  const id = deps.sketch.id;
  const dir = takesDir(id);
  await mkdir(dir, { recursive: true });
  // The caption-less picture is shot fresh every time: it exists only for this proof. The captioned one is
  // the sketch's animatic, shot now when there is none.
  const plain = path.join(dir, "plain.mp4");
  await deps.shoot({ sketch: id, out: plain, captions: false });
  const animatic = path.join(sketchDir(id), "animatic.mp4");
  if (!(await exists(animatic))) await deps.shoot({ sketch: id, out: animatic, captions: true });
  const tones = await writeTones(deps);

  const files = {} as Record<SoundTake, string>;
  const records = {} as Record<SoundTake, TakeRecord>;
  const silent: SoundTake[] = [];
  for (const take of SOUND_TAKES) {
    const wav = path.join(dir, `${take}.wav`);
    const m = await mixTracks(tracksOf(deps.sketch, deps.shelf, tones, LAYERS[take]), deps.sketch.seconds, wav);
    const file = path.join(dir, `${take}.mp4`);
    await muxSound(take === "bed" ? plain : animatic, wav, file);
    files[take] = file;
    records[take] = m.silent ? { file, layers: LAYERS[take], silent: true } : { file, layers: LAYERS[take], lufs: m.lufs, peakDb: m.peakDb };
    if (m.silent) silent.push(take);
  }
  await writeFile(path.join(dir, "takes.json"), `${JSON.stringify({ sketch: id, ...(deps.sketch.bed !== undefined ? { bed: deps.sketch.bed } : {}), takes: records }, null, 2)}\n`, "utf8");
  if (silent.length === 0) return files;
  const why = deps.sketch.bed === undefined ? `${id} names no bed` : "nothing in their layers sounds";
  return { ...files, note: `silent: ${silent.join(", ")} - ${why}` };
}

/** The sound proof: the sketch four ways, `sketches/<id>/takes/<take>.mp4`. */
export async function soundTakes(sketch: string): Promise<Takes> {
  return soundTakesWith(await realDeps(sketch));
}
/** The sketch's mix (bed and hits; tone speech with `tones`) muxed onto its animatic: `sketches/<id>/short.mp4`. */
export async function mixSketch(sketch: string, o: { readonly tones?: boolean } = {}): Promise<string> {
  return mixSketchWith(await realDeps(sketch), o.tones === true ? LAYERS.all : MIX_LAYERS);
}
