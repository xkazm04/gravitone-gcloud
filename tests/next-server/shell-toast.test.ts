// THE SHELL'S RECEIPT QUEUE (app/(studio)/_shell/toast.ts): one message at a time, a newer
// receipt replaces the older and restarts the TOAST_MS clock (the prototype's GT.toast), and a
// closed receipt keeps its words (the region fades them out) but not its ledger door.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAnnouncerQueue } from "../../lib/announcer.tsx";
import { noReceipt, receipt, receiptAnnouncement, showToast, subscribeReceipts, TOAST_MS } from "../../app/(studio)/_shell/toast.ts";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

describe("the shell's toast queue", () => {
  it("shows a receipt, then closes it after TOAST_MS keeping its words", () => {
    showToast("queued 3 jobs");
    expect(receipt()).toMatchObject({ message: "queued 3 jobs", open: true });
    vi.advanceTimersByTime(TOAST_MS);
    expect(receipt()).toMatchObject({ message: "queued 3 jobs", open: false });
  });

  it("a newer receipt replaces the older and restarts the clock", () => {
    showToast("first");
    vi.advanceTimersByTime(TOAST_MS - 100);
    showToast("second", { href: "/ledger?q=job_9", subject: "job_9" });
    vi.advanceTimersByTime(200);
    // The first receipt's clock must not close the second one early.
    expect(receipt().open).toBe(true);
    expect(receipt()).toMatchObject({ message: "second", open: true, ledger: { href: "/ledger?q=job_9", subject: "job_9" } });
    vi.advanceTimersByTime(TOAST_MS);
    expect(receipt()).toMatchObject({ message: "second", open: false });
  });

  it("an identical receipt repeated inside its window is a new receipt (distinct seq)", () => {
    showToast("kept 12");
    const first = receipt().seq;
    vi.advanceTimersByTime(1000);
    showToast("kept 12");
    expect(receipt().seq).not.toBe(first);
    expect(new Set([first, receipt().seq]).size).toBe(2);
  });

  it("tells every subscriber, and stops telling one that left", () => {
    let heard = 0;
    const leave = subscribeReceipts(() => heard++);
    showToast("a");
    expect(heard).toBe(1);
    leave();
    showToast("b");
    expect(heard).toBe(1);
  });

  it("the server snapshot is closed", () => {
    expect(noReceipt()).toEqual({ message: "", open: false, seq: 0 });
  });
});

describe("the receipt's voice", () => {
  it("hands the announcer the toast text, politely, and nothing while closed", () => {
    const spoken: string[] = [];
    const q = createAnnouncerQueue({ polite: (t) => spoken.push(t), assertive: () => {}, schedule: (fn) => { fn(); return 0; }, cancel: () => {} });
    showToast("queued 3 jobs");
    const a = receiptAnnouncement(receipt());
    expect(a).toEqual({ key: `toast:${receipt().seq}`, text: "queued 3 jobs" });
    if (a !== null) q.announce(a);
    expect(spoken).toContain("queued 3 jobs");
    vi.advanceTimersByTime(TOAST_MS);
    expect(receiptAnnouncement(receipt())).toBeNull();
    expect(receiptAnnouncement(noReceipt())).toBeNull();
  });

  it("an identical repeat is a new announcement", () => {
    showToast("kept");
    const one = receiptAnnouncement(receipt());
    showToast("kept");
    expect(receiptAnnouncement(receipt())?.key).not.toBe(one?.key);
  });
});
