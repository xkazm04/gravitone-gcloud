// A COVER'S RESULT AS A TAKE (spark audio-compose-unify S2): "Continue in Compose" on a cover files what the cover
// made into the sound store, so the studio's conversation, the Arrange board and a release can name it. Two results:
//
//   winner   the picked YuE2 render (winner.mp3): origin `cover`, provider `local`, the cover's own style as its prompt;
//   remix    the filed remix (a Suno take bought back, or one uploaded by hand): origin `cover`, provider `suno`,
//            parentId the winner's take when that was filed first (the stack Arrange draws), else none.
//
// MEASURED BEFORE FILED, as a Suno take is (../suno/measure.ts): the sidecar's `analyze` reads the file where the
// cover keeps it, and only an analysed file becomes a take - a release refuses a take with no measured length, so a
// take filed without one would only be refused later. A file that does not decode is refused in the decoder's words.
//
// IDEMPOTENT: a cover's winner is filed once (a picked cover cannot be picked again), and its remix once per remix
// file (a replaced remix is a new one). Continuing twice answers the take already filed - judged under the sound
// store's lock, so two presses cannot file two takes.
//
// The take's note carries the cover's rights as ./rights.ts computes them (the YuE2 weights' CC BY-NC licence, and an
// uncleared third-party source): the take has no rights field, and the note is what every reader of a take shows.
import { readFile } from "node:fs/promises";

import type { CoverRecord } from "@gt/domain/cover";
import { err, ok, type Result } from "@gt/domain/errors";

import { analyzeFile, type AudioAnalysis } from "../../audio/sidecar.ts";
import { readTakes, soundFailure, withStore } from "../store.ts";
import { measuredOf } from "../suno/facts.ts";
import { createTakeTx } from "../takes.ts";
import type { ShelfCover } from "../../release/draft.ts";
import type { SoundTake } from "../types.ts";
import { coverRights } from "./rights.ts";
import { coverFileAbs, readCover } from "./store.ts";

export const COVER_RESULTS = ["winner", "remix"] as const;
export type CoverResult = (typeof COVER_RESULTS)[number];

export type CoverTakeFiled = { readonly takeId: string; readonly created: boolean };

export type ContinueDeps = { readonly analyze: (file: string) => Promise<Result<AudioAnalysis>> };

const DEFAULT_DEPS: ContinueDeps = { analyze: (f) => analyzeFile(f) };

const slug = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "cover";

type Source = { readonly rel: string; readonly mime: string; readonly name: string; readonly provider: "local" | "suno"; readonly prompt: string };

/** What the cover holds for this result, or why it holds none - in the work's words. */
export function coverSource(c: CoverRecord, which: CoverResult): Result<Source> {
  if (c.state !== "picked" || c.exportFile === undefined) return err("refused", `cover ${c.id} is ${c.state}; a cover continues once its winner is picked`);
  if (which === "winner") {
    const n = c.takes.find((t) => t.seed === c.winnerSeed)?.n;
    return ok({ rel: c.exportFile, mime: "audio/mpeg", name: `${slug(c.title)}-cover-take${n ?? ""}.mp3`, provider: "local", prompt: c.style });
  }
  if (c.remix === undefined) return err("refused", `cover ${c.id} has no remix filed`);
  return ok({ rel: c.remix.file, mime: c.remix.mime, name: c.remix.name, provider: "suno", prompt: c.remix.style });
}

/** The take this cover's result was filed as, if it was: the winner by its provider, a remix by its file's name too. */
export function filedAs(takes: readonly SoundTake[], coverId: string, src: Pick<Source, "provider" | "name">): SoundTake | undefined {
  return takes.find((t) => t.coverId === coverId && t.origin === "cover" && t.provider === src.provider && (src.provider === "local" || t.fileName === src.name));
}

export async function fileCoverTake(id: string, which: CoverResult, d: ContinueDeps = DEFAULT_DEPS): Promise<Result<CoverTakeFiled>> {
  const c = await readCover(id);
  if (c === undefined) return err("not-found", `no cover ${id}`);
  const src = coverSource(c, which);
  if (!src.ok) return src;
  const s = src.value;
  try {
    const before = filedAs((await readTakes()).takes, c.id, s);
    if (before !== undefined) return ok({ takeId: before.id, created: false });
    const abs = coverFileAbs(c.id, s.rel);
    const analysis = await d.analyze(abs);
    if (!analysis.ok) return err(analysis.error.code, `${s.name} could not be measured: ${analysis.error.message}`);
    const a = analysis.value;
    const m = measuredOf(a);
    const bytes = new Uint8Array(await readFile(abs));
    return await withStore(async (tx) => {
      const held = (await tx.get("takes")).takes;
      const again = filedAs(held, c.id, s);
      if (again !== undefined) return ok({ takeId: again.id, created: false });
      const parent = which === "remix" ? filedAs(held, c.id, { provider: "local", name: "" }) : undefined;
      const meta: Partial<SoundTake> = {
        kind: "music",
        origin: "cover",
        provider: s.provider,
        coverId: c.id,
        title: c.title,
        prompt: s.prompt,
        fileName: s.name,
        durationS: a.durationS,
        note: coverRights(c.rights, c.holder, c.note).note,
        ...(parent !== undefined ? { parentId: parent.id } : {}),
        measured: {
          tempoBpm: m.bpm ?? null,
          key: m.key ?? null,
          energy: null,
          durationS: a.durationS > 0 ? a.durationS : null,
          lufs: m.lufs ?? null,
          truePeakDb: m.truePeakDb ?? null,
        },
      };
      const { take } = await createTakeTx(tx, meta, { bytes, mime: s.mime, name: s.name });
      // The lineage is what idempotency reads: held here even where the take door's own id check would drop it.
      if (take.coverId !== c.id) {
        take.coverId = c.id;
        tx.touch("takes");
      }
      return ok({ takeId: take.id, created: true });
    });
  } catch (e) {
    return soundFailure(e);
  }
}

/** A take filed from a cover, as a release seeds its rights (../../release/draft.ts coverTrackRights): the cover, and
 *  whether its source is a third party's, uncleared - read from the cover record, since the take holds no rights. A
 *  take not filed from a cover is undefined; a cover no longer on this server is named without the source's rights. */
export async function shelfCoverOf(t: Pick<SoundTake, "origin" | "coverId">): Promise<ShelfCover | undefined> {
  if (t.origin !== "cover" || t.coverId === undefined) return undefined;
  const c = await readCover(t.coverId);
  return c === undefined ? { coverId: t.coverId } : { coverId: t.coverId, thirdParty: c.rights === "third-party-uncleared" };
}
