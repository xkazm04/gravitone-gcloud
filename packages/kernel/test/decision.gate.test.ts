import { afterAll, describe, expect, it } from "vitest";
import { parseAt } from "@gt/domain/door";
import { packetSchema } from "@gt/domain/packet";
import { commit } from "../src/decision/commit.ts";
import { openPacket, patchMany } from "../src/decision/driver.ts";
import { gatePacketFact } from "../src/parts/gates.ts";
import { agent, MODULES, operator, packet, pid, preview } from "./decision.fixtures.ts";
import { must, steppingClock, templateStores } from "./helpers.ts";

// A PRODUCTION GATE IS THE OPERATOR'S: its commit is the fact that releases the jobs held behind it,
// and an agent never approves. Any other source keeps committing under either author.

const tpl = templateStores(MODULES, { clock: steppingClock() });
afterAll(() => tpl.dispose());

const GATE = "pkt:step:p1/gate:cut";
const P = pid(GATE);

const SHA = "9f2c6a1e0b7d4c3f8a5e2d1c0b9a8f7e6d5c4b3a29180f7e6d5c4b3a2918a0b1";
const stepGate = () =>
  must(parseAt("gate packet", packetSchema, { id: GATE, lane: "image", source: "step", mode: "packet-review", state: "open", partId: "p1/gate:cut", items: [{ id: "cut", jobId: "job-cut", media: { sha256: SHA, bytes: 1024, mime: "image/png" }, grades: [] }] }));

function decidedGate() {
  const s = tpl.fresh();
  must(s.tx((t) => openPacket(t, { packet: stepGate() }, agent)));
  must(s.tx((t) => patchMany(t, { ...operator, packetId: P, baseRev: 0, changes: [{ key: `${GATE}::cut`, verdict: "keep" }] })));
  return s;
}

describe("kernel/decision - the gate commit is the operator's", () => {
  it("refuses an agent's commit on a step packet, names the rule, and writes nothing", () => {
    const s = decidedGate();
    const shown = preview(s, P);
    const r = s.tx((t) => commit(t, { ...agent, packetId: P, ticket: "t", ...shown }));
    expect(r.ok && r.value.ok).toBe(false);
    const inner = r.ok ? r.value : r;
    expect(!inner.ok && inner.error.message).toMatch(/production gate; only an operator commits it/);
    expect(must(s.read((x) => x.get("SELECT state FROM packets WHERE id = ?", GATE)))?.["state"]).toBe("open");
    expect(must(s.read((x) => x.all("SELECT 1 FROM packet_commits")))).toHaveLength(0);
    expect(must(s.read((x) => x.all("SELECT 1 FROM packet_applies")))).toHaveLength(0);
    expect(must(s.read((x) => gatePacketFact(x, "p1/gate:cut")))).toBe("open");
  });

  it("lets the operator commit the same packet, and the gate then reads committed", () => {
    const s = decidedGate();
    const shown = preview(s, P);
    must(must(s.tx((t) => commit(t, { ...operator, packetId: P, ticket: "t", ...shown }))));
    expect(must(s.read((x) => gatePacketFact(x, "p1/gate:cut")))).toBe("committed");
  });

  it("leaves an agent's commit on another source as it was", () => {
    const s = tpl.fresh();
    const id = "pkt:article:r1";
    must(s.tx((t) => openPacket(t, { packet: packet(id, "packet-review", [{ id: "a" }], "article") }, agent)));
    must(s.tx((t) => patchMany(t, { ...agent, packetId: pid(id), baseRev: 0, changes: [{ key: `${id}::a`, verdict: "keep" }] })));
    const shown = preview(s, pid(id));
    must(must(s.tx((t) => commit(t, { ...agent, packetId: pid(id), ticket: "t", ...shown }))));
  });
});
