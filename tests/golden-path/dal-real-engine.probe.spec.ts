// LANE — REPO-TESTING AGAINST A REAL ENGINE (dynamic).
//
// Registry: data-access / repo-testing.
//
// WHAT WAS MISSING. Every one of this repo's probes was Node-context and not one
// of them opened a database. lib/studioDb.ts is the whole persistence layer —
// four stores, three indexes, an upgrade path, a versionchange handler and a
// hand-written error classifier — and its round-trip fidelity was asserted
// nowhere. So was the load-bearing STRING COUPLING between studioDb's own
// rejection text and stepStore's `classify()`, which is the only thing that turns
// a two-tab version mismatch into the `blocked` kind the notification bell knows
// how to explain. A rename on either side would have broken it silently and no
// test anywhere would have noticed.
//
// `fake-indexeddb` is a real implementation of the IndexedDB specification, not a
// mock of this repo's calls: it runs the actual `openDb`, the actual upgrade
// callbacks, the actual index queries and the actual transaction semantics —
// including abort-on-error, which is what several of the guarantees below rest
// on. What it is NOT is Chrome: quota behaviour and the browser's own
// `QuotaExceededError` are out of reach here and stay so, and the probe says so
// rather than implying coverage it does not have.
//
// The import below has a SIDE EFFECT — it installs the engine on globalThis
// before any module under test reads `indexedDB` — so it must come first, and it
// must be the `auto` entry point.
import "fake-indexeddb/auto";
import { test, expect } from "@playwright/test";
import {
  ASSETS_STORE,
  BY_PROJECT,
  BY_UID,
  PROJECTS_STORE,
  STEPS_STORE,
  THEMES_STORE,
  UPLOADS_STORE,
  deleteByIndex,
  getByIndex,
  getKeysByIndex,
  getRecord,
  openDb,
  runTx,
} from "@/lib/studioDb";
import {
  lastStorageTrouble,
  onStorageTrouble,
  patchStep,
  readStep,
  SCHEMA_VERSION,
  saveStep,
  __resetSaveSlots,
} from "@/lib/steps";
import { evictIdentity } from "@/lib/identityEviction";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Wipe every store between tests, through the real engine, so one probe's rows
 *  are never another's fixture. The store list is the ENGINE's: a hand-written
 *  one named four stores and missed `uploads` when schema 5 added it. */
async function clearAll() {
  const db = await openDb();
  const stores = [...db.objectStoreNames];
  await runTx(db, stores, "readwrite", (_s, tx) => {
    for (const name of stores) tx.objectStore(name).clear();
  });
}

const project = (id: string, uid: string) => ({ id, uid, title: `Project ${id}`, updatedAt: 1 });

test.beforeEach(async () => {
  __resetSaveSlots();
  await clearAll();
});

// ── The instrument itself ───────────────────────────────────────────────────

test("engine: the database really opens, with every store and index the code declares", async () => {
  const db = await openDb();
  const stores = [...db.objectStoreNames].sort();
  console.log(`[dal] stores=${stores.join(",")}`);
  expect(stores).toEqual([ASSETS_STORE, PROJECTS_STORE, STEPS_STORE, THEMES_STORE, UPLOADS_STORE].sort());

  // The indexes are the reason the by-uid and by-project reads are set-shaped
  // rather than per-id loops, so their existence is part of the contract.
  const tx = db.transaction([...db.objectStoreNames], "readonly");
  expect([...tx.objectStore(PROJECTS_STORE).indexNames]).toContain(BY_UID);
  expect([...tx.objectStore(THEMES_STORE).indexNames]).toContain(BY_UID);
  expect([...tx.objectStore(ASSETS_STORE).indexNames]).toContain(BY_UID);
  expect([...tx.objectStore(STEPS_STORE).indexNames]).toContain(BY_PROJECT);
  tx.abort();
});

test("engine: the per-test wipe empties EVERY store the engine has, not a list of them", async () => {
  // clearAll is what makes "one probe's rows are never another's fixture" true,
  // so it is held to the engine's own store list rather than a hand-written one.
  const db = await openDb();
  const stores = [...db.objectStoreNames];
  await runTx(db, stores, "readwrite", (_s, tx) => {
    for (const name of stores) tx.objectStore(name).put({ id: `seed-${name}`, uid: "u", projectId: "p" });
  });
  await clearAll();
  const left: string[] = [];
  for (const name of stores) if (await getRecord(db, name, `seed-${name}`)) left.push(name);
  console.log(`[dal] wipe covered ${stores.length - left.length}/${stores.length} stores`);
  expect(left, "stores the per-test wipe left rows in").toEqual([]);
});

// ── Round-trip fidelity ─────────────────────────────────────────────────────

test("round-trip: what goes in comes back out, through the real store", async () => {
  const data = {
    topic: "Why Bitcoin price does not rise",
    researched: true,
    nested: { a: [1, 2, 3], b: { c: "deep" } },
    when: new Date(1_700_000_000_000),
  };
  const save = await saveStep("p1", "research", data);
  expect(save.ok).toBe(true);

  const read = await readStep<typeof data & { savedAt: number }>("p1", "research");
  expect(read.ok).toBe(true);
  if (!read.ok) return;
  console.log(`[dal] round-trip savedAt=${typeof read.data?.savedAt}`);
  expect(read.data?.topic).toBe(data.topic);
  // Structured clone, not JSON: nesting survives, and so does a Date as a Date.
  expect(read.data?.nested).toEqual(data.nested);
  expect(read.data?.when instanceof Date).toBe(true);
  expect(read.data?.savedAt).toBeGreaterThan(0);
});

test("round-trip: a never-written key is told apart from a failed read", async () => {
  // These used to be the same `undefined`, and they mean opposite things: a new
  // project, versus a project whose work is on disk and out of reach.
  const r = await readStep("p-never", "script");
  expect(r.ok).toBe(true);
  if (r.ok) expect(r.data).toBe(undefined);
});

// ── The by-uid / by-project predicates ──────────────────────────────────────

test("predicates: by-uid returns THIS account's rows and no others", async () => {
  const db = await openDb();
  await runTx(db, PROJECTS_STORE, "readwrite", (store) => {
    store.put(project("a1", "uid-a"));
    store.put(project("a2", "uid-a"));
    store.put(project("b1", "uid-b"));
  });

  const mine = await getByIndex<{ id: string }>(db, PROJECTS_STORE, BY_UID, "uid-a");
  console.log(`[dal] by-uid uid-a -> ${mine.map((p) => p.id).join(",")}`);
  expect(mine.map((p) => p.id).sort()).toEqual(["a1", "a2"]);
  expect(await getByIndex(db, PROJECTS_STORE, BY_UID, "uid-b")).toHaveLength(1);
  // An account with nothing gets an empty list, NOT everything.
  expect(await getByIndex(db, PROJECTS_STORE, BY_UID, "uid-nobody")).toEqual([]);
});

test("predicates: by-project matches the FIELD, so a prefix id cannot catch its neighbour", async () => {
  // This is the property the delete path depends on, and the stated reason the
  // query goes through the index rather than an IDBKeyRange over the
  // `${projectId}:${phase}` key. `p1` is a prefix of `p10`.
  await saveStep("p1", "research", { topic: "one" });
  await saveStep("p1", "script", { topic: "one" });
  await saveStep("p10", "research", { topic: "ten" });

  const db = await openDb();
  const p1 = await getKeysByIndex(db, STEPS_STORE, BY_PROJECT, "p1");
  const p10 = await getKeysByIndex(db, STEPS_STORE, BY_PROJECT, "p10");
  console.log(`[dal] by-project p1 -> ${p1.join(",")} | p10 -> ${p10.join(",")}`);
  expect(p1.sort()).toEqual(["p1:research", "p1:script"]);
  expect(p10).toEqual(["p10:research"]);
});

test("predicates: deleteByIndex removes exactly the keys it reported", async () => {
  await saveStep("p1", "research", { topic: "one" });
  await saveStep("p1", "script", { topic: "one" });
  await saveStep("p10", "research", { topic: "ten" });

  const db = await openDb();
  let reported: IDBValidKey[] = [];
  await runTx(db, STEPS_STORE, "readwrite", (store) => {
    deleteByIndex(store, BY_PROJECT, "p1", (keys) => {
      reported = keys;
    });
  });
  console.log(`[dal] deleteByIndex reported ${reported.length}`);
  expect(reported.sort()).toEqual(["p1:research", "p1:script"]);
  // The number a caller reports is the number the transaction acted on, not an
  // estimate from a separate read.
  expect(await getKeysByIndex(db, STEPS_STORE, BY_PROJECT, "p1")).toEqual([]);
  expect(await getKeysByIndex(db, STEPS_STORE, BY_PROJECT, "p10")).toEqual(["p10:research"]);
});

// ── Transactions are all-or-nothing ─────────────────────────────────────────

test("transactions: a multi-store write that fails commits NOTHING", async () => {
  const db = await openDb();
  await runTx(db, PROJECTS_STORE, "readwrite", (store) => store.put(project("keep", "uid-a")));

  // `add` on an id that already exists raises ConstraintError, which aborts the
  // whole transaction — so the theme written beside it must not survive either.
  let threw = false;
  try {
    await runTx(db, [PROJECTS_STORE, THEMES_STORE], "readwrite", (projects, tx) => {
      tx.objectStore(THEMES_STORE).put({ id: "t1", uid: "uid-a", name: "should not survive" });
      projects.add(project("keep", "uid-a")); // duplicate id
    });
  } catch {
    threw = true;
  }
  console.log(`[dal] aborted tx threw=${threw}`);
  expect(threw).toBe(true);
  expect(await getRecord(db, THEMES_STORE, "t1")).toBe(undefined);
});

// ── The string coupling stepStore.classify() depends on ─────────────────────

test("coupling: studioDb's own rejection text still reaches the `blocked` kind", async () => {
  // THE COUPLING. studioDb rejects a VersionError with a sentence containing
  // "another tab", and stepStore's `classify()` matches that substring to reach
  // `blocked` — the one kind the notification bell explains as a two-tab version
  // mismatch. It is the only source of those words, the match is on prose, and
  // nothing checked it. A reword on either side breaks the bell's best message
  // and degrades it silently to the generic `failed`.
  // Take EVERY sentence studioDb rejects with — not only the ones that happen to
  // contain the magic words. Searching for the words would make this probe agree
  // with itself: a reword on the studioDb side simply drops out of the match, the
  // remaining literals still classify, and the check passes while the coupling is
  // broken. (Measured: that is exactly what the first version of this test did.)
  const src = readFileSync(resolve(__dirname, "../../lib/studioDb.ts"), "utf8");
  const rejections = [...src.matchAll(/new Error\(\s*"([^"]+)"/g)].map((m) => m[1]);
  console.log(`[dal] studioDb rejects with ${rejections.length} distinct sentence(s)`);
  // Instrument assertion: a regex that stopped matching would make every claim
  // below vacuously true.
  expect(rejections.length).toBeGreaterThanOrEqual(4);

  const { reportStorageTrouble } = await import("@/lib/steps");
  const kinds = rejections.map((s) => {
    const kind = reportStorageTrouble("write", "p1", "research", new Error(s)).kind;
    console.log(`[dal] "${s.slice(0, 44)}…" -> ${kind}`);
    return kind;
  });

  // At least one of studioDb's own sentences must still reach `blocked`, and at
  // least one `unavailable`. Those are the two kinds the bell can actually
  // EXPLAIN — "close the other tab", "this session cannot store anything" — and
  // they exist only because these sentences say what they say. Reword either and
  // the failure silently degrades to the generic `failed`, which tells the user
  // nothing and suggests nothing.
  expect(kinds).toContain("blocked");
  expect(kinds).toContain("unavailable");
  // The generic fallbacks ("write failed", "read failed", "could not open
  // storage") are SUPPOSED to be `failed` — they are the catch-alls, and this
  // probe does not demand a kind they never carried.
});

// ── The two guards added on 2026-08-24, now driven end to end ───────────────

test("latest-wins: through the REAL store, the newer keystroke is what lands", async () => {
  // The unit-level ordering rule is pinned elsewhere; this is the end-to-end
  // claim it exists for — two overlapping saves, and the one that reaches disk is
  // the later one, regardless of which finishes first.
  const slow = saveStep("p1", "script", { topic: "OLD — issued first" });
  const fast = saveStep("p1", "script", { topic: "NEW — issued second" });
  const [a, b] = await Promise.all([slow, fast]);

  const read = await readStep<{ topic: string }>("p1", "script");
  expect(read.ok).toBe(true);
  if (!read.ok) return;
  console.log(`[dal] latest-wins landed: "${read.data?.topic}" (first superseded=${"superseded" in a && a.superseded})`);
  expect(read.data?.topic).toBe("NEW — issued second");
  // The abandoned write is a SUCCESS, not a failure — nothing went wrong.
  expect(a.ok).toBe(true);
  expect(b.ok).toBe(true);
  expect("superseded" in a && a.superseded).toBe(true);
});

test("latest-wins: a save superseded while it waits its turn never opens the database", async () => {
  // saveStep's early out is the promise that an overtaken save "does not even open
  // the database". Checked at CALL time it can never fire (the slot was claimed one
  // line earlier), so the check has to run when the save's turn in the issue-order
  // chain comes up. Three saves in one tick: the first two are overtaken while queued.
  const factory = globalThis.indexedDB;
  const real = factory.open.bind(factory);
  let opens = 0;
  factory.open = ((...args: Parameters<IDBFactory["open"]>) => {
    opens++;
    return real(...args);
  }) as IDBFactory["open"];
  try {
    const outcomes = await Promise.all([
      saveStep("p1", "script", { topic: "one" }),
      saveStep("p1", "script", { topic: "two" }),
      saveStep("p1", "script", { topic: "three" }),
    ]);
    const landed = opens;
    console.log(`[dal] three saves in one tick opened the database ${landed} time(s)`);
    expect(outcomes.map((o) => o.ok && "superseded" in o && o.superseded === true)).toEqual([true, true, false]);
    expect(landed, "only the save still newest at its turn may open a connection").toBe(1);
  } finally {
    delete (factory as unknown as { open?: unknown }).open;
  }
  const read = await readStep<{ topic: string }>("p1", "script");
  expect(read.ok && read.data?.topic).toBe("three");
});

test("eviction: through the REAL store, one account's rows go and the other's stay", async () => {
  const db = await openDb();
  await runTx(db, [PROJECTS_STORE, THEMES_STORE, ASSETS_STORE], "readwrite", (projects, tx) => {
    projects.put(project("a1", "uid-a"));
    projects.put(project("a2", "uid-a"));
    projects.put(project("b1", "uid-b"));
    tx.objectStore(THEMES_STORE).put({ id: "t-a", uid: "uid-a" });
    tx.objectStore(THEMES_STORE).put({ id: "t-b", uid: "uid-b" });
    tx.objectStore(ASSETS_STORE).put({ id: "s-a", uid: "uid-a" });
  });
  await saveStep("a1", "research", { topic: "a1 research" });
  await saveStep("a2", "script", { topic: "a2 script" });
  await saveStep("b1", "research", { topic: "b1 research" });

  const report = await evictIdentity("uid-a", "signed-out");
  console.log(
    `[dal] evicted projects=${report.projects} steps=${report.steps} themes=${report.themes} assets=${report.assets}`,
  );
  expect(report.failed).toBe(false);
  expect(report.projects).toBe(2);
  // The steps half is the one that is easy to get wrong: steps are indexed by
  // PROJECT, not by uid, so they are only reachable through the project rows
  // being deleted in the same transaction.
  expect(report.steps).toBe(2);
  expect(report.themes).toBe(1);
  expect(report.assets).toBe(1);

  expect(await getByIndex(db, PROJECTS_STORE, BY_UID, "uid-a")).toEqual([]);
  expect(await getKeysByIndex(db, STEPS_STORE, BY_PROJECT, "a1")).toEqual([]);
  expect(await getKeysByIndex(db, STEPS_STORE, BY_PROJECT, "a2")).toEqual([]);
  // The other account is untouched — rows, steps and all.
  expect(await getByIndex(db, PROJECTS_STORE, BY_UID, "uid-b")).toHaveLength(1);
  expect(await getKeysByIndex(db, STEPS_STORE, BY_PROJECT, "b1")).toEqual(["b1:research"]);
  expect(await getRecord(db, THEMES_STORE, "t-b")).not.toBe(undefined);
});

test("eviction: no orphans — nothing survives that nothing can reach", async () => {
  // The specific way a half-committed wipe hurts: an account's steps left behind
  // with no project row to find them by. No surface lists them and no future
  // eviction finds them, because the by-uid rows they were reachable through are
  // gone. So after a wipe, every remaining step must belong to a project that
  // still exists.
  const db = await openDb();
  await runTx(db, PROJECTS_STORE, "readwrite", (store) => {
    store.put(project("a1", "uid-a"));
    store.put(project("b1", "uid-b"));
  });
  await saveStep("a1", "research", { topic: "a" });
  await saveStep("b1", "research", { topic: "b" });

  await evictIdentity("uid-a", "account-switched");

  const remainingProjects = new Set(
    (await getByIndex<{ id: string }>(db, PROJECTS_STORE, BY_UID, "uid-b")).map((p) => p.id),
  );
  const allSteps = await new Promise<{ projectId: string }[]>((resolve, reject) => {
    const req = db.transaction(STEPS_STORE, "readonly").objectStore(STEPS_STORE).getAll();
    req.onsuccess = () => resolve(req.result as { projectId: string }[]);
    req.onerror = () => reject(req.error);
  });
  console.log(`[dal] after eviction: ${allSteps.length} step(s), ${remainingProjects.size} project(s)`);
  for (const s of allSteps) expect(remainingProjects.has(s.projectId)).toBe(true);
});

// A READ THAT FAILS IS NOT A KEY THAT WAS NEVER WRITTEN.
//
// Measured gap, 2026-08-29: this file drove the store hard and never once made an
// operation FAIL. Every assertion above rests on the happy path plus synthesised
// error STRINGS — so the branch that matters most, the one where the disk says no,
// was the branch nothing exercised.
//
// It mattered because the two outcomes were indistinguishable through the retired `loadStep`,
// which returned the seeded default for both, and the surfaces above it then mark
// themselves hydrated and let their save effect fire. That is the sequence
// `frames/useFrames.ts` describes as a whole cut destroyed by a transient quota
// error nobody saw: read fails, surface reads empty, surface saves empty, the
// record that was on disk a moment ago is gone.
//
// The failure is injected at the ENGINE, not at our own wrapper: `indexedDB.open`
// is replaced with one that returns a request which errors. That exercises the
// real `openDb` rejection path and the real `classify()` on the way out, rather
// than asserting that a stub we wrote returns what we told it to.
test("honesty: a read that FAILS is distinguishable from a key that was never written", async () => {
  const realOpen = indexedDB.open.bind(indexedDB);

  // Baseline on the same key, through the real engine: absent, and reported ok.
  const absent = await readStep("p-honesty", "research");
  expect(absent.ok, "an absent key is a successful read of nothing").toBe(true);

  const troubles: string[] = [];
  const stop = onStorageTrouble(() => {
    const t = lastStorageTrouble();
    if (t) troubles.push(t.kind);
  });

  // @ts-expect-error — deliberately replacing the engine entrypoint for one call.
  indexedDB.open = () => {
    const req: Record<string, unknown> = { error: new Error("read failed — the engine refused"), result: undefined };
    queueMicrotask(() => (req.onerror as (() => void) | undefined)?.());
    return req;
  };

  let failed: Awaited<ReturnType<typeof readStep>>;
  try {
    failed = await readStep("p-honesty", "research");
  } finally {
    indexedDB.open = realOpen;
    stop();
  }

  expect(failed.ok, "a failed read must NOT report success").toBe(false);
  expect(troubles.length, "a failed read must reach the trouble channel").toBeGreaterThan(0);
  console.log(`[dal] failed read -> ok=${failed.ok}, trouble kinds: ${troubles.join(",")}`);

  // The collapse v1's `loadStep` performed (the seeded default for BOTH outcomes) is gone from the
  // door: the two outcomes now differ in their very shape, a success carrying `data` and a failure
  // carrying a `trouble`, so a caller cannot write after a failed read without branching on it.
  // This is why `_shared/useLoadFor.ts`'s `useStepFor` refuses to mark a surface hydrated when
  // the read failed.
  expect("trouble" in failed && !("data" in failed), "a failed read carries a trouble and no data").toBe(true);
  expect("data" in absent && !("trouble" in absent), "an absent key carries data and no trouble").toBe(true);
  const readable = await readStep("p-honesty", "research");
  expect(readable.ok, "the engine is restored for the rest of the file").toBe(true);
});

// EVERY RECORD THIS BUILD WRITES CAN SAY WHAT SHAPE IT IS.
//
// The stamp is inert — nothing branches on `v` yet, by design, because there is
// only one version in existence. That is exactly why it needs a test: an inert
// field with no reader is the kind of thing a later tidy-up deletes, and deleting
// it silently restores the ambiguity it exists to end. Records written before the
// stamp carry no `v` and are v1 by policy
// (.vault/Architect/decisions/2026-08-29-persisted-payload-versioning.md).
test("versioning: a written record carries its schema version, alongside savedAt", async () => {
  await saveStep("p-ver", "research", { topic: "versioned", researched: false });

  const out = await readStep<{ topic: string; savedAt: number; v: number }>("p-ver", "research");
  expect(out.ok).toBe(true);
  if (!out.ok) return;

  expect(out.data?.topic, "the payload still round-trips").toBe("versioned");
  expect(out.data?.savedAt, "savedAt is still stamped").toBeGreaterThan(0);
  expect(out.data?.v, "the record names its schema version").toBe(SCHEMA_VERSION);
  console.log(`[dal] written record: v=${out.data?.v}, savedAt=${out.data?.savedAt}`);
});

// ── The issue-order chain (lib/steps/saveOrder.ts inIssueOrder) ──────────────

const merge = (extra: object) => (stored: unknown) => ({ put: { ...(stored as object), ...extra } });

/** Run `body` with the FIRST indexedDB.open slowed by 20ms (its success handler is held back). A
 *  save issued first then reaches its transaction after an operation issued second could, so only
 *  the chain keeps the issue order; without a slow first open the engine happens to be FIFO and
 *  the chain is never exercised. */
async function slowFirstOpen<T>(body: () => Promise<T>): Promise<T> {
  const factory = globalThis.indexedDB;
  const real = factory.open.bind(factory);
  let n = 0;
  factory.open = ((...args: Parameters<IDBFactory["open"]>) => {
    const req = real(...args);
    if (n++ === 0) {
      let held: ((this: IDBOpenDBRequest, ev: Event) => unknown) | null = null;
      Object.defineProperty(req, "onsuccess", { configurable: true, get: () => null, set: (fn) => void (held = fn) });
      req.addEventListener("success", (ev) => void setTimeout(() => held?.call(req, ev), 20));
    }
    return req;
  }) as IDBFactory["open"];
  try {
    return await body();
  } finally {
    delete (factory as unknown as { open?: unknown }).open;
  }
}

test("issue order: a patch issued in the same tick as a save merges onto what the save wrote", async () => {
  const { s, p } = await slowFirstOpen(async () => {
    const save = saveStep("p-order", "script", { a: 1 });
    const patch = patchStep("p-order", "script", merge({ b: 2 }));
    const [s, p] = await Promise.all([save, patch]);
    return { s, p };
  });
  expect(s.ok && p.ok).toBe(true);
  const read = await readStep<{ a?: number; b?: number }>("p-order", "script");
  expect(read.ok && { a: read.data?.a, b: read.data?.b }).toEqual({ a: 1, b: 2 });
});

test("issue order: two patches issued in one tick, behind a save, both land", async () => {
  const [x, y] = await slowFirstOpen(async () => {
    void saveStep("p-two", "script", { base: true });
    return Promise.all([patchStep("p-two", "script", merge({ x: 1 })), patchStep("p-two", "script", merge({ y: 2 }))]);
  });
  expect(x).toEqual({ ok: true, wrote: true });
  expect(y).toEqual({ ok: true, wrote: true });
  const read = await readStep<{ base?: boolean; x?: number; y?: number }>("p-two", "script");
  expect(read.ok && { base: read.data?.base, x: read.data?.x, y: read.data?.y }).toEqual({ base: true, x: 1, y: 2 });
});

test("patch: a decide that throws writes nothing and reports a failed trouble", async () => {
  await saveStep("p-throw", "script", { keep: "me" });
  const out = await patchStep("p-throw", "script", () => {
    throw new Error("decide refused");
  });
  expect(out.ok).toBe(false);
  if (!out.ok) expect(out.trouble.kind).toBe("failed");
  expect(lastStorageTrouble()?.kind).toBe("failed");
  const read = await readStep<{ keep?: string }>("p-throw", "script");
  expect(read.ok && read.data?.keep).toBe("me");
});

test("issue order: a read issued after a save in the same tick sees the save", async () => {
  // Twenty keys: the read-your-write claim is about call order, not one lucky run.
  const misses: string[] = [];
  for (let i = 0; i < 20; i++) {
    const k = `p-ryw-${i}`;
    void saveStep(k, "script", { n: i });
    const r = await readStep<{ n?: number }>(k, "script");
    if (!(r.ok && r.data?.n === i)) misses.push(k);
  }
  expect(misses).toEqual([]);
});


// A SUBSCRIBER THAT THROWS IS NOT THE WRITER'S PROBLEM. saveStep never rejects, and a write
// that landed is not reported as one that failed because a listener threw while being told.
test("listeners: a throwing trouble listener neither rejects a failed save nor fails a landed one", async () => {
  const realOpen = indexedDB.open.bind(indexedDB);
  const quiet = console.error;
  console.error = () => {};
  const stop = onStorageTrouble(() => {
    throw new Error("listener refused");
  });
  try {
    // @ts-expect-error — deliberately replacing the engine entrypoint for one call.
    indexedDB.open = () => {
      const req: Record<string, unknown> = { error: new Error("write failed — the engine refused"), result: undefined };
      queueMicrotask(() => (req.onerror as (() => void) | undefined)?.());
      return req;
    };
    let rejected = false;
    let failed: Awaited<ReturnType<typeof saveStep>> | undefined;
    try {
      failed = await saveStep("p-listener", "script", { n: 1 });
    } catch {
      rejected = true;
    } finally {
      indexedDB.open = realOpen;
    }
    expect(rejected, "a failed save resolves, it does not reject").toBe(false);
    expect(failed?.ok).toBe(false);
    expect(lastStorageTrouble()?.projectId).toBe("p-listener");
    // The next write to the same step lands and clears the trouble: the listener is told, throws,
    // and the outcome is still the write's.
    const landed = await saveStep("p-listener", "script", { n: 2 });
    expect(landed).toEqual({ ok: true });
    expect(lastStorageTrouble()).toBeNull();
    const read = await readStep<{ n?: number }>("p-listener", "script");
    expect(read.ok && read.data?.n).toBe(2);
  } finally {
    indexedDB.open = realOpen;
    console.error = quiet;
    stop();
  }
});
