import { err, ok, type Result } from "@gt/domain/errors";
import type { MetricSnapshot, Publication } from "@gt/domain/publication";
import type { Channel } from "@gt/domain/slot";
import type { SlotState } from "@gt/domain/slot.machine";
import type { Param, Reader, Store } from "../store.ts";
import { readPublicationRow, readSlotRow, readSnapshotRow, SLOT_COLUMNS, type SlotRow } from "./schema.ts";

// THE CALENDAR, READ - and only read. v1's `listSlots` swept before it answered (a GET that
// marked slots missed and claims failed: "a GET writes", the Phase 2 note's carried defect);
// here a read is a read transaction (`query_only`), so it cannot, and the sweep runs only in
// the worker's tick and the CLI (COMMON decision 2). A slot overdue since the last tick reads
// `scheduled` until the next one - the rail draws that honestly as overdue.

export function readSlotIn(r: Reader, id: string): SlotRow | undefined {
  const row = r.get(`SELECT ${SLOT_COLUMNS} FROM slots WHERE id = ?`, id);
  return row === undefined ? undefined : readSlotRow(row);
}

export type SlotQuery = {
  /** ISO bounds on the slot's time, inclusive from, exclusive to. */
  readonly from?: string;
  readonly to?: string;
  readonly states?: readonly SlotState[];
  /** One item on one channel - the clash check's question, so it never reads the whole calendar. */
  readonly item?: string;
  readonly channel?: Channel;
  /** The earliest `limit` rows (the order below), so a caller that wants one never decodes the calendar. */
  readonly limit?: number;
};

/**
 * An instant in the one shape the `at` column holds (toISOString's: ms, Z), which is what makes
 * its TEXT order and its bounds the instant's. The door admits "12:00:00Z" and "12:00:00.5Z"
 * too, and those sort after "12:00:00.000Z" ('Z' > '.'), so every writer and every bound goes
 * through this - as the v1 import's `iso` already did. Unparseable text is left for the door.
 */
export function instantOf(s: string): string {
  const t = Date.parse(s);
  return Number.isNaN(t) ? s : new Date(t).toISOString();
}

/** The calendar, earliest first (v1 listSlots' order); ties by id so the order is total. */
export function listSlotsIn(r: Reader, q: SlotQuery = {}): SlotRow[] {
  const where: string[] = [];
  const params: Param[] = [];
  if (q.from !== undefined) {
    where.push("at >= ?");
    params.push(instantOf(q.from));
  }
  if (q.to !== undefined) {
    where.push("at < ?");
    params.push(instantOf(q.to));
  }
  if (q.item !== undefined) {
    where.push("item = ?");
    params.push(q.item);
  }
  if (q.channel !== undefined) {
    where.push("channel = ?");
    params.push(q.channel);
  }
  if (q.states !== undefined) {
    if (q.states.length === 0) return [];
    where.push(`state IN (${q.states.map(() => "?").join(", ")})`);
    params.push(...q.states);
  }
  const limit = q.limit === undefined ? "" : " LIMIT ?";
  if (q.limit !== undefined) params.push(q.limit);
  const sql = `SELECT ${SLOT_COLUMNS} FROM slots${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY at, id${limit}`;
  return r.all(sql, ...params).map(readSlotRow);
}

export function getSlot(store: Store, id: string): Result<SlotRow> {
  const r = store.read((x) => readSlotIn(x, id));
  if (!r.ok) return r;
  return r.value === undefined ? err("not-found", `no slot ${id}`) : ok(r.value);
}

export function listSlots(store: Store, q: SlotQuery = {}): Result<SlotRow[]> {
  return store.read((r) => listSlotsIn(r, q));
}

export function publicationOfIn(r: Reader, slotId: string): Publication | undefined {
  const row = r.get("SELECT record FROM publications WHERE slot_id = ?", slotId);
  return row === undefined ? undefined : readPublicationRow(row);
}

export function readPublicationIn(r: Reader, id: string): Publication | undefined {
  const row = r.get("SELECT record FROM publications WHERE id = ?", id);
  return row === undefined ? undefined : readPublicationRow(row);
}

/** The publication already made of `item` on `channel` as `account` (undefined = the legacy
 *  environment account) in this mode, if any - v1 publisher.ts's lookup before an upload (one
 *  per item x channel x account x mode; `slots_one_publication` backs it). */
export function priorPublicationIn(r: Reader, item: string, channel: Channel, dry: boolean, account?: string): Publication | undefined {
  const row = r.get(
    "SELECT p.record FROM publications p JOIN slots s ON s.id = p.slot_id WHERE s.item = ? AND s.channel = ? AND coalesce(s.account, '') = ? AND json_extract(p.record, '$.dry') = ? LIMIT 1",
    item, channel, account ?? "", dry ? 1 : 0,
  );
  return row === undefined ? undefined : readPublicationRow(row);
}

/** Every publication, oldest first. */
export function listPublicationsIn(r: Reader): Publication[] {
  return r.all("SELECT record FROM publications ORDER BY published_at, id").map(readPublicationRow);
}

/** Snapshots oldest first: one publication's, or every one when `publicationId` is absent. */
export function snapshotsIn(r: Reader, publicationId?: string): MetricSnapshot[] {
  const rows =
    publicationId === undefined
      ? r.all("SELECT record FROM metric_snapshots ORDER BY at, seq")
      : r.all("SELECT record FROM metric_snapshots WHERE publication_id = ? ORDER BY at, seq", publicationId);
  return rows.map(readSnapshotRow);
}

/**
 * Is the plan's slot part placed? (`@gt/domain/plan` `slotted`: a slot part is ratified once
 * it is on the calendar.) Placed = a slot for the part HOLDS its item on a channel - scheduled,
 * publishing or published. A missed, failed or cancelled slot needs a person again, so the
 * part waits at its gate until one is rescheduled or a new slot is made.
 */
export function slottedIn(r: Reader, partId: string): boolean {
  return r.get("SELECT 1 AS y FROM slots WHERE part_id = ? AND state IN ('scheduled', 'publishing', 'published') LIMIT 1", partId) !== undefined;
}

/**
 * The slot a plan's slot part opens at: one that HOLDS it first (scheduled, publishing,
 * published), else a missed or failed one, which its record reschedules - the newest of either.
 * A cancelled slot is history, not a door: the part needs a new slot. Undefined when there is
 * none, and only then does the plan offer a schedule sheet (a second slot for a part that has
 * one would be a second publish of the same film).
 */
export function slotOfPartIn(r: Reader, partId: string): string | undefined {
  const row = r.get(
    "SELECT id FROM slots WHERE part_id = ? AND state IN ('scheduled', 'publishing', 'published', 'missed', 'failed') ORDER BY state IN ('scheduled', 'publishing', 'published') DESC, at DESC, id DESC LIMIT 1",
    partId,
  );
  return row === undefined ? undefined : String(row["id"]);
}
