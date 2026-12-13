// A /SCOUT PRODUCTION READY FOR ITS MIX (spark audio-control WP3), shared by tests/next-server/mcp-mix.test.ts and
// production-mix-lane.test.ts: a production walked to `cutting` by the kernel's own acts (as production-cut.test.ts walks
// it) - a proven take, one role cast on a stored voice job's line, the dub route under no music - one sound-store effect
// with its file, and a first cut that assembled and waits on the Board. No ffmpeg, no vendor; the caller's store is a temp.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Result } from "@gt/domain/errors";
import type { ProductionId } from "@gt/domain/production";
import { blobStore, type BlobRef } from "@gt/kernel/blob";
import { createCastCharacterIn } from "@gt/kernel/characters/store";
import { DRY } from "@gt/kernel/dryrun";
import { enqueueIn } from "@gt/kernel/job";
import { decideAudioIn, landCutIn, openCutIn } from "@gt/kernel/productions/audio";
import { saveRolesIn } from "@gt/kernel/productions/cast";
import { appendTake, markTakeProven, moveProductionIn, readProduction, settleTake, startProductionIn } from "@gt/kernel/productions/store";
import type { Store } from "@gt/kernel/store";

import { blobRootOf } from "../../lib/kernelProcess.ts";
import { silentWav } from "../../lib/producers/voice.ts";

const OP = { kind: "operator", id: "op" } as const;
export const SFX_TAKE = "st-0a1b2c3d4e";

function must<T>(r: Result<T>): T {
  if (!r.ok) throw r.error;
  return r.value;
}

const served = (ref: BlobRef): string => `/api/blob/${ref.sha256}?type=${encodeURIComponent(ref.mime)}`;

/** A production at `cutting`: a proven take, one role cast on a stored voice job's line, the dub route under no music. */
export async function atCutting(s: Store, ref = "o-mix"): Promise<{ id: ProductionId; roleId: string; takeId: string; video: BlobRef }> {
  const put = async (bytes: Uint8Array, mime: string): Promise<BlobRef> => must(await blobStore(blobRootOf(s)).put(bytes, mime));
  const still = await put(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9]), "image/png");
  const video = await put(new Uint8Array([0, 0, 0, 0x18, 0x66, 9]), "video/mp4");
  const voice = await put(new Uint8Array(silentWav(1)), "audio/wav");
  const board = { logline: "a courier carries a mark", aspect: "16:9" as const, panels: [{ id: "panel-1", beat: "the mark", prompt: "a sealed letter", still }] };
  const p = must(s.tx((t) => startProductionIn(t, { source: { kind: "outline", ref }, title: "Sigil Run", board }, OP)));
  const id = p.id as ProductionId;
  let takeId = "";
  const voiceJob = `job:voices:${ref}`;
  must(
    s.tx((t) => {
      const take = appendTake(t, id, { kind: "hero", beats: ["the mark"], frames: ["panel-1"], prompt: "motion", seed: 1, engine: "fake", jobId: "job:fake:1", dry: false }, OP).take;
      settleTake(t, id, take.id, { state: "ready", video: served(video), durationS: 5, gpuSeconds: 1 }, OP);
      markTakeProven(t, id, take.id, OP);
      takeId = take.id;
      moveProductionIn(t, id, "casting", OP);
      saveRolesIn(t, id, [{ name: "Courier", brief: "quiet, quick", auditionScript: "I carry what I am given and I do not read it, not once, not even when the seal is broken." }], OP);
      const role = readProduction(t, id)?.roles[0];
      if (role === undefined) throw new Error("no role");
      const character = createCastCharacterIn(t, { card: { name: "C", look: "hooded", personality: "quiet", age: 30 }, images: [{ role: "portrait", blob: still }] }, OP);
      t.run("UPDATE productions SET roles = ?, stage = 'audio' WHERE id = ?", JSON.stringify([{ ...role, cast: { characterId: character.id, voiceId: "vendor-1", roundId: "round-1", pickedAt: t.at, pickedBy: "op" } }]), id);
      t.run("INSERT INTO cast_rounds (production_id, id, role_id, n, at, voice_job_id, pick_voice) VALUES (?, 'round-1', ?, 1, ?, ?, 'voice-1')", id, role.id, t.at, voiceJob);
      enqueueIn(t, { id: voiceJob, of: { kind: "run", id: "x" }, producer: "production-voices", lane: "cloud.elevenlabs", mode: DRY }, OP);
      t.run("INSERT INTO job_outputs (job_id, step, output, fence, at) VALUES (?, 'level:1', ?, 1, ?)", voiceJob, JSON.stringify({ i: 1, blob: voice, lufs: -18 }), t.at);
    }),
  );
  must(s.tx((t) => decideAudioIn(t, id, { voice: "dub", music: "none" }, OP)));
  must(s.tx((t) => moveProductionIn(t, id, "cutting", OP)));
  return { id, roleId: must(s.read((r) => readProduction(r, id)))?.roles[0]?.id ?? "", takeId, video };
}

/** A first cut that assembled and waits on the Board: its job's assemble output is the picture a remix re-lays. */
export function landBaseCut(s: Store, id: ProductionId, takeId: string, video: BlobRef): void {
  const jobId = `job:cut:base:${id}`;
  must(
    s.tx((t) => {
      enqueueIn(t, { id: jobId, of: { kind: "run", id: "x" }, producer: "production-cut", lane: "box.render", mode: DRY }, OP);
      t.run("INSERT INTO job_outputs (job_id, step, output, fence, at) VALUES (?, 'assemble', ?, 1, ?)", jobId, JSON.stringify({ blob: video, durationS: 5 }), t.at);
      const cut = openCutIn(t, id, { format: "trailer", takes: [takeId], receipt: "rcpt-base", jobId, dry: false }, OP);
      landCutIn(t, id, cut.id, { state: "on-board", video: served(video), packetId: `pkt:production:${id}`, durationS: 5 }, OP);
    }),
  );
}

/** One kept sound-store effect with its file (the sound store's own JSON shape), under `dir` (SOUND_STORE_DIR). */
export function seedEffect(dir: string): void {
  mkdirSync(path.join(dir, "takes"), { recursive: true });
  writeFileSync(path.join(dir, "takes", `${SFX_TAKE}.wav`), new Uint8Array(silentWav(1)));
  const take = {
    id: SFX_TAKE, kind: "sfx", title: "door slam", provider: "elevenlabs", op: "generate", origin: "operator", technique: [], prompt: "heavy wooden door slams, stone hall", negative: null,
    terms: { genre: [], mood: [], instrument: [], sfxCategory: null }, tempoBpm: null, key: null, durationS: 1, loop: null, file: { path: `takes/${SFX_TAKE}.wav`, mime: "audio/wav", bytes: 1000 },
    peaks: null, measured: null, ratings: {}, verdict: "kept", reasons: [], note: null, stage: null, group: null, label: null, parentId: null, huntId: null, nodeId: null, songId: null, plan: null,
    createdAt: "2026-12-13T09:00:00.000Z",
  };
  writeFileSync(path.join(dir, "takes.json"), JSON.stringify({ version: 1, takes: [take] }));
}
