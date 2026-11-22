// KERNEL - the operator's door to the store's own state.
//
//   node pipeline/kernel.mts migrations status [--json]
//   node pipeline/kernel.mts migrations clear <module> [--json]
//   node pipeline/kernel.mts storage --store <path> [--json]
//   node pipeline/kernel.mts verify --store <path> [--json]
//
//   node pipeline/kernel.mts receipts list --store <path> [--json]
//   node pipeline/kernel.mts receipts interrupt <scope> --store <path> --server-stopped
//   node pipeline/kernel.mts receipts release <scope> <key> --store <path> [--mode dry|live]
//
// `receipts` is the road back for a paid call a death left behind. `list` shows the claims that
// block a key (pending, interrupted) with when they were claimed. `interrupt` names a scope's
// pending claims interrupted: the operator asserts nothing is running (--server-stopped), because
// no process records who holds a claim. `release` takes an interrupted claim back so the key may
// spend again, appending `receipt.released` as the operator. Release is the only such road.
//
// `storage` and `verify` open the store READ-ONLY (the engine refuses a write on that handle) and
// change nothing. They name a store with --store; without one they refuse, naming the operator's
// path, unless --yes-operator-store says it is that file that is meant.
//
// `status` lists the migration failure marks standing in the store, each with the step that failed
// and its error, and the newest pre-migration snapshot beside the store. A standing mark refuses
// every open (packages/kernel/src/migrate.ts), so the app, the worker and every CLI stop at it;
// `clear` removes one module's mark after the cause is fixed, and the next open migrates again.
//
// THE STORE: GRAVITONE_STORE_PATH, else the app's own (lib/kernelProcess.ts `storeLocation`).
// It is opened WITHOUT migrating, which is the point: the store a mark refuses is still readable here.
// EXIT 0 ok · 1 nothing to clear · 2 usage or the store could not be read.

import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

const USAGE = "usage: node pipeline/kernel.mts migrations status [--json] | migrations clear <module> [--json] | storage|verify [--store <path> [--yes-operator-store]] [--json] | receipts list | receipts interrupt <scope> --server-stopped | receipts release <scope> <key> [--mode dry|live] (each with --store <path>)";

let parsed;
try {
  parsed = parseArgs({ args: process.argv.slice(2), options: { json: { type: "boolean" }, store: { type: "string" }, "yes-operator-store": { type: "boolean" }, "server-stopped": { type: "boolean" }, mode: { type: "string" } }, allowPositionals: true, strict: true });
} catch (e) {
  console.error(`kernel: ${e instanceof Error ? e.message : String(e)}\n${USAGE}`);
  process.exit(2);
}
const json = parsed.values.json === true;
const [area, verb, module, ...extra] = parsed.positionals;
const out = (human: string, doc: unknown): void => console.log(json ? JSON.stringify(doc, null, 2) : human);

if (area === "storage" || area === "verify") {
  if (verb !== undefined || module !== undefined) {
    console.error(USAGE);
    process.exit(2);
  }
  process.exit(await readOnlyDoor(area, parsed.values.store, parsed.values["yes-operator-store"] === true));
}

if (area === "receipts") {
  const shaped = (verb === "list" && module === undefined) || (verb === "interrupt" && module !== undefined && extra.length === 0) || (verb === "release" && module !== undefined && extra.length === 1);
  const mode = parsed.values.mode;
  if (!shaped || (mode !== undefined && mode !== "dry" && mode !== "live")) {
    console.error(USAGE);
    process.exit(2);
  }
  process.exit(await receiptsDoor(verb ?? "", module, extra[0], parsed.values.store, parsed.values["yes-operator-store"] === true, parsed.values["server-stopped"] === true, mode));
}

if (area !== "migrations" || extra.length > 0 || !((verb === "status" && module === undefined) || (verb === "clear" && module !== undefined))) {
  console.error(USAGE);
  process.exit(2);
}

const { storeLocation } = await import("../lib/kernelProcess.ts");
const { openStore } = await import("../packages/kernel/src/store.ts");
const { clearMigrationFailure, migrationMarks, newestSnapshot } = await import("../packages/kernel/src/migrate.ts");

const location = storeLocation();
if (location !== ":memory:" && !existsSync(location)) {
  console.error(`kernel: no store at ${location}`);
  process.exit(2);
}
const opened = openStore(location);
if (!opened.ok) {
  console.error(`kernel: cannot open ${location}: ${opened.error.message}`);
  process.exit(2);
}
const store = opened.value;
let code = 0;
try {
  const marks = migrationMarks(store);
  if (!marks.ok) throw marks.error;
  if (verb === "status") {
    const snapshot = newestSnapshot(store);
    out(
      marks.value.length === 0
        ? `no migration failure mark stands in ${location}`
        : [...marks.value.map((m) => `${m.module} v${m.version} failed at ${m.at}: ${m.reason}`), snapshot === undefined ? "no pre-migration snapshot beside the store" : `newest pre-migration snapshot: ${snapshot}`].join("\n"),
      { location, marks: marks.value, ...(snapshot === undefined ? {} : { snapshot }) },
    );
  } else {
    const cleared = clearMigrationFailure(store, module ?? "");
    if (!cleared.ok) throw cleared.error;
    out(cleared.value ? `cleared the ${module} mark; the next open migrates again` : `no mark stands for ${module}`, { location, module, cleared: cleared.value });
    code = cleared.value ? 0 : 1;
  }
} catch (e) {
  console.error(`kernel: ${e instanceof Error ? e.message : String(e)}`);
  code = 2;
} finally {
  store.close();
}
process.exitCode = code;

/** `storage` and `verify`: a read-only open of --store (or the operator's, when told so), and one report. */
async function readOnlyDoor(which: "storage" | "verify", given: string | undefined, yes: boolean): Promise<number> {
  const { storeLocation: operatorStore } = await import("../lib/kernelProcess.ts");
  const { openReadOnly, renderStorage, storageReport, verifyLedger } = await import("../packages/kernel/src/storage.ts");
  const location = given ?? operatorStore();
  if (given === undefined && !yes) {
    console.error(`kernel: no --store given. The default is the operator's store, ${location}; pass --store <path>, or --yes-operator-store to read that one (read-only).`);
    return 2;
  }
  if (location !== ":memory:" && !existsSync(location)) {
    console.error(`kernel: no store at ${location}`);
    return 2;
  }
  const opened = openReadOnly(location);
  if (!opened.ok) {
    console.error(`kernel: ${opened.error.message}`);
    return 2;
  }
  try {
    if (which === "storage") {
      const r = storageReport(opened.value.reader);
      if (!r.ok) throw r.error;
      out(renderStorage(location, r.value), { location, ...r.value });
      return 0;
    }
    const v = verifyLedger(opened.value.reader);
    if (!v.ok) throw v.error;
    const report = v.value;
    out(report.state === "intact" ? `ok: ${report.count} events, chain intact` : `broken at seq ${report.seq}: ${report.reason}`, { location, ...report });
    return report.state === "intact" ? 0 : 1;
  } catch (e) {
    console.error(`kernel: ${e instanceof Error ? e.message : String(e)}`);
    return 2;
  } finally {
    opened.value.close();
  }
}

/** `receipts`: a list is read-only; interrupt and release write, and name their store as plainly. */
async function receiptsDoor(verb: string, scope: string | undefined, key: string | undefined, given: string | undefined, yes: boolean, serverStopped: boolean, mode: "dry" | "live" | undefined): Promise<number> {
  const { storeLocation: operatorStore } = await import("../lib/kernelProcess.ts");
  const { openReadOnly } = await import("../packages/kernel/src/storage.ts");
  const { interruptPending, releaseInterrupted, stuckReceipts } = await import("../packages/kernel/src/pricing/receipts.ts");
  const location = given ?? operatorStore();
  if (given === undefined && !yes) {
    console.error(`kernel: no --store given. The default is the operator's store, ${location}; pass --store <path>, or --yes-operator-store to use that one.`);
    return 2;
  }
  if (location !== ":memory:" && !existsSync(location)) {
    console.error(`kernel: no store at ${location}`);
    return 2;
  }
  const operator = { kind: "operator", id: "operator" } as const;
  if (verb === "list") {
    const ro = openReadOnly(location);
    if (!ro.ok) {
      console.error(`kernel: ${ro.error.message}`);
      return 2;
    }
    try {
      const rows = stuckReceipts(ro.value.reader);
      out(rows.length === 0 ? "no receipt is pending or interrupted" : rows.map((r) => `${r.state.padEnd(11)} ${r.mode.padEnd(4)} ${r.scope}/${r.key}  claimed ${r.claimedAt}`).join("\n"), { location, receipts: rows });
      return 0;
    } catch (e) {
      console.error(`kernel: ${e instanceof Error ? e.message : String(e)}`);
      return 2;
    } finally {
      ro.value.close();
    }
  }
  if (verb === "interrupt" && !serverStopped) {
    console.error(`kernel: interrupt names every pending claim in ${scope ?? ""} interrupted, which is only true when nothing is running a call there; stop the server and the workers, then pass --server-stopped.`);
    return 2;
  }
  const { openStore } = await import("../packages/kernel/src/store.ts");
  const opened = openStore(location);
  if (!opened.ok) {
    console.error(`kernel: cannot open ${location}: ${opened.error.message}`);
    return 2;
  }
  try {
    if (verb === "interrupt") {
      const r = opened.value.tx((t) => interruptPending(t, operator, scope));
      if (!r.ok) throw r.error;
      out(r.value.length === 0 ? `no pending claim in ${scope ?? ""}` : r.value.map((k) => `interrupted ${k.mode} ${k.scope}/${k.key}`).join("\n"), { location, interrupted: r.value });
      return r.value.length === 0 ? 1 : 0;
    }
    const r = opened.value.tx((t) => releaseInterrupted(t, scope ?? "", key ?? "", operator, mode));
    if (!r.ok) {
      console.error(`kernel: ${r.error.message}`);
      return r.error.code === "not-found" ? 1 : 2;
    }
    out(`released ${r.value.mode} ${r.value.scope}/${r.value.key}; the key may spend again`, { location, released: r.value });
    return 0;
  } catch (e) {
    console.error(`kernel: ${e instanceof Error ? e.message : String(e)}`);
    return 2;
  } finally {
    opened.value.close();
  }
}
