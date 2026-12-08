import { createHash } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { newManifest, runToEnd, type EngineIO, type Served } from "../../lib/foundry/extract/engine.ts";
import { OBSERVABLE_FIELDS, type ExtractManifest, type ExtractSource, type Observables } from "../../lib/foundry/extract/types.ts";
import type { RerouteStep } from "../../lib/imaging/types.ts";

// Each paid extract call leaves the digest of the prompt it sent and, when a
// later vendor served it, the router's own reroute trail. The IO is a stub: no
// vendor is called. A stand-in call (no reroute, no prompt of its own) still
// gets its digest from what the engine handed it.

const obs = Object.fromEntries(OBSERVABLE_FIELDS.map((f) => [f, "x"])) as unknown as Observables;
const readback = { ...obs, has_text: false, dominant_colours: ["teal"], look: "flat", depiction: "a ridge at dusk" };
const trail: RerouteStep[] = [{ provider: "leonardo", why: "constraint" }];
const sha = (t: string) => createHash("sha256").update(t).digest("hex");

function src(id: string): ExtractSource {
  return { id, name: `${id}.jpg`, file: `sources/${id}.jpg`, mime: "image/jpeg", width: 1280, height: 720, aspect: "16:9", readback: null, error: null };
}

/** Records every text it was handed; the first generate is served after a reroute, the rest by the first vendor. */
function stubIO(sent: { recognize: string[]; generate: string[]; reason: string[] }): EngineIO {
  let gens = 0;
  return {
    async readImage(rel) { return { base64: rel, mime: "image/jpeg" }; },
    async writeImage() {},
    async recognize(_img, instruction): Promise<Served<unknown>> {
      sent.recognize.push(instruction);
      return { value: readback, model: "stub/eyes", costUsd: 0.001 };
    },
    async generate(prompt): Promise<Served<{ base64: string; mime: "image/jpeg" }>> {
      sent.generate.push(prompt);
      gens++;
      return { value: { base64: `g${gens}`, mime: "image/jpeg" }, model: "stub/pixels", costUsd: 0.01, ...(gens === 1 ? { reroutedFrom: trail } : {}) };
    },
    async reason(prompt): Promise<Served<unknown>> {
      sent.reason.push(prompt);
      return { value: { styles: [] }, model: "stub/words", costUsd: 0.005 };
    },
    async save() {},
    now: () => "2026-12-08T00:00:00.000Z",
  };
}

describe("extract call trail", () => {
  it("records a rerouted draw's trail and every call's prompt digest", async () => {
    const m: ExtractManifest = newManifest("run", "run", [src("s01"), src("s02")], { rounds: 1, replicas: 1, transfers: 1, grouping: "none" }, "2026-12-08T00:00:00.000Z");
    const sent = { recognize: [] as string[], generate: [] as string[], reason: [] as string[] };
    await runToEnd(m, stubIO(sent));

    const reads = m.sources.map((s) => s.read_call);
    expect(reads.every((c) => c !== undefined)).toBe(true);
    expect(reads[0]!.prompt).toEqual({ digest: sha(sent.recognize[0]!), chars: sent.recognize[0]!.length });
    expect(reads[0]!.reroutedFrom).toBeUndefined();

    const rounds = m.styles.flatMap((s) => s.replicas.flatMap((r) => r.rounds));
    const rerouted = rounds.filter((r) => r.generate_call?.reroutedFrom);
    expect(rerouted).toHaveLength(1);
    expect(rerouted[0]!.generate_call!.reroutedFrom).toEqual(trail);
    for (const r of rounds) {
      expect(r.generate_call!.prompt).toEqual({ digest: sha(r.prompt), chars: r.prompt.length });
      expect(r.critique_call?.prompt.digest).toMatch(/^[0-9a-f]{64}$/);
    }
    for (const t of m.styles.flatMap((s) => s.transfers)) {
      expect(t.generate_call!.prompt.digest).toBe(sha(t.prompt));
      expect(t.generate_call!.reroutedFrom).toBeUndefined();
      expect(t.readback_call!.prompt.digest).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("records the synthesis turn's digest on the manifest", async () => {
    const m = newManifest("run2", "run2", [src("s01"), src("s02")], { rounds: 1, replicas: 1, transfers: 0 }, "2026-12-08T00:00:00.000Z");
    const sent = { recognize: [] as string[], generate: [] as string[], reason: [] as string[] };
    await runToEnd(m, stubIO(sent));
    expect(sent.reason).toHaveLength(1);
    expect(m.group_call?.prompt).toEqual({ digest: sha(sent.reason[0]!), chars: sent.reason[0]!.length });
    expect(m.group_call?.reroutedFrom).toBeUndefined();
  });
});
