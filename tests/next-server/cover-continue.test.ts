// "CONTINUE IN COMPOSE" ON A COVER (spark audio-compose-unify S2, lib/sound/cover/continue.ts) over a temp sound store,
// with a stand-in for the sidecar's analyze (no python): the picked winner is filed once as a take (origin cover,
// provider local, coverId, the analysed length and loudness), the filed remix as a second (provider suno, parentId the
// winner's take), a second press answers the same take, a file that will not decode files nothing, and a cover not yet
// picked is refused in the work's words. The release draft seeds a cover take's licence CC BY-NC, so it warns, never
// blocks; an uncleared third-party source says so in the reference.
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-cover-continue-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { rmSync } from "node:fs";

import { err, ok, type Result } from "@gt/domain/errors";
import { releaseProblems } from "@gt/domain/release.problems";

import { continueCoverBody } from "../../app/(studio)/audio/_cover/actsCore.ts";
import { releaseOf, trackOf } from "../../lib/release/draft.ts";
import { shelfTakeOf } from "../../lib/release/shelf.ts";
import type { AudioAnalysis } from "../../lib/audio/sidecar.ts";
import { fileCoverTake, shelfCoverOf } from "../../lib/sound/cover/continue.ts";
import { createCover, mutateCover, writeCoverFile } from "../../lib/sound/cover/store.ts";
import { readSessionTakeFacts } from "../../lib/sound/suno/facts.ts";
import { readTakes } from "../../lib/sound/store.ts";

afterAll(() => rmSync(ROOT, { recursive: true, force: true }));

const MP3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 1]);

const analysis = (durationS: number): AudioAnalysis => ({
  durationS,
  analysisRate: 22_050,
  tempo: { bpm: 96, trackerBpm: 96, alt: [], beats: 120, method: "stand-in" },
  key: { name: "A minor", strength: 0.4, correlation: 0.7, runnerUp: { name: "C major", correlation: 0.6 }, method: "stand-in" },
  measure: { integratedLufs: -13.2, truePeakDb: -1.1, lra: 6, clippedSamples: 0, leadSilenceS: 0, tailSilenceS: 0, durationS },
});

function analyzer(durationS = 41.5) {
  const read: string[] = [];
  return { read, deps: { analyze: async (f: string): Promise<Result<AudioAnalysis>> => (read.push(f), ok(analysis(durationS))) } };
}

async function pickedCover(o: { readonly rights?: "own" | "third-party-uncleared"; readonly remix?: boolean; readonly state?: "picked" | "judging" } = {}) {
  const c = await createCover({ title: "Paper Lanterns", rights: o.rights ?? "own", source: { bytes: MP3, mime: "audio/mpeg", name: "lanterns.mp3", durationS: 200 } });
  await writeCoverFile(c.id, "winner.mp3", MP3);
  if (o.remix === true) await writeCoverFile(c.id, "remix.mp3", MP3);
  await mutateCover(c.id, (x) => ({
    ...x,
    state: o.state ?? "picked",
    style: "dusty folk, brushed snare",
    takes: [{ n: 2, seed: 9_020_114, state: "done", file: "takes/s9020114.flac", renderS: 60 }],
    winnerSeed: 9_020_114,
    ...(o.state === "judging" ? {} : { exportFile: "winner.mp3" }),
    ...(o.remix === true ? { remix: { file: "remix.mp3", mime: "audio/mpeg", name: "Paper Lanterns (suno 1).mp3", style: "warm indie pop", sunoClipId: "clip-1" } } : {}),
  }));
  return c;
}

describe("a picked cover continues as a take", () => {
  it("files the winner once: origin cover, provider local, its cover, measured, the rights in its note", async () => {
    const c = await pickedCover();
    const a = analyzer();
    const first = await fileCoverTake(c.id, "winner", a.deps);
    if (!first.ok) throw first.error;
    expect(first.value.created).toBe(true);
    expect(a.read).toHaveLength(1);
    const t = (await readTakes()).takes.find((x) => x.id === first.value.takeId);
    expect(t).toMatchObject({ kind: "music", origin: "cover", provider: "local", coverId: c.id, title: "Paper Lanterns", prompt: "dusty folk, brushed snare", fileName: "paper-lanterns-cover-take2.mp3", verdict: "unjudged", parentId: null });
    expect(t?.measured).toMatchObject({ durationS: 41.5, lufs: -13.2, truePeakDb: -1.1, tempoBpm: 96, key: "A minor" });
    expect(t?.note).toContain("CC BY-NC");
    // The agent's inbox and the thread read it as any take the store holds.
    const facts = await readSessionTakeFacts([first.value.takeId]);
    expect(facts.ok && facts.value[first.value.takeId]).toMatchObject({ takeId: first.value.takeId, durationS: 41.5 });

    const again = await fileCoverTake(c.id, "winner", a.deps);
    expect(again.ok && again.value).toEqual({ takeId: first.value.takeId, created: false });
    expect(a.read).toHaveLength(1);
    expect((await readTakes()).takes.filter((x) => x.coverId === c.id)).toHaveLength(1);
  });

  it("files the remix on the winner's take (provider suno), once per remix file", async () => {
    const c = await pickedCover({ remix: true });
    const a = analyzer(180);
    const winner = await fileCoverTake(c.id, "winner", a.deps);
    const remix = await fileCoverTake(c.id, "remix", a.deps);
    if (!winner.ok || !remix.ok) throw new Error("not filed");
    expect(remix.value.takeId).not.toBe(winner.value.takeId);
    const t = (await readTakes()).takes.find((x) => x.id === remix.value.takeId);
    expect(t).toMatchObject({ origin: "cover", provider: "suno", coverId: c.id, parentId: winner.value.takeId, fileName: "Paper Lanterns (suno 1).mp3", prompt: "warm indie pop" });
    const twice = await fileCoverTake(c.id, "remix", a.deps);
    expect(twice.ok && twice.value).toEqual({ takeId: remix.value.takeId, created: false });
  });

  it("a remix continued before its winner stands alone", async () => {
    const c = await pickedCover({ remix: true });
    const r = await fileCoverTake(c.id, "remix", analyzer().deps);
    if (!r.ok) throw r.error;
    expect((await readTakes()).takes.find((x) => x.id === r.value.takeId)?.parentId).toBeNull();
  });

  it("refuses a cover not yet picked, a remix that is not there, and files nothing for a file that does not decode", async () => {
    const judging = await pickedCover({ state: "judging" });
    const r1 = await fileCoverTake(judging.id, "winner", analyzer().deps);
    expect(!r1.ok && r1.error.message).toBe(`cover ${judging.id} is judging; a cover continues once its winner is picked`);
    const bare = await pickedCover();
    const r2 = await fileCoverTake(bare.id, "remix", analyzer().deps);
    expect(!r2.ok && r2.error.message).toBe(`cover ${bare.id} has no remix filed`);
    const r3 = await fileCoverTake(bare.id, "winner", { analyze: async () => err("invalid", "ffprobe: Invalid data found when processing input") });
    expect(!r3.ok && r3.error.message).toBe("paper-lanterns-cover-take2.mp3 could not be measured: ffprobe: Invalid data found when processing input");
    expect((await readTakes()).takes.filter((x) => x.coverId === bare.id)).toHaveLength(0);
    const r4 = await continueCoverBody({ id: "cov-000000000000", which: "winner" }, analyzer().deps);
    expect(!r4.ok && r4.error.code).toBe("not-found");
  });
});

describe("a cover take in a release", () => {
  it("is seeded CC BY-NC and YuE2: the review warns rights-nc-licence and refuses nothing for it", async () => {
    const c = await pickedCover({ rights: "third-party-uncleared" });
    const r = await fileCoverTake(c.id, "winner", analyzer().deps);
    if (!r.ok) throw r.error;
    const take = (await readTakes()).takes.find((x) => x.id === r.value.takeId);
    if (take === undefined) throw new Error("no take");
    const cover = await shelfCoverOf(take);
    expect(cover).toEqual({ coverId: c.id, thirdParty: true });
    const track = trackOf({ ...shelfTakeOf(take), ...(cover === undefined ? {} : { cover }) });
    expect(track.rights).toMatchObject({ licence: "cc-by-nc", vendor: "yue2", model: "YuE2", reference: `cover:${c.id} (third-party source, uncleared)` });
    const problems = releaseProblems(releaseOf("rel-000000000001", "", [{ ...shelfTakeOf(take), ...(cover === undefined ? {} : { cover }) }]));
    const rights = problems.filter((p) => p.code.startsWith("rights-"));
    expect(rights).toEqual([{ code: "rights-nc-licence", severity: "warn", at: "track:1" }]);
  });

  it("a take not filed from a cover keeps the unknown licence", async () => {
    expect(await shelfCoverOf({ origin: "suno-return" })).toBeUndefined();
    const t = trackOf({ takeId: "st-1", title: "x", durationS: 10, audioHref: null, provider: "local", label: null, lufs: null, truePeakDb: null });
    expect(t.rights.licence).toBe("unknown");
  });
});
