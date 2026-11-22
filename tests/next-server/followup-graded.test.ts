// A FACT ADDED BY A FOLLOW-UP ARRIVES GRADED (content-research-grounding). The adds-fact effect
// carries sources[{ name, evidenceClass }] and asOf, its sets are the notebook door's, the fact the
// applier writes from it passes that door, and an answer whose added fact would not is refused WHOLE.

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { CLAIM_MAX, CONFIDENCES, EVIDENCE_CLASSES, followUpJsonSchema, followUpPrompt, parseFollowUp } from "../../packages/producers/src/research/followUp.ts";
import { fixtureSource } from "../../lib/notebook/source.ts";
import { CONFIDENCES as DOOR_CONFIDENCES, EVIDENCE_CLASSES as DOOR_CLASSES } from "../../lib/notebook/shape.ts";
import { shapeFindings } from "../../lib/notebook/shape.ts";
import { reviseNotebook, type NotebookRevision } from "../../lib/research/revisions.ts";
import type { Effect } from "../../lib/research/followup.ts";

const nb = fixtureSource().notebook;
const fact = nb.facts[0]?.id ?? "";
const add = { kind: "adds-fact", factId: "f-graded", claim: "Mid-sized holders sold into the rally", confidence: "medium", asOf: "2026-11-20", sources: [{ name: "CryptoQuant", evidenceClass: "secondary" }] };
const answer = (...effects: unknown[]) => ({ summary: "s", effects, sources: [], verdict: "weakened" });
const message = (r: ReturnType<typeof parseFollowUp>) => (r.ok ? "" : r.error.message);

describe("an added fact arrives graded", () => {
  it("uses the door's sets, not a copy that can drift", () => {
    expect([...EVIDENCE_CLASSES]).toEqual([...DOOR_CLASSES]);
    expect([...CONFIDENCES]).toEqual([...DOOR_CONFIDENCES]);
    expect(CLAIM_MAX).toBe(90);
  });

  it("hands the engine sources with a class enum and an asOf", () => {
    const json = JSON.stringify(followUpJsonSchema());
    expect(json).toContain('"evidenceClass"');
    expect(json).toContain('"self-published"');
    expect(json).toContain('"asOf"');
    expect(json).toContain('"minItems":1');
  });

  it("the prompt names the fields the effect must carry", () => {
    const p = followUpPrompt(nb, { prompt: "q" });
    expect(p).toContain("asOf");
    expect(p).toContain("sources: [{ name, evidenceClass }]");
    expect(p).toContain(EVIDENCE_CLASSES.join(" | "));
  });

  it("keeps a graded fact with its sources and date intact", () => {
    const r = parseFollowUp(answer(add), nb);
    expect(r.ok && r.value.effects[0]).toEqual(add);
  });

  it("refuses a fact with no sources, no asOf, or a source with no class", () => {
    expect(parseFollowUp(answer({ ...add, sources: [] }), nb).ok).toBe(false);
    expect(parseFollowUp(answer({ ...add, asOf: undefined }), nb).ok).toBe(false);
    expect(parseFollowUp(answer({ ...add, sources: [{ name: "x" }] }), nb).ok).toBe(false);
    expect(parseFollowUp(answer({ ...add, source: "free text", sources: undefined }), nb).ok).toBe(false);
  });

  it("refuses WHOLE, naming the id, when an added fact would fail the door - a good effect beside it lands nothing", () => {
    const bad = parseFollowUp(
      answer({ kind: "kills", targetId: fact, note: "gone" }, { ...add, sources: [{ name: "A blog", evidenceClass: "blog" }] }),
      nb,
    );
    expect(message(bad)).toBe(
      `The engine returned effects this notebook cannot hold (f-graded fails the notebook door: source "A blog" has evidenceClass "blog", not one of ${EVIDENCE_CLASSES.join(", ")}). Nothing was changed.`,
    );
    expect(message(parseFollowUp(answer({ ...add, confidence: "very high" }), nb))).toContain('f-graded fails the notebook door: confidence "very high"');
    expect(message(parseFollowUp(answer({ ...add, claim: "x".repeat(CLAIM_MAX + 1) }), nb))).toContain(`the claim is ${CLAIM_MAX + 1} characters`);
    expect(message(parseFollowUp(answer({ ...add, claim: "Ends in a period." }), nb))).toContain("the claim ends in a period");
  });

  it("the fact the applier writes carries the engine's class and date, and the door has nothing to say about it", () => {
    const parsed = parseFollowUp(answer(add), nb);
    if (!parsed.ok) throw parsed.error;
    const rev: NotebookRevision = { id: "r1", requestId: "q1", effects: parsed.value.effects as Effect[], decided: { 0: "applied" }, at: "2030-01-01T00:00:00.000Z" };
    const { notebook, landings } = reviseNotebook(nb, [rev]);
    expect(landings[0]?.state).toBe("landed");
    const i = notebook.facts.findIndex((f) => f.id === "f-graded");
    expect(notebook.facts[i]?.sources).toEqual([{ name: "CryptoQuant", evidenceClass: "secondary" }]);
    expect(notebook.facts[i]?.asOf).toBe("2026-11-20");
    const mine = shapeFindings(notebook as unknown as Record<string, unknown>).filter((f) => f.path.startsWith(`facts[${i}].`) && !/loadBearing|dimension/.test(f.path));
    expect(mine).toEqual([]);
  });

  it("a revision stored with one free-text source and no class lands nothing, and is not given a class", () => {
    const legacy = { kind: "adds-fact", factId: "f-old", claim: "c", confidence: "low", source: "somewhere" } as unknown as Effect;
    const { notebook, landings } = reviseNotebook(nb, [{ id: "r2", requestId: "q", effects: [legacy], decided: { 0: "applied" }, at: "2030-01-01T00:00:00.000Z" }]);
    expect(landings[0]?.state).toBe("rejected");
    expect(notebook.facts.some((f) => f.id === "f-old")).toBe(false);
  });
});
