// A PRODUCTION'S VOICES BY SLATE (spark game-engine WP-V) - lib/producers/productionSlate.ts over a temp kernel: the text seat
// (a fake) names searches and writes the slate from what they answered, the round hears it beside its five faces, the
// owner marks and picks, and the cut finds the picked clip. The speech and design engines, ffmpeg, Codex and the eye are
// fakes. No seat, no vendor and no search is reached.

import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const DIRS = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-production-slate-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { ok, type Result } from "@gt/domain/errors";
import { castRoundSchema, type ProductionId } from "@gt/domain/production";
import type { LibraryVoice } from "@gt/domain/voiceSlate";
import { blobStore } from "@gt/kernel/blob";
import { runJob } from "@gt/kernel/job-run";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { roundsOf, saveRolesIn } from "@gt/kernel/productions/cast";
import { appendTake, markTakeProven, moveProductionIn, readProduction, settleTake, startProductionIn } from "@gt/kernel/productions/store";
import type { Store } from "@gt/kernel/store";

import type { Spawn } from "../../lib/foundry/scout/ingest.ts";
import { blobRootOf } from "../../lib/kernelProcess.ts";
import { castSpeechOf } from "../../lib/music/voiceDesign.ts";
import { effectsFor } from "../../lib/producers/extract.ts";
import { castRoundView, driveCast, markHeard, pickCast, recastRole, requestRound, saveRoles, type CastLaunchInput } from "../../lib/producers/productionCast.ts";
import { previewBlob } from "../../lib/producers/productionCut.ts";
import { markProductionVoice, productionSlate, requestSlate, requestSlateVoices } from "../../lib/producers/productionSlate.ts";
import type { SlateSeatEngines } from "../../lib/producers/productionSlateActs.ts";
import { productionVoicesProducer, type VoicesEngines } from "../../lib/producers/productionVoices.ts";
import { standIdea } from "../../lib/producers/scoutIdeaActs.ts";
import { silentWav } from "../../lib/producers/voice.ts";

const OP = { kind: "operator", id: "op" } as const;
const AT = "2026-12-08T10:00:00.000Z";
const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const says = (r: Result<unknown>): string => (r.ok ? "ok" : r.error.message);

let k: Kernel | undefined;
afterEach(() => k?.close());
afterAll(() => {
  delete process.env["ELEVENLABS_API_KEY"];
  rmSync(DIRS, { recursive: true, force: true });
});
process.env["ELEVENLABS_API_KEY"] = "test-key-not-a-real-one";
vi.stubGlobal("fetch", async () => {
  throw new Error("no test here reaches the network");
});

async function casting(): Promise<{ store: Store; id: ProductionId }> {
  const dir = mkdtempSync(path.join(DIRS, "w-"));
  k = must(openKernel(path.join(dir, "k.sqlite"), { snapshotDir: dir }));
  const store = k.store;
  const blob = must(await blobStore(blobRootOf(store)).put(new Uint8Array(standIdea(1)), "image/png"));
  const board = { logline: "A harbourmaster who was never paid in coin decides to collect.", aspect: "16:9" as const, panels: [{ id: "panel-1", beat: "the toll", prompt: "a toll gate at dusk", still: blob }] };
  const p = must(store.tx((t) => startProductionIn(t, { source: { kind: "outline", ref: "o-1" }, title: "The Toll", board }, OP)));
  must(
    store.tx((t) => {
      const take = appendTake(t, p.id, { kind: "hero", beats: ["the toll"], frames: ["panel-1"], prompt: "motion", seed: 1, engine: "fake", jobId: "job:fake:1", dry: false }, OP).take;
      settleTake(t, p.id, take.id, { state: "ready", video: "/v.mp4", durationS: 3, gpuSeconds: 1 }, OP);
      markTakeProven(t, p.id, take.id, OP);
      moveProductionIn(t, p.id, "casting", OP);
      saveRolesIn(t, p.id, [{ name: "Harbourmaster", brief: "an old harbourmaster, weathered, gravelly low voice" }], OP);
    }),
  );
  return { store, id: p.id as ProductionId };
}

const input = (mode: "dry" | "live"): CastLaunchInput => ({ mode, by: "op", actor: OP, dryOnly: false });
type Launched = Result<{ readonly kind: string; readonly receipt?: { readonly token: string }; readonly jobId?: string }>;
function confirmed(ask: (i: CastLaunchInput) => Launched, mode: "dry" | "live"): string {
  const token = must(ask(input(mode))).receipt?.token ?? "";
  return must(ask({ ...input(mode), token })).jobId ?? "not launched";
}

/* ── The fakes ────────────────────────────────────────────────────────────── */

const PLAIN = "The tide does not wait for me and it will not wait for you, so hear what I am owed before the light goes and the boats come home.";
const LINES = [{ register: "plain", text: PLAIN }, { register: "dry", text: "[dryly] Thirty years of fish." }, { register: "angry", text: "[angry] Coin. Today." }];
const voice = (voiceId: string, name: string): LibraryVoice => ({ voiceId, name, about: "as listed", noticeDays: 90 });
const SHELF = [voice("VoiceCormac0001", "Cormac"), voice("VoiceGideon0002", "Gideon"), voice("VoiceMarta00003", "Marta"), voice("VoiceOdile00004", "Odile")];
const lib = (i: number, axis: string) => ({ voiceId: SHELF[i]?.voiceId, axis, why: "fits" });
const DESIGNED = { description: "An old man with a soft Cornish accent, low and slow, gravel under the quiet words.", axis: "weight", why: "the far end" };
const FIRST = { brief: "An old man who is owed.", lines: LINES, candidates: [lib(0, "accent"), lib(1, "age"), lib(2, "gender"), DESIGNED] };

type Turn = { readonly kind: string; readonly concept: Readonly<Record<string, unknown>> };
function seat(turns: Turn[], slates: readonly unknown[]): SlateSeatEngines {
  let n = 0;
  return {
    seat: async (i) => {
      const concept = JSON.parse(readFileSync(path.join(i.cwd, "inputs", "concept.json"), "utf8")) as Record<string, unknown>;
      const kind = i.prompt.includes('{"searches"') ? "search" : i.prompt.includes('"candidates": [...]') ? "slate" : "cards";
      turns.push({ kind, concept });
      const cards = { cards: Array.from({ length: 5 }, (_, c) => ({ name: `Design ${c}`, age: 60, look: `face ${c}`, personality: "patient" })) };
      const answer = kind === "search" ? { searches: [{ search: "old sailor", gender: "male" }, { accent: "irish", useCase: "characters_animation" }] } : kind === "slate" ? slates[n++] : cards;
      writeFileSync(path.join(i.cwd, "out", "answer.json"), JSON.stringify(answer));
      return { outcome: "completed", final: "", turns: 1, durationMs: 1, exitCode: 0, errors: [] };
    },
    search: async () => ok({ voices: SHELF, leftOut: 2 }),
    draw: async () => ({ png: new Uint8Array(standIdea(3)) }),
    recognize: async () => ({ json: { adult: "yes", apparentAge: 60, clothing: "covered", realPerson: "no", hands: "ok", notes: "" }, provenance: { provider: "fake", model: "eye", costUsd: 0 } }) as never,
  };
}

const ffmpeg: Spawn = async (_bin, args) => {
  if (args.includes("-y")) writeFileSync(args.at(-1) ?? "", readFileSync(args[args.indexOf("-i") + 1] ?? ""));
  return { ok: true, stdout: Buffer.alloc(0), stderr: "Summary:\n\n  Integrated loudness:\n    I:         -20.0 LUFS\n" };
};

function voices(log: string[]): VoicesEngines {
  const credits = { used: 40, read: "character-cost-header" as const };
  return {
    spawn: ffmpeg,
    ffmpeg: "ffmpeg",
    speak: async (text, o) => {
      log.push(`${o.voiceId}:${o.model ?? "none"}`);
      return ok({ bytes: new Uint8Array(Buffer.from(`${o.voiceId} ${text}`)), mime: "audio/mpeg" as const, sentText: text, credits });
    },
    design: async () => {
      log.push("design");
      return ok({ previews: [1, 2, 3].map((p) => ({ generatedVoiceId: `gen-${p}`, bytes: silentWav(p) })), calls: [credits] });
    },
    create: async (c) => {
      log.push(`create ${c.generatedVoiceId}`);
      return ok({ voiceId: "CreatedVoice0001" });
    },
  };
}
const record = (store: Store, jobId: string, e: VoicesEngines) => runJob(effectsFor(store, store.location), productionVoicesProducer({ store: () => ok(store), engines: e }), jobId, { dryOnly: false });
const roleOf = (store: Store, id: ProductionId) => {
  const role = must(store.read((r) => readProduction(r, id)))?.roles[0];
  if (role === undefined) throw new Error("no role");
  return role;
};
const roundNow = (store: Store, id: ProductionId) => {
  const round = must(store.read((r) => roundsOf(r, id))).at(-1);
  const p = must(store.read((r) => readProduction(r, id)));
  if (round === undefined || p === undefined) throw new Error("no round");
  return { round, view: must(castRoundView(store, p, round)) };
};

describe("a production's slate, live over fakes", () => {
  it("the seat writes it from the concept and the search rows, the round hears it, a library pick casts at once", async () => {
    const { store, id } = await casting();
    const role = roleOf(store, id);
    const turns: Turn[] = [];
    // The first slate reads a voice nobody found: the door's sentence goes back to the seat once.
    const e = seat(turns, [{ ...FIRST, candidates: [...FIRST.candidates, { voiceId: "VoiceInvented99", axis: "pace", why: "x" }] }, FIRST]);
    expect(must(await driveCast(store, store.location, confirmed((i) => requestSlate(store, id, role.id, i), "live"), { engines: e })).outcome).toBe("done");
    expect(turns.map((t) => t.kind)).toEqual(["search", "slate", "slate"]);
    expect((turns[1]?.concept["voices"] as readonly { voiceId: string }[]).map((v) => v.voiceId)).toEqual(SHELF.map((v) => v.voiceId));
    expect(turns[2]?.concept["refused"]).toMatch(/no recent library search answered the voice VoiceInvented99/);

    // No audition line was ever written: the slate's lines are what is read.
    const draw = confirmed((i) => requestRound(store, id, role.id, i), "live");
    const log: string[] = [];
    must(await driveCast(store, store.location, draw, { engines: e }));
    expect(must(await record(store, roundNow(store, id).round.voiceJobId, voices(log))).outcome).toBe("done");
    expect(log.filter((x) => x.startsWith("VoiceCormac"))).toEqual(Array.from({ length: 3 }, () => "VoiceCormac0001:eleven_v4"));
    const { round, view } = roundNow(store, id);
    expect(view.slateId).toBe("sl-1");
    expect(view.voices.map((v) => v.label)).toEqual(["Cormac", "Gideon", "Marta", "Designed: weight 1", "Designed: weight 2", "Designed: weight 3"]);
    expect(castRoundSchema.safeParse(view).success).toBe(true);

    const pick = { id, roundId: round.id, character: "c-1", voice: "r1-v1", saveToLibrary: false, by: "op", actor: OP, dryOnly: false };
    expect(says(pickCast(store, pick))).toMatch(/play this voice/);
    must(markHeard(store, id, round.id, "r1-v1", AT, OP));
    expect(must(pickCast(store, pick))).toEqual({});
    const cast = roleOf(store, id);
    expect(cast.cast).toMatchObject({ voiceId: "VoiceCormac0001", voice: { source: "library", name: "Cormac", model: "eleven_v4", noticeDays: 90 } });
    expect(must(castSpeechOf(cast))).toEqual({ voiceId: "VoiceCormac0001", model: "eleven_v4", settings: { stability: 0.45, similarity: 0.8 } });
    // The cut lays the plain clip and lists its words.
    expect(cast.auditionScript).toBe(PLAIN);
    const laid = must(previewBlob(store, round.voiceJobId, "r1-v1"));
    expect(Buffer.from(must(await blobStore(blobRootOf(store)).read(laid))).toString()).toBe(`VoiceCormac0001 ${PLAIN}`);
    expect(log.some((x) => x.startsWith("create"))).toBe(false);
  });

  it("the second slate answers the marks in the same round, its faces kept; a designed pick is created", async () => {
    const { store, id } = await casting();
    const role = roleOf(store, id);
    const turns: Turn[] = [];
    const e = seat(turns, [FIRST, { brief: "Slower.", candidates: [lib(3, "pace"), { ...DESIGNED, axis: "pace", description: "A woman past sixty, quick and flat, with no warmth in it at all." }, lib(2, "gender")] }]);
    must(await driveCast(store, store.location, confirmed((i) => requestSlate(store, id, role.id, i), "live"), { engines: e }));
    must(await driveCast(store, store.location, confirmed((i) => requestRound(store, id, role.id, i), "live"), { engines: e }));
    const log: string[] = [];
    must(await record(store, roundNow(store, id).round.voiceJobId, voices(log)));
    const faces = roundNow(store, id).view.characters;
    must(markProductionVoice(store, id, role.id, { slateId: "sl-1", voiceId: "r1-v4-p2", verdict: "keep", words: "slower", actor: OP }));

    must(await driveCast(store, store.location, confirmed((i) => requestSlate(store, id, role.id, i), "live"), { engines: e }));
    const last = turns.filter((t) => t.kind === "slate").at(-1)?.concept["last"] as { heard: readonly Record<string, unknown>[] };
    expect(last.heard.filter((h) => h["verdict"] === "keep")).toMatchObject([{ words: "slower" }]);
    log.length = 0;
    must(await record(store, confirmed((i) => requestSlateVoices(store, id, role.id, i), "live"), voices(log)));
    expect(log.filter((x) => x === "design")).toHaveLength(1);
    expect(log).toHaveLength(7);
    const { round, view } = roundNow(store, id);
    expect(must(store.read((r) => roundsOf(r, id)))).toHaveLength(1);
    expect(view.characters).toEqual(faces);
    expect(view.slateId).toBe("sl-2");

    must(markHeard(store, id, round.id, "r2-v1-p2", AT, OP));
    const made = must(pickCast(store, { id, roundId: round.id, character: "c-1", voice: "r2-v1-p2", saveToLibrary: false, by: "op", actor: OP, dryOnly: false }));
    expect(roleOf(store, id).cast).toBeUndefined();
    must(await record(store, made.createJobId ?? "", voices(log)));
    expect(log.at(-1)).toBe("create gen-2");
    expect(roleOf(store, id).cast).toMatchObject({ voiceId: "CreatedVoice0001", voice: { source: "designed", model: "eleven_v3" } });
    expect(must(previewBlob(store, round.voiceJobId, "r2-v1-p2")).sha256).toMatch(/^[0-9a-f]{64}$/);

    // Cast again after a re-cast: the voice made already, with the same facts, and no second slot.
    must(recastRole(store, id, role.id, OP));
    must(pickCast(store, { id, roundId: round.id, character: "c-1", voice: "r2-v1-p2", saveToLibrary: false, by: "op", actor: OP, dryOnly: false }));
    expect(roleOf(store, id).cast?.voice?.model).toBe("eleven_v3");
    expect(log.filter((x) => x.startsWith("create"))).toHaveLength(1);
  });
});

describe("dry, and as before", () => {
  it("a dry slate asks no seat and no library, and a dry round of it is picked as a dry cast", async () => {
    const { store, id } = await casting();
    const role = roleOf(store, id);
    must(await driveCast(store, store.location, confirmed((i) => requestSlate(store, id, role.id, i), "dry")));
    expect(must(productionSlate(store, id, role.id)).candidates).toHaveLength(4);
    must(await driveCast(store, store.location, confirmed((i) => requestRound(store, id, role.id, i), "dry")));
    const { round } = roundNow(store, id);
    expect(must(await record(store, round.voiceJobId, {})).outcome).toBe("done");
    must(markProductionVoice(store, id, role.id, { slateId: "sl-1", voiceId: "r1-v1-p1", verdict: "keep", actor: OP }));
    must(await driveCast(store, store.location, confirmed((i) => requestSlate(store, id, role.id, i), "dry")));
    expect(says(requestSlateVoices(store, id, role.id, input("live")))).toMatch(/is a dry round/);
    must(await record(store, confirmed((i) => requestSlateVoices(store, id, role.id, i), "dry"), {}));
    must(markHeard(store, id, round.id, "r2-v1-p1", AT, OP));
    const made = must(pickCast(store, { id, roundId: round.id, character: "c-1", voice: "r2-v1-p1", saveToLibrary: false, by: "op", actor: OP, dryOnly: false }));
    must(await record(store, made.createJobId ?? "", {}));
    expect(roleOf(store, id).cast?.dry).toBe(true);
    // The words the pick wrote are ones a role may be saved with.
    expect((roleOf(store, id).auditionScript ?? "").length).toBeGreaterThanOrEqual(100);
  });

  it("a role with no slate still needs its line and hears five; a cast with no facts speaks on eleven_v3", async () => {
    const { store, id } = await casting();
    const role = roleOf(store, id);
    expect(says(requestRound(store, id, role.id, input("dry")))).toMatch(/no audition line yet/);
    must(saveRoles(store, id, [{ id: role.id, name: role.name, brief: role.brief, auditionScript: PLAIN }], OP));
    must(await driveCast(store, store.location, confirmed((i) => requestRound(store, id, role.id, i), "dry")));
    expect(roundNow(store, id).view.voices).toHaveLength(5);
    expect("slateId" in roundNow(store, id).view).toBe(false);
    expect(must(castSpeechOf({ ...role, cast: { characterId: "chr:x" as never, voiceId: "OldVoice00000001", roundId: "rnd-x-1", pickedAt: AT, pickedBy: "op" } }))).toEqual({ voiceId: "OldVoice00000001", model: "eleven_v3" });
  });
});
