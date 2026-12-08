import { describe, expect, it } from "vitest";
import { NOTEBOOK } from "@/lib/notebook/notebook";
import { shapeFindings } from "@/lib/notebook/shape";

describe("the shipped notebook fixture's mechanisms pass the shape check", () => {
  it("draws no mechanisms finding from the validator the door runs on every edit", () => {
    // The fixture's facts, tension and engine-fit still draw findings (unsourced facts, long claims); this holds the chains.
    expect(shapeFindings(structuredClone(NOTEBOOK) as unknown as Record<string, unknown>).filter((f) => f.path.startsWith("mechanisms"))).toEqual([]);
  });

  it("every mechanism link after the first opens with BUT, THEREFORE or TRANSFER", () => {
    for (const m of NOTEBOOK.mechanisms) for (const link of m.chain.slice(1)) expect(link).toMatch(/^(BUT|THEREFORE|TRANSFER)\b/);
  });
});
