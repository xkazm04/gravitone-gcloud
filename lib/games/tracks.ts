import { readFile } from "node:fs/promises";

import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import type { Game, Screen } from "@gt/domain/game";
import { NO_MUSIC, type Track, type TrackKind } from "@gt/domain/gameStaging";
import { blobStore } from "@gt/kernel/blob";

import { blobRootOf, kernel } from "../kernelProcess.ts";
import { isArchived } from "../sound/archive.ts";
import { filePathAbs, soundFailure } from "../sound/store.ts";
import { getTake } from "../sound/takes.ts";
import type { SoundTake } from "../sound/types.ts";
import { mutateGame, type MutateOptions, type Saved } from "./store.ts";

// THE GAME'S SOUND (spark game-engine WP-C): a track is a COPY of a take the owner kept on the audio desk - its bytes in the
// blob store beside the pictures and voices, so an export or another device can carry them, and a take deleted or
// archived later leaves the game playing. Nothing is generated here and nothing spends.
//
// OWNER ACTS ONLY: the agent names a track a game already holds (its `write`), it never brings one in or takes one out, so
// neither is on the MCP door. The copy is made before the game's lock is taken; a refusal after it leaves a blob no game
// names, as a refused landing does (./land.ts).

export type TrackInput = {
  readonly takeId: string;
  /** How the game plays it, whatever desk the take came from: an ambience kept as an effect may be a place's `music`. */
  readonly kind: TrackKind;
  readonly name: string;
  readonly loopFrom?: number;
  readonly loopTo?: number;
  readonly gainDb?: number;
};

/** The take, when it is one the owner kept and still holds. */
async function keptTake(id: string): Promise<Result<SoundTake>> {
  let t: SoundTake;
  try {
    t = await getTake(id);
  } catch (e) {
    return soundFailure(e);
  }
  const named = `\`${t.label ?? t.title}\` (${t.id})`;
  if (t.verdict !== "kept") return err("refused", `${named} is ${t.verdict}; a game carries kept takes only`);
  if (isArchived(t)) return err("refused", `${named} is archived; a game carries kept takes only`);
  return ok(t);
}

/** The take's bytes, copied into the blob store. */
async function copied(t: SoundTake): Promise<Result<string>> {
  if (t.file === null) return err("refused", `\`${t.label ?? t.title}\` (${t.id}) has no file`);
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(filePathAbs(t.file.path)));
  } catch (e) {
    return err("unavailable", `${t.id}: its file cannot be read: ${errorMessage(e)}`, { cause: e });
  }
  const k = kernel();
  if (!k.ok) return k;
  const put = await blobStore(blobRootOf(k.value.store)).put(bytes, t.file.mime);
  return put.ok ? ok(put.value.sha256) : put;
}

function loopRefusal(i: TrackInput, seconds: number): string | undefined {
  if (i.loopFrom === undefined && i.loopTo === undefined) return undefined;
  if (i.kind === "sfx") return "an effect plays once; only music has loop points";
  const from = i.loopFrom ?? 0;
  const to = i.loopTo ?? seconds;
  return from >= 0 && from < to && to <= seconds ? undefined : `a loop from ${from} s to ${to} s does not fit a take of ${seconds} s`;
}

/** An id from the name: `rain-on-slate`, then `rain-on-slate-2`. Never the word a screen uses for silence. */
function freeId(name: string, held: readonly Track[]): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 56).replace(/-+$/, "");
  const base = slug === "" || slug === NO_MUSIC ? "track" : slug;
  const taken = new Set(held.map((t) => t.id));
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** A kept take joins the game as a track. The same take twice in one kind is a conflict naming the track that holds it. */
export async function addTrack(slug: string, i: TrackInput, o: MutateOptions = {}): Promise<Result<Saved & { readonly id: string }>> {
  const t = await keptTake(i.takeId);
  if (!t.ok) return t;
  const seconds = t.value.measured?.durationS ?? t.value.durationS;
  if (seconds === null || seconds <= 0) return err("refused", `\`${t.value.label ?? t.value.title}\` (${t.value.id}) has no length, asked or measured`);
  const loop = loopRefusal(i, seconds);
  if (loop !== undefined) return err("invalid", loop);
  const sha = await copied(t.value);
  if (!sha.ok) return sha;
  let id = "";
  const w = await mutateGame(
    slug,
    (g): Result<Game> => {
      const held = g.tracks ?? [];
      const same = held.find((x) => x.takeId === i.takeId && x.kind === i.kind);
      if (same !== undefined) return err("conflict", `${slug} already carries ${i.takeId} as the ${i.kind} track ${same.id}`);
      id = freeId(i.name, held);
      const track: Track = {
        id,
        name: i.name,
        kind: i.kind,
        blobSha: sha.value,
        seconds,
        ...(i.loopFrom === undefined ? {} : { loopFrom: i.loopFrom }),
        ...(i.loopTo === undefined ? {} : { loopTo: i.loopTo }),
        ...(i.gainDb === undefined ? {} : { gainDb: i.gainDb }),
        takeId: i.takeId,
      };
      return ok({ ...g, tracks: [...held, track] });
    },
    o,
  );
  return w.ok ? ok({ ...w.value, id }) : w;
}

const onScreen = (s: Screen, id: string): readonly string[] => [
  ...(s.staging?.music === id ? [`${s.id} music`] : []),
  ...(s.staging?.sfx === id ? [`${s.id} sfx`] : []),
  ...s.lines.filter((l) => l.sfx === id).map((l) => `${s.id}/${l.id}`),
];

/** Everywhere a game names a track: its locations, screens and lines, and the screens of a proposal still open to keep. */
export function trackUses(g: Pick<Game, "locations" | "screens" | "proposals">, id: string): readonly string[] {
  return [
    ...g.locations.filter((l) => l.music === id).map((l) => `location ${l.id}`),
    ...g.screens.flatMap((s) => onScreen(s, id)),
    ...(g.proposals ?? []).filter((p) => p.kept === undefined).flatMap((p) => p.options.flatMap((ss, n) => ss.flatMap((s) => onScreen(s, id)).map((at) => `${p.id} option ${n + 1} ${at}`))),
  ];
}

/** The track leaves the game; refused while anything names it, saying where. Its blob stays. */
export function dropTrack(slug: string, trackId: string, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g): Result<Game> => {
      const held = g.tracks ?? [];
      if (!held.some((t) => t.id === trackId)) return err("not-found", `${slug} has no track ${trackId}`);
      const uses = trackUses(g, trackId);
      if (uses.length > 0) return err("refused", `${trackId} is still played by ${uses.join(", ")}`);
      const rest = held.filter((t) => t.id !== trackId);
      const { tracks: _t, ...bare } = g;
      return ok(rest.length === 0 ? bare : { ...bare, tracks: rest });
    },
    o,
  );
}
