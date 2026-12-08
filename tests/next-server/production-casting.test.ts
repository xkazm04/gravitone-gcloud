// A PRODUCTION'S SLATE FROM THE SCREEN (spark game-engine WP-V2): the Server Actions of app/(studio)/scout/productions/_port
// over a temp kernel, the session stubbed. A role goes from a brief to a dry cast by the owner's acts alone, with the second
// slate answering the marks in the same round; an act-scope token is refused at the confirm, the mark, the hearing and the
// pick. Everything runs dry: no seat, no search, no vendor.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.setConfig({ testTimeout: 60_000 });

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-production-casting-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["SCOUT_STORE_DIR"] = path.join(dir, "scout");
  process.env["GRAVITONE_KNOWHOW"] = "off";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  process.env["SPEND_STORE"] = "memory";
  return dir;
});
const who = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("../../app/_server/principal.ts", () => ({ principal: async () => who.current }));
// The concepts still to start are Scout's own files, and none of them is in this.
vi.mock("../../lib/foundry/scout/concepts.ts", () => ({ keptConcepts: async () => [] }));
vi.stubGlobal("fetch", async () => {
  throw new Error("no test here reaches the network");
});

import { rmSync } from "node:fs";

import { ok, type Result } from "@gt/domain/errors";
import type { ProductionId } from "@gt/domain/production";
import { blobStore } from "@gt/kernel/blob";
import { runJob } from "@gt/kernel/job-run";
import { closeProcessKernel } from "@gt/kernel/process";
import { saveRolesIn } from "@gt/kernel/productions/cast";
import { appendTake, markTakeProven, moveProductionIn, settleTake, startProductionIn } from "@gt/kernel/productions/store";
import type { Store } from "@gt/kernel/store";

import type { ActionResult } from "../../app/_server/actionCore.ts";
import { castLaunchAction_, heardAction_, markVoiceAction_, pickCastAction, refreshProductionsAction } from "../../app/(studio)/scout/productions/_port/actions.ts";
import type { CastLaunchInput, ProductionEntry, ProductionsView } from "../../app/(studio)/scout/productions/_port/contract.ts";
import { fixtureProductions } from "../../app/(studio)/scout/productions/_port/fixture.ts";
import { recordLabel } from "../../app/(studio)/scout/productions/_productions/Slates.tsx";
import { kernel } from "../../lib/kernelStore.ts";
import { blobRootOf } from "../../lib/kernelProcess.ts";
import { effectsFor } from "../../lib/producers/extract.ts";
import { driveCast } from "../../lib/producers/productionCast.ts";
import { standIdea } from "../../lib/producers/scoutIdeaActs.ts";
import { productionVoicesProducer } from "../../lib/producers/productionVoices.ts";

const OP = { kind: "operator", id: "op" } as const;
const OWNER = { kind: "firebase", uid: "u-owner", authTime: 0, exp: 0 };
const TOKEN = { kind: "cli-token", uid: "token:t-1", tokenId: "t-1", name: "some-agent", scope: "act" };
const AT = "2026-12-08T10:00:00.000Z";

const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const value = <T>(r: ActionResult<T>): T => {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.error}`);
  return r.value;
};
const refusal = (r: ActionResult<unknown>): string => (r.ok ? "ok" : r.error.error);

let store: Store;
let id: ProductionId;
let roleId = "";

const entryIn = (v: ProductionsView): ProductionEntry => {
  const e = v.entries.find((x) => x.production.id === id);
  if (e === undefined) throw new Error("no entry");
  return e;
};
const now = async (): Promise<ProductionEntry> => entryIn(value(await refreshProductionsAction()));
const round = (e: ProductionEntry) => {
  const r = e.rounds.at(-1);
  if (r === undefined) throw new Error("no round");
  return r;
};
const slates = (e: ProductionEntry) => e.slates[roleId] ?? [];

/** The receipt, then its confirm; the job it started. */
async function launch(kind: CastLaunchInput["kind"]): Promise<string> {
  const ask = { kind, id, roleId, mode: "dry" } as const;
  const first = value(await castLaunchAction_(ask)).launch;
  if (first.kind !== "receipt") throw new Error(first.kind);
  const done = value(await castLaunchAction_({ ...ask, token: first.receipt.token })).launch;
  if (done.kind !== "launched") throw new Error(done.kind);
  return done.jobId;
}
const words = async (job: string) => must(await driveCast(store, store.location, job, { dryOnly: true })).outcome;
const voices = async (job: string) => must(await runJob(effectsFor(store, store.location), productionVoicesProducer({ store: () => ok(store) }), job, { dryOnly: true })).outcome;

beforeAll(async () => {
  who.current = OWNER;
  store = must(kernel()).store;
  const still = must(await blobStore(blobRootOf(store)).put(new Uint8Array(standIdea(1)), "image/png"));
  const board = { logline: "A harbourmaster decides to collect.", aspect: "16:9" as const, panels: [{ id: "panel-1", beat: "the toll", prompt: "a toll gate", still }] };
  const p = must(store.tx((t) => startProductionIn(t, { source: { kind: "outline", ref: "o-1" }, title: "The Toll", board }, OP)));
  id = p.id as ProductionId;
  must(
    store.tx((t) => {
      const take = appendTake(t, p.id, { kind: "hero", beats: ["the toll"], frames: ["panel-1"], prompt: "motion", seed: 1, engine: "fake", jobId: "job:fake:1", dry: false }, OP).take;
      settleTake(t, p.id, take.id, { state: "ready", video: "/v.mp4", durationS: 3, gpuSeconds: 1 }, OP);
      markTakeProven(t, p.id, take.id, OP);
      moveProductionIn(t, p.id, "casting", OP);
      saveRolesIn(t, p.id, [{ name: "Harbourmaster", brief: "an old harbourmaster, weathered, gravelly low voice" }], OP);
    }),
  );
  roleId = (await now()).production.roles[0]?.id ?? "";
});
afterAll(() => {
  closeProcessKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("a production's slate, by the screen's acts", () => {
  it("goes from a brief to a dry cast: written, recorded, marked, answered, heard, picked", async () => {
    expect(slates(await now())).toEqual([]);
    expect(await words(await launch("slate"))).toBe("done");
    let e = await now();
    expect(slates(e).map((s) => [s.slateId, s.candidates.length, s.job])).toEqual([["sl-1", 4, undefined]]);
    // No round is open: opening one is what records the slate, with no audition line written.
    expect(recordLabel(slates(e).at(-1), e.rounds.at(-1))).toBeUndefined();
    expect(await words(await launch("round"))).toBe("done");
    expect(await voices(round(await now()).voiceJob?.id ?? "")).toBe("done");
    e = await now();
    expect(round(e).slateId).toBe("sl-1");
    expect(slates(e)[0]).toMatchObject({ job: { dry: true, state: "done" }, creditsUsed: 0 });
    expect(recordLabel(slates(e).at(-1), round(e))).toBeUndefined();

    const mark = { id, roleId, slateId: "sl-1", voiceId: "r1-v1-p1" };
    e = entryIn(value(await markVoiceAction_({ ...mark, verdict: "keep", words: "slower" })));
    expect(slates(e)[0]?.candidates[0]?.voices[0]?.mark).toMatchObject({ verdict: "keep", words: "slower" });
    e = entryIn(value(await markVoiceAction_(mark)));
    expect(slates(e)[0]?.candidates[0]?.voices[0]?.mark).toBeUndefined();
    value(await markVoiceAction_({ ...mark, verdict: "keep" }));

    expect(await words(await launch("slate"))).toBe("done");
    e = await now();
    expect(slates(e)[1]?.candidates[0]?.keptFrom).toBe("sl-1");
    expect(recordLabel(slates(e).at(-1), round(e))).toBe("Record slate 2");
    expect(await voices(await launch("slate-voices"))).toBe("done");
    e = await now();
    expect([e.rounds.length, round(e).slateId]).toEqual([1, "sl-2"]);

    const pick = { id, roundId: round(e).id, character: "c-1", voice: "r2-v1-p1", saveToLibrary: false };
    expect(refusal(await pickCastAction(pick))).toBe("cast: play this voice's preview before picking it");
    e = entryIn(value(await heardAction_({ id, roundId: pick.roundId, voiceId: pick.voice, at: AT })));
    expect(round(e).voices.find((v) => v.id === pick.voice)?.heardAt).toBe(AT);

    // An agent's token holds none of the owner's acts, at the moment each of them would work.
    who.current = TOKEN;
    const tried = [await pickCastAction(pick), await markVoiceAction_({ ...mark, verdict: "no" }), await heardAction_({ id, roundId: pick.roundId, voiceId: "r2-v2-p1", at: AT })].map(refusal);
    who.current = OWNER;
    for (const t of tried) expect(t).toMatch(/only the operator .*\(agent some-agent tried\)/);
    expect((await now()).production.roles[0]?.cast).toBeUndefined();

    e = entryIn(value(await pickCastAction(pick)));
    expect(await voices(round(e).createJob?.id ?? "")).toBe("done");
    expect((await now()).production.roles[0]?.cast).toMatchObject({ dry: true, roundId: pick.roundId });
    expect(refusal(await castLaunchAction_({ kind: "slate", id, roleId, mode: "dry" }))).toMatch(/is cast; re-cast the role/);
  });

  it("an agent's token cannot confirm a round or a slate's recording", async () => {
    const r = must(store.tx((t) => saveRolesIn(t, id, [{ id: roleId, name: "Harbourmaster", brief: "an old harbourmaster, weathered, gravelly low voice" }, { name: "Widow", brief: "a widow who keeps the ledger, precise and cold" }], OP)));
    const widow = r.roles.find((x) => x.name === "Widow")?.id ?? "";
    const was = roleId;
    roleId = widow;
    await words(await launch("slate"));
    const opening = { kind: "round", id, roleId: widow, mode: "dry" } as const;
    const open = value(await castLaunchAction_(opening)).launch;
    who.current = TOKEN;
    expect(refusal(await castLaunchAction_({ ...opening, token: open.kind === "receipt" ? open.receipt.token : "" }))).toMatch(/operator/);
    who.current = OWNER;
    await words(await launch("round"));
    await voices((await now()).rounds.find((x) => x.roleId === widow)?.voiceJob?.id ?? "");
    await words(await launch("slate"));
    const ask = { kind: "slate-voices", id, roleId: widow, mode: "dry" } as const;
    const first = value(await castLaunchAction_(ask)).launch;
    who.current = TOKEN;
    const said = refusal(await castLaunchAction_({ ...ask, token: first.kind === "receipt" ? first.receipt.token : "" }));
    who.current = OWNER;
    roleId = was;
    expect(said).toMatch(/only the operator confirms a slate's receipt \(agent some-agent tried\)/);
    expect((await now()).slates[widow]?.at(-1)?.job).toBeUndefined();
  });

  it("the fixture side has a role on a slate and a role on five designed voices", () => {
    const e = must(fixtureProductions()).entries.find((x) => x.production.id === "prdn:archers-return");
    expect(e?.rounds.map((r) => [r.roleId, r.slateId, r.voices.length])).toEqual([["archer", "sl-1", 6], ["harbourmaster", undefined, 5]]);
    expect(e?.slates["archer"]?.[0]?.job?.dry).toBe(true);
  });
});
