import { afterEach, describe, expect, it, vi } from "vitest";

import { append } from "@gt/kernel/events";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { queryEvents } from "@gt/kernel/events-query";

vi.mock("server-only", () => ({}));
const held = vi.hoisted(() => ({ k: undefined as unknown }));
vi.mock("../../lib/kernelStore.ts", () => ({ kernel: () => ({ ok: true, value: held.k }) }));
vi.mock("../../app/(studio)/projects/_port/port.ts", () => ({ SIDE: "fixture", serverProduce: () => ({}) }));
vi.mock("../../app/(studio)/_shell/live.ts", () => ({ liveRead: async () => ({ weir: [], failures: [] }) }));

const { readSpend } = await import("../../app/(studio)/_shell/headerFacts.ts");
const { costOf, isEcho } = await import("../../app/(studio)/ledger/_ledger/vocab.ts");

// The header's 24h spend is the Ledger's COST: the kernel meter's bookings and the receipts,
// summed by the Ledger's own costOf over isEcho. A v1 `spend.book` row is an echo and is not summed.

const open: Kernel[] = [];
afterEach(() => {
  for (const k of open.splice(0)) k.close();
});

describe("the header's spend is the Ledger's family", () => {
  it("counts a kernel spend.settled and a receipt, not the v1 spend.book echo, and equals the Ledger's costOf", () => {
    const k = openKernel(":memory:");
    if (!k.ok) throw k.error;
    open.push(k.value);
    held.k = k.value;
    const plant = (type: string, usd: number, key?: string) =>
      append(t, { actor: { kind: "machine", id: "worker" }, type, subject: { kind: "job", id: "j1" }, cost: { usd, src: "real" }, data: {}, ...(key === undefined ? {} : { key }) });
    let t!: Parameters<typeof append>[0];
    const r = k.value.store.tx((tx) => {
      t = tx;
      plant("spend.settled", 0.04);
      plant("receipt.settled", 0.25);
      plant("job.step-done", 0.04);
      plant("spend.book", 0.04, "spend:book:1");
    });
    if (!r.ok) throw r.error;

    const read = readSpend(Date.now());
    expect(read.problems).toEqual([]);
    const all = queryEvents(k.value.store, { by: "time", limit: 100 });
    if (!all.ok) throw all.error;
    const ledger = costOf(all.value.events.filter((e) => !isEcho(e)));
    expect(ledger.total).toBeCloseTo(0.29, 9);
    expect(read.spend?.total).toBe(ledger.total);
    expect(read.spend?.priced).toBe(2);
    expect(read.spend?.capped).toBe(false);
  });
});
