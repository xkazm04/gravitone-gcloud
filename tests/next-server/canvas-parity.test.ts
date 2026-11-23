// THE CANVAS'S HEADLESS PARITY (spark canvas-agent): every actionable thing a person can do on /scout/canvas is
// either reachable by the outside agent - a view op the browser applies, a proposal the person accepts, a read of
// the gt_canvas family - or carries the reason it is not. The table is CANVAS_UI_OPS
// (app/(studio)/scout/canvas/_agent/kinds.ts); this file holds it against the three lists that can grow without it:
// the canvas keymap, the CanvasPort's writes, and the agent door's registry.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { canvas as canvasBindings } from "../../packages/ui/src/keymap/canvasBindings.ts";
import { CANVAS_UI_OPS, PROPOSAL_VERBS, VIEW_OPS, type AgentPath } from "../../app/(studio)/scout/canvas/_agent/kinds.ts";
import { PORT_INPUTS } from "../../app/(studio)/scout/canvas/_port/inputs.ts";
import { opsOf } from "../../app/_server/mcp/registry.ts";

const rows = Object.entries(CANVAS_UI_OPS);
const paths = (pick: (p: AgentPath) => string | undefined): Set<string> => new Set(rows.map(([, p]) => pick(p)).filter((x): x is string => x !== undefined));

describe("canvas parity: every UI op names its agent path", () => {
  it("every canvas keymap binding has a row", () => {
    const missing = canvasBindings.map((b) => `${b.mode}:${b.verb}`).filter((k) => !(k in CANVAS_UI_OPS));
    expect(missing).toEqual([]);
  });

  it("every proposal verb is a port write with an input door, and is reached by some row", () => {
    const reached = paths((p) => ("proposal" in p ? p.proposal : undefined));
    for (const v of PROPOSAL_VERBS) {
      expect(PORT_INPUTS[v], `PORT_INPUTS.${v}`).toBeDefined();
      expect(reached.has(v), `no UI row reaches proposal ${v}`).toBe(true);
    }
  });

  it("every view op is reached by some row", () => {
    const reached = paths((p) => ("view" in p ? p.view : undefined));
    expect(VIEW_OPS.filter((v) => !reached.has(v))).toEqual([]);
  });

  it("every read a row names is an op of the gt_canvas family", () => {
    const ops = new Set(opsOf("canvas").map((s) => s.op));
    for (const r of paths((p) => ("read" in p ? p.read : undefined))) expect(ops.has(r), `gt_canvas has no op ${r}`).toBe(true);
    expect([...ops].sort()).toEqual(["guide", "inbox", "turn", "view"]);
  });

  it("an exemption carries its reason", () => {
    for (const [k, p] of rows) if ("exempt" in p) expect(p.exempt.trim().split(/\s+/).length, `${k}'s reason`).toBeGreaterThanOrEqual(3);
  });

  it("the canvas port's writes are all proposals; its reads and the preview are not", () => {
    // PORT_INPUTS is the set of writes the screen's actions parse; a new one without a proposal verb fails here.
    expect(Object.keys(PORT_INPUTS).sort()).toEqual([...PROPOSAL_VERBS].sort());
  });
});
