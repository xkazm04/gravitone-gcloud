import { DatabaseSync } from "node:sqlite";

import { err, ok, type Result } from "@gt/domain/errors";
import { EVENT_COLUMNS, verifyRows, type VerifyReport } from "./events.ts";
import type { Reader, Row } from "./store.ts";

// THE STORE'S STORAGE, REPORTED. Nothing told the operator how large the store is or which table
// carries the weight: the events table forbids deletes (its triggers), so it only grows, and the
// first anyone learns of a size problem is a slow open. This reads; it never prunes and never
// writes. Every figure names how it was measured (`basis`), because a number without its method
// is a claim: "dbstat" is the engine's own page accounting, "count" a COUNT(*), "pragma" a page
// counter, and "estimate" a share of the file by row count - labelled, for an engine built without
// the dbstat virtual table.

export type Basis = "dbstat" | "estimate" | "pragma" | "count";

export type TableUse = {
  readonly table: string;
  readonly rows: number;
  readonly rowsBasis: "count";
  /** The table's own pages plus its indexes'. */
  readonly bytes: number;
  readonly indexBytes: number;
  readonly bytesBasis: "dbstat" | "estimate";
  /** Of the summed table bytes, 0..1. */
  readonly share: number;
};

export type EventTypeUse = { readonly type: string; readonly count: number };

export type StorageReport = {
  readonly pageSize: number;
  readonly pageCount: number;
  readonly fileBytes: number;
  readonly fileBytesBasis: "pragma";
  readonly freePages: number;
  /** freelist_count / page_count: space the file holds that no row uses. */
  readonly freeShare: number;
  readonly freeBasis: "pragma";
  readonly tables: readonly TableUse[];
  readonly topEventTypes: readonly EventTypeUse[];
  readonly eventTypesBasis: "count";
};

const TOP_EVENT_TYPES = 10;
const quote = (name: string): string => `"${name.replaceAll('"', '""')}"`;
const num = (v: unknown): number => (typeof v === "bigint" ? Number(v) : typeof v === "number" ? v : 0);
const pragma = (r: Reader, name: string): number => num(r.get(`PRAGMA ${name}`)?.[name]);

/** dbstat's bytes per b-tree name, or undefined when this engine was built without it. */
function dbstatBytes(r: Reader): Map<string, number> | undefined {
  try {
    const m = new Map<string, number>();
    for (const row of r.all("SELECT name, sum(pgsize) AS bytes FROM dbstat GROUP BY name")) m.set(String(row["name"]), num(row["bytes"]));
    return m;
  } catch {
    return undefined;
  }
}

export function storageReport(r: Reader): Result<StorageReport> {
  try {
    const pageSize = pragma(r, "page_size");
    const pageCount = pragma(r, "page_count");
    const freePages = pragma(r, "freelist_count");
    const fileBytes = pageSize * pageCount;
    const objects = r.all("SELECT name, type, tbl_name FROM sqlite_schema WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%'");
    const tables = objects.filter((o) => o["type"] === "table").map((o) => String(o["name"]));
    const indexesOf = (t: string): string[] => objects.filter((o) => o["type"] === "index" && o["tbl_name"] === t).map((o) => String(o["name"]));
    const stat = dbstatBytes(r);
    const rowsOf = new Map(tables.map((t) => [t, num(r.get(`SELECT count(*) AS n FROM ${quote(t)}`)?.["n"])]));
    const totalRows = [...rowsOf.values()].reduce((a, b) => a + b, 0);
    const sized = tables.map((t) => {
      if (stat !== undefined) {
        const indexBytes = indexesOf(t).reduce((a, i) => a + (stat.get(i) ?? 0), 0);
        return { table: t, bytes: (stat.get(t) ?? 0) + indexBytes, indexBytes, basis: "dbstat" as const };
      }
      // No dbstat: the file split by row count. A table of wide rows is under-weighed; the label says so.
      const share = totalRows === 0 ? 0 : (rowsOf.get(t) ?? 0) / totalRows;
      return { table: t, bytes: Math.round(fileBytes * share), indexBytes: 0, basis: "estimate" as const };
    });
    const sum = sized.reduce((a, s) => a + s.bytes, 0);
    const rows: TableUse[] = sized
      .map((s) => ({ table: s.table, rows: rowsOf.get(s.table) ?? 0, rowsBasis: "count" as const, bytes: s.bytes, indexBytes: s.indexBytes, bytesBasis: s.basis, share: sum === 0 ? 0 : s.bytes / sum }))
      .sort((a, b) => b.bytes - a.bytes || a.table.localeCompare(b.table));
    const top = tables.includes("events")
      ? r.all("SELECT type, count(*) AS n FROM events GROUP BY type ORDER BY n DESC, type LIMIT ?", TOP_EVENT_TYPES).map((x: Row) => ({ type: String(x["type"]), count: num(x["n"]) }))
      : [];
    return ok({
      pageSize,
      pageCount,
      fileBytes,
      fileBytesBasis: "pragma",
      freePages,
      freeShare: pageCount === 0 ? 0 : freePages / pageCount,
      freeBasis: "pragma",
      tables: rows,
      topEventTypes: top,
      eventTypesBasis: "count",
    });
  } catch (cause) {
    return err("internal", `storage: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}

/** The ledger's chain, walked over a Reader: ok, or the first broken seq (events.ts `verifyRows`). */
export function verifyLedger(r: Reader): Result<VerifyReport> {
  try {
    return ok(verifyRows(r.all(`SELECT ${EVENT_COLUMNS} FROM events ORDER BY seq`)));
  } catch (cause) {
    return err("internal", `verify: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}

/**
 * A store file opened READ-ONLY: the engine refuses every write on this handle, and it does not
 * ask for WAL (openStore's first act) - a reader of a file that is not ours to change. A missing
 * file is `not-found`, never created.
 */
export function openReadOnly(location: string): Result<{ readonly reader: Reader; close(): void }> {
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(location, { readOnly: true });
  } catch (cause) {
    return err("unavailable", `store: cannot open ${location} read-only: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
  const reader: Reader = { at: new Date().toISOString(), get: (sql, ...p) => db.prepare(sql).get(...p), all: (sql, ...p) => db.prepare(sql).all(...p) };
  return ok({ reader, close: () => db.close() });
}

const mb = (b: number): string => `${(b / 1_048_576).toFixed(2)} MB`;
const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

/** The report as the operator reads it; each figure's basis is printed beside it. */
export function renderStorage(location: string, r: StorageReport): string {
  const lines = [
    `${location}: ${mb(r.fileBytes)} (${r.pageCount} pages of ${r.pageSize}; basis ${r.fileBytesBasis})`,
    `free pages: ${r.freePages} = ${pct(r.freeShare)} of the file (basis ${r.freeBasis})`,
    "tables, by bytes (rows: count):",
    ...r.tables.map((t) => `  ${t.table.padEnd(28)} ${String(t.rows).padStart(9)} rows  ${mb(t.bytes).padStart(10)}  ${pct(t.share).padStart(6)}  (${t.bytesBasis}${t.bytesBasis === "estimate" ? ": file split by row count, not measured" : `, ${mb(t.indexBytes)} in indexes`})`),
    `top event types (basis ${r.eventTypesBasis}):`,
    ...r.topEventTypes.map((e) => `  ${e.type.padEnd(34)} ${String(e.count).padStart(9)}`),
  ];
  return lines.join("\n");
}
