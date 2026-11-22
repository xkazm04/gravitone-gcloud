// The part's trail (tiger C1/L2): which rows offer a revert, which landing a row compares with,
// and what the markup speaks for what the glyph, strike and colour draw.
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import type { PartDiff, PartLogLine } from "@gt/domain/partView";

import { Trail } from "../../src/components/trail/Trail.tsx";
import { againstOf, revertible } from "../../src/components/trail/trail.ts";

const noop = (): void => undefined;
const line = (n: number, act: PartLogLine["act"], label: string, extra: Partial<PartLogLine> = {}): PartLogLine => ({ n, act, label, by: act === "land" ? `job:${n}` : "operator", actor: act === "land" ? "machine" : "operator", at: "2026-11-22T14:05:00Z", undone: false, gate: false, ...extra });
const LINES = [line(5, "land", "render plates", { job: { mode: "dry", usd: 0 } }), line(4, "op", "subject u2", { undone: true }), line(3, "land", "gate pkt:g", { gate: true }), line(2, "land", "render plates"), line(1, "land", "seed")];

describe("the trail", () => {
  test("a landing compares with the previous landing of its act; only a landing that is not a cull reverts", () => {
    expect(LINES.map((l) => againstOf(LINES, l))).toEqual([2, undefined, undefined, undefined, undefined]);
    expect(LINES.map(revertible)).toEqual([true, false, false, true, true]);
  });

  test("speaks the actor, an undone op and a change's before and after; a cull offers no revert", () => {
    const diff: PartDiff = { n: 5, against: null, changes: [{ path: ["units", "u2", "plate", "state"], before: "empty", after: "ready" }], more: 3, groups: [{ id: "plate:u2", unitId: "u2", kind: "plate", state: "restorable" }] };
    const html = renderToStaticMarkup(h(Trail, { label: "trail", lines: LINES, open: { n: 5, diff }, onOpen: noop, onClose: noop, onRevert: noop, onRestore: noop }));
    expect(html).toContain('aria-label="trail"');
    expect(html).toContain("machine");
    expect(html).toContain("undone");
    expect(html).toContain("units › u2 › plate › state");
    expect(html).toMatch(/was <\/span>empty/);
    expect(html).toMatch(/now <\/span>ready/);
    expect(html).toContain("restore plate u2");
    expect(html).toContain("vs #2");
    // Rows 5, 2 and 1 revert; the cull (3) and the op (4) do not.
    expect(html.match(/>revert</g)?.length).toBe(3);
  });
});
