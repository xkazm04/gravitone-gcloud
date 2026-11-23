import "server-only";

import { z } from "zod";

import { AUDIO_MASTER_EVENTS, type AudioMasterKept } from "@gt/domain/audio.master";
import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { releaseIdSchema } from "@gt/domain/release.schema";
import { append } from "@gt/kernel/events";

import { kernel } from "../../../../../lib/kernelStore.ts";
import { launchMaster } from "../../../../../lib/producers/audioMaster.ts";
import { readRelease, swapReleaseTrack } from "../../../../../lib/release/store.ts";
import { isArchived } from "../../../../../lib/sound/archive.ts";
import { readTakes, soundFailure } from "../../../../../lib/sound/store.ts";
import { archiveTrack, restoreTrack } from "../../../../../lib/sound/trackFacts.ts";

// THE MASTER STAGE'S ACTS, BODIES (spark audio-compose-unify S2): what ./acts.ts's Server Actions run once the action
// core resolved who and held the input to the doors below. Pure over the actor, so a test runs them without a request.
//
//   run   the take must be a music take with its audio here and not itself a master; one audio-master job is queued
//         (lib/producers/audioMaster.ts launchMaster), or the take's open one is answered.
//   keep  "master": the version stays the stack head (restored if a person had archived it); "original": the version
//         is archived (lib/sound/trackFacts.ts archiveTrack - files and record kept, restorable; not a verdict). Either
//         way one `audio.master.kept` event about the source records the choice the stage reads back.
//   swap  a release's track moved from the source to its kept master (lib/release/store.ts swapReleaseTrack).

const takeId = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const token = z.string().min(8).max(500).optional();

export const runInput = z.strictObject({ takeId, token });
export const keepInput = z.strictObject({ sourceId: takeId, masterId: takeId, choice: z.enum(["master", "original"]), token });
export const swapInput = z.strictObject({ release: releaseIdSchema, from: takeId, to: takeId, token });

export async function runBody(i: z.output<typeof runInput>, by: Actor): Promise<Result<{ readonly runId: string }>> {
  try {
    const t = (await readTakes()).takes.find((x) => x.id === i.takeId);
    if (t === undefined) return err("not-found", `no take ${i.takeId}`);
    if (t.kind !== "music") return err("refused", `take ${t.id} is ${t.kind}; a master is made of a music take`);
    if (t.file === null) return err("refused", `take ${t.id} has no audio file to master`);
    if (t.origin === "master") return err("refused", `take ${t.id} is itself a master; master its source instead`);
  } catch (e) {
    return soundFailure(e);
  }
  const k = kernel();
  if (!k.ok) return k;
  const l = launchMaster(k.value.store, i.takeId, { actor: by });
  return l.ok ? ok({ runId: l.value.jobId }) : l;
}

export async function keepBody(i: z.output<typeof keepInput>, by: Actor): Promise<Result<{ readonly keptId: string }>> {
  let archived: boolean;
  try {
    const m = (await readTakes()).takes.find((x) => x.id === i.masterId);
    if (m === undefined) return err("not-found", `no take ${i.masterId}`);
    if (m.parentId !== i.sourceId || m.origin !== "master") return err("refused", `take ${i.masterId} is not a master of ${i.sourceId}`);
    archived = isArchived(m);
  } catch (e) {
    return soundFailure(e);
  }
  const ref = { store: "take", id: i.masterId } as const;
  if (i.choice === "original" && !archived) {
    const a = await archiveTrack(ref);
    if (!a.ok) return a;
  }
  if (i.choice === "master" && archived) {
    const r = await restoreTrack(ref);
    if (!r.ok) return r;
  }
  const k = kernel();
  if (!k.ok) return k;
  const data: AudioMasterKept = { takeId: i.sourceId, masterId: i.masterId, choice: i.choice };
  const w = k.value.store.tx((t) => append(t, { actor: by, type: AUDIO_MASTER_EVENTS.kept, subject: { kind: "take", id: i.sourceId }, data: { ...data } }));
  if (!w.ok) return w;
  return ok({ keptId: i.choice === "master" ? i.masterId : i.sourceId });
}

export async function swapBody(i: z.output<typeof swapInput>, by: Actor): Promise<Result<{ readonly release: string; readonly stale: boolean }>> {
  const r = await readRelease(i.release);
  if (!r.ok) return r;
  const w = await swapReleaseTrack({ id: i.release, version: r.value.version, from: i.from, to: i.to, by });
  return w.ok ? ok({ release: i.release, stale: w.value.stale }) : w;
}
