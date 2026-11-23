import { describe, expect, it } from "vitest";
import { NOTEBOOK } from "@/lib/notebook/notebook";
import { NOTEBOOK_SCHEMA } from "@/lib/notebook/schema";
import { CONFIDENCES, EVIDENCE_CLASSES, TENSION_STRENGTHS, shapeFindings } from "@/lib/notebook/shape";

type Draft = { facts: { confidence: string; sources: { name: string; evidenceClass: string }[] }[]; tension: { strength: string } };
const clone = (): Draft & Record<string, unknown> => structuredClone(NOTEBOOK) as unknown as Draft & Record<string, unknown>;
const about = (nb: Record<string, unknown>, path: string) => shapeFindings(nb).filter((f) => f.path === path);

describe("the notebook door holds the enums NOTEBOOK_SCHEMA declares", () => {
  it("reads its sets off the schema object", () => {
    const f = NOTEBOOK_SCHEMA.properties.facts.items.properties;
    expect(CONFIDENCES).toBe(f.confidence.enum);
    expect(EVIDENCE_CLASSES).toBe(f.sources.items.properties.evidenceClass.enum);
    expect(TENSION_STRENGTHS).toBe(NOTEBOOK_SCHEMA.properties.tension.properties.strength.enum);
  });

  it("the shipped fixture draws no confidence or evidence-class finding", () => {
    expect(shapeFindings(clone()).filter((f) => /(confidence|evidenceClass)$/.test(f.path) && /must be one of/.test(f.rule))).toEqual([]);
  });

  it("refuses a confidence outside the set, naming the value and the set", () => {
    const nb = clone();
    nb.facts[0].confidence = "very high";
    const [one, ...rest] = about(nb, "facts[0].confidence");
    expect(rest).toEqual([]);
    expect(one.rule).toBe('`facts[0].confidence` must be one of high, medium, low (got "very high"; NOTEBOOK_SCHEMA).');
    expect(one.observed).toBe("very high");
  });

  it("refuses an evidence class outside the set, naming the source, the value and the set", () => {
    const nb = clone();
    nb.facts[0].sources = [{ name: "Example", evidenceClass: "blog" }];
    const [one, ...rest] = about(nb, "facts[0].sources[0].evidenceClass");
    expect(rest).toEqual([]);
    expect(one.rule).toContain('"blog"');
    expect(one.rule).toContain(`must be one of ${EVIDENCE_CLASSES.join(", ")}`);
  });

  it("refuses a tension strength outside the set", () => {
    const nb = clone();
    nb.tension.strength = "strong";
    const [one, ...rest] = about(nb, "tension.strength");
    expect(rest).toEqual([]);
    expect(one.rule).toBe('`tension.strength` must be one of high, moderate, weak (got "strong"; NOTEBOOK_SCHEMA).');
  });
});
