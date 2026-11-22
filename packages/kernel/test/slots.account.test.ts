import { afterAll, afterEach, describe, expect, it } from "vitest";
import type { Result } from "@gt/domain/errors";
import { kernelModules } from "../src/kernel.ts";
import { migrate } from "../src/migrate.ts";
import { openStore } from "../src/store.ts";
import { recordPublication } from "../src/slots/outcome.ts";
import { getSlot, priorPublicationIn } from "../src/slots/read.ts";
import { slotsMigrations } from "../src/slots/schema.ts";
import { sweep } from "../src/slots/sweep.ts";
import { createSlot } from "../src/slots/write.ts";
import { must, scratch } from "./helpers.ts";
import { at, draft, facts, ITEM, ME, OP, PUBLISHER, world, type World } from "./slots.fixture.ts";

// THE CHANNEL FLEET (spark youtube-channel-fleet WP1): a slot names the YouTube channel ACCOUNT
// that publishes it, and the holding rule moves from "one item per channel" to "one item per
// channel account" - the same export may go out on two of the operator's channels, once on each.
// The legacy environment account (no `account` key) is one account of its own. The migration
// (./schema.ts step 5) carries a calendar written before the fleet across unchanged.

const tmp = scratch("slotaccount");
afterAll(() => tmp.dispose());
let open: World[] = [];
afterEach(() => {
  for (const w of open) w.k.close();
  open = [];
});
let n = 0;
const fresh = (): World => {
  const w = world(tmp.dir, `a${++n}`);
  open.push(w);
  return w;
};
const code = <T>(r: Result<T>): string | null => (r.ok ? null : r.error.code);
const LIVE = { platformId: "yt-live", visibility: "private" as const, dry: false, publishedAt: at(2) };
const A = "yt:sidequest";
const B = "yt:night.ledger";

/** Create, claim and land one live publication of ITEM on youtube as `account`. */
function publishAs(w: World, account: string | undefined): Result<{ slotId: string; publicationId: string }> {
  const s = createSlot(w.k.store, draft(account === undefined ? {} : { account }), OP);
  if (!s.ok) return s;
  const c = must(sweep(w.k.store, facts(), { claim: true, holder: ME, alive: () => true })).claimed.find((x) => x.slot.id === s.value.slot.id);
  if (c === undefined) throw new Error(`slot ${s.value.slot.id} was not claimed`);
  const landed = recordPublication(w.k.store, c.slot.id, c.fence, LIVE, PUBLISHER);
  return landed.ok ? { ok: true, value: { slotId: c.slot.id, publicationId: landed.value.publication.id } } : landed;
}

describe("one item per channel account", () => {
  it("the same export is scheduled on two accounts and the legacy one; twice on one account is refused, naming it", () => {
    const { k } = fresh();
    const onA = must(createSlot(k.store, draft({ account: A }), OP)).slot;
    expect(onA.account).toBe(A);
    expect(must(createSlot(k.store, draft({ account: B }), OP)).slot.account).toBe(B);
    const legacy = must(createSlot(k.store, draft(), OP)).slot;
    expect(legacy).not.toHaveProperty("account");
    const again = createSlot(k.store, draft({ account: A }), OP);
    expect(code(again)).toBe("conflict");
    expect(again.ok ? "" : again.error.message).toBe(`${ITEM} is already on youtube as ${A} (slot ${onA.id}, scheduled for ${onA.at})`);
    expect(code(createSlot(k.store, draft(), OP))).toBe("conflict");
    expect(must(getSlot(k.store, onA.id)).slot.account).toBe(A);
  });

  it("publishes once per account: a live upload on each, a second on one is refused in v1's words with the account", () => {
    const w = fresh();
    const a = must(publishAs(w, A));
    const b = must(publishAs(w, B));
    const legacy = must(publishAs(w, undefined));
    const read = (account: string | undefined) => must(w.k.store.read((r) => priorPublicationIn(r, ITEM, "youtube", false, account)))?.id;
    expect([read(A), read(B), read(undefined)]).toEqual([a.publicationId, b.publicationId, legacy.publicationId]);
    expect(read("yt:other")).toBeUndefined();
    expect(code(createSlot(w.k.store, draft({ account: A }), OP))).toBe("conflict");
  });

  it("the store refuses what the driver would: a second holder on one account, and a column that disagrees with its record", () => {
    const w = fresh();
    const s = must(createSlot(w.k.store, draft({ account: A }), OP)).slot;
    const rec = { ...s, id: "sl-twin" };
    const twin = w.k.store.tx((t) =>
      t.run("INSERT INTO slots (id, item, channel, at, state, rev, account, record, created_at, updated_at) VALUES ('sl-twin', ?, 'youtube', ?, 'scheduled', 1, ?, ?, ?, ?)", ITEM, s.at, A, JSON.stringify(rec), t.at, t.at),
    );
    expect(code(twin)).toBe("conflict");
    expect(code(w.k.store.tx((t) => t.run("UPDATE slots SET account = ? WHERE id = ?", B, s.id)))).not.toBeNull();
    expect(code(w.k.store.tx((t) => t.run("UPDATE slots SET account = NULL WHERE id = ?", s.id)))).not.toBeNull();
  });
});

describe("a reel draft's youtube kind", () => {
  it("rides in the record only: written, read back through the row, on the create event, and absent for a slot without one", () => {
    const w = fresh();
    const s = must(createSlot(w.k.store, draft({ account: A, youtubeKind: "short" }), OP)).slot;
    expect(s.youtubeKind).toBe("short");
    expect(must(getSlot(w.k.store, s.id)).slot.youtubeKind).toBe("short");
    const rec = must(w.k.store.read((r) => r.get("SELECT json_extract(record, '$.youtubeKind') AS k FROM slots WHERE id = ?", s.id)));
    expect(rec?.["k"]).toBe("short");
    const ev = must(w.k.store.read((r) => r.get("SELECT json_extract(data, '$.account') AS account, json_extract(data, '$.youtubeKind') AS kind FROM events WHERE type = 'slot.create' AND subject_id = ?", s.id)));
    expect(ev).toEqual({ account: A, kind: "short" });
    const plain = must(createSlot(w.k.store, draft({ libraryItemId: "video:export:0b1c2d3e-4f50-4617-8a9b-cafe0000cccc" }), OP)).slot;
    expect(must(getSlot(w.k.store, plain.id)).slot).not.toHaveProperty("youtubeKind");
    expect(code(createSlot(w.k.store, draft({ channel: "tiktok", youtubeKind: "video" }), OP))).toBe("invalid");
  });
});

describe("the fleet migration", () => {
  it("carries a calendar written before it: an old slot keeps holding its item for the legacy account, and frees it for an account", () => {
    const modules = must(kernelModules()).map((m) => (m.module === "slots" ? { ...m, steps: slotsMigrations.steps.slice(0, 4) } : m));
    const store = must(openStore(`${tmp.dir}/prefleet.sqlite`));
    must(migrate(store, modules, { snapshotDir: tmp.dir }));
    const rec = { id: "sl-old", libraryItemId: ITEM, channel: "youtube", at: at(30), state: "scheduled", title: "Old", description: "", tags: [] };
    must(store.tx((t) => t.run("INSERT INTO slots (id, item, channel, at, state, rev, record, created_at, updated_at) VALUES ('sl-old', ?, 'youtube', ?, 'scheduled', 1, ?, ?, ?)", ITEM, rec.at, JSON.stringify(rec), t.at, t.at)));
    const report = must(migrate(store, must(kernelModules()), { snapshotDir: tmp.dir }));
    expect(report.applied).toEqual([{ module: "slots", version: 5 }]);
    expect(must(getSlot(store, "sl-old")).slot).not.toHaveProperty("account");
    expect(code(createSlot(store, draft(), OP))).toBe("conflict");
    expect(must(createSlot(store, draft({ account: A }), OP)).slot.account).toBe(A);
    store.close();
  });
});
