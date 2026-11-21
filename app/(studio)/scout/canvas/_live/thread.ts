import "server-only";

// THE CANVAS THREAD IN THE LEDGER (spark canvas-agent): `canvas.say` (the person's turn), `canvas.turn` (the agent's),
// `canvas.thread` (a new thread begun), on lane `scout` under subject {kind: "canvas-thread", id}, each appended once
// under its turn id. One rolling thread: the newest `canvas.thread` event names the current one.
//
// The /audio studio relay's shapes (app/(studio)/audio/studio/_live/say.ts): a retried send finds the turn it already
// filed and appends nothing twice; a DIFFERENT turn under a used id is a conflict, never an overwrite. Both turns are
// judged by ../_agent/door.ts BEFORE they reach here - this module files what the door passed and folds it back.
import { randomBytes } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { queryEvents } from "@gt/kernel/events-query";
import { appendOnce } from "@gt/kernel/ingest";
import type { Store } from "@gt/kernel/store";

import { CANVAS_EVENTS, CANVAS_LANE, CANVAS_SUBJECT_KIND, type AgentTurn, type CanvasEventType, type CanvasThread, type CanvasTurn, type UserTurn } from "../_agent/kinds.ts";

export type SayFiled = { readonly thread: string; readonly turnId: string; readonly seq: number; readonly appended: boolean };

/** The most canvas events one read scans (bounded-enumeration; the kernel's own page cap). */
export const THREAD_SCAN = 1000;
/** The most turns one read returns. */
export const THREAD_TURNS_MAX = 200;

/** `canvas-say:<id>`: the kernel's key door takes `<source>:<id>` with a source of a-z, 0-9 and - (no dot), the
 *  audio studio's `audio-say:` precedent. */
const keyOf = (type: CanvasEventType, id: string): string => `${type.replace(".", "-")}:${id}`;
const subject = (thread: string) => ({ kind: CANVAS_SUBJECT_KIND, id: thread });

/** A ledger row as the fold and the inbox read it. */
export type CanvasLedgerEvent = { readonly seq: number; readonly at: string; readonly type: string; readonly data: unknown };
type Page = { readonly events: readonly CanvasLedgerEvent[]; readonly head: number; readonly capped: boolean };

/** Canvas events of one thread (or every thread), by seq. */
export function canvasEvents(store: Store, q: { readonly types: readonly CanvasEventType[]; readonly thread?: string; readonly after?: number; readonly order: "asc" | "desc"; readonly limit: number }): Result<Page> {
  const page = queryEvents(store, {
    type: [...q.types],
    subject: { kind: CANVAS_SUBJECT_KIND, ...(q.thread === undefined ? {} : { id: q.thread }) },
    by: "seq",
    order: q.order,
    limit: q.limit,
    ...(q.after === undefined ? {} : { after: q.after }),
  });
  if (!page.ok) return page;
  return ok({ events: page.value.events.map((e) => ({ seq: e.seq, at: e.at, type: e.type, data: e.data })), head: page.value.head, capped: page.value.capped });
}

function fileTurn(store: Store, type: CanvasEventType, thread: string, turn: CanvasTurn, actor: Actor): Result<SayFiled> {
  const appended = store.tx((t) => appendOnce(t, { actor, type, lane: CANVAS_LANE, key: keyOf(type, turn.id), subject: subject(thread), data: { thread, turn } }));
  if (!appended.ok) return appended;
  if (!appended.value.same) return err("conflict", `${type}: turn ${turn.id} is already in the ledger with other content; a new turn needs a new id`);
  return ok({ thread, turnId: turn.id, seq: appended.value.event.seq, appended: appended.value.appended });
}

/** File the person's turn (already through `parseUserTurn`). */
export function appendCanvasSay(store: Store, input: { readonly thread: string; readonly turn: UserTurn }, actor: Actor): Result<SayFiled> {
  return fileTurn(store, CANVAS_EVENTS.say, input.thread, input.turn, actor);
}

/** File the agent's turn (already through `parseAgentTurn`). It carries proposals; filing one executes nothing. */
export function appendCanvasTurn(store: Store, input: { readonly thread: string; readonly turn: AgentTurn }, actor: Actor): Result<SayFiled> {
  return fileTurn(store, CANVAS_EVENTS.turn, input.thread, input.turn, actor);
}

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";

/** A thread id: a short slug and the day, `cv-k3x9-20261121`. */
export function mintThreadId(now: Date, random: (n: number) => Uint8Array = (n) => randomBytes(n)): string {
  const slug = [...random(4)].map((b) => BASE36[b % 36] ?? "0").join("");
  return `cv-${slug}-${now.toISOString().slice(0, 10).replace(/-/g, "")}`;
}

const threadOf = (data: unknown): string | null => {
  const t = typeof data === "object" && data !== null ? (data as { thread?: unknown }).thread : undefined;
  return typeof t === "string" && t !== "" ? t : null;
};

/** Begin a new thread: appends `canvas.thread`. */
export function newThread(store: Store, actor: Actor, now: Date): Result<string> {
  const id = mintThreadId(now);
  const appended = store.tx((t) => appendOnce(t, { actor, type: CANVAS_EVENTS.thread, lane: CANVAS_LANE, key: keyOf(CANVAS_EVENTS.thread, id), subject: subject(id), data: { thread: id } }));
  return appended.ok ? ok(id) : appended;
}

/** The newest thread's id, or null before the first one: a read that writes nothing (the agent's inbox). */
export function latestThread(store: Store): Result<string | null> {
  const r = canvasEvents(store, { types: [CANVAS_EVENTS.thread], order: "desc", limit: 1 });
  return r.ok ? ok(threadOf(r.value.events[0]?.data)) : r;
}

/** The current thread's id (minting the first one when the ledger has none). The store is synchronous, so the read
 *  and the first mint cannot interleave with another caller in this process. */
export function currentThread(store: Store, actor: Actor): Result<string> {
  const held = latestThread(store);
  if (!held.ok) return held;
  return held.value !== null ? ok(held.value) : newThread(store, actor, new Date());
}

/** A filed turn as the fold reads it back: the door judged it on the way in, so only the frame is checked here - a
 *  row that lost it is skipped rather than handed to the column as a turn. */
function turnOf(e: CanvasLedgerEvent): CanvasTurn | null {
  const t = typeof e.data === "object" && e.data !== null ? (e.data as { turn?: unknown }).turn : undefined;
  if (typeof t !== "object" || t === null) return null;
  const { id, from } = t as { id?: unknown; from?: unknown };
  if (typeof id !== "string") return null;
  if (e.type === CANVAS_EVENTS.say && from === "user") return t as UserTurn;
  if (e.type === CANVAS_EVENTS.turn && from === "agent") return t as AgentTurn;
  return null;
}

/** Turns of a thread with the seq each was filed at, oldest first. */
export function threadTurns(events: readonly CanvasLedgerEvent[]): { readonly seq: number; readonly at: string; readonly turn: CanvasTurn }[] {
  const out: { seq: number; at: string; turn: CanvasTurn }[] = [];
  for (const e of [...events].sort((a, b) => a.seq - b.seq)) {
    const turn = turnOf(e);
    if (turn !== null) out.push({ seq: e.seq, at: e.at, turn });
  }
  return out;
}

/** One thread folded from the ledger, turns after `after` (a seq) only when given. Without `after` the newest
 *  THREAD_TURNS_MAX turns; with it the oldest that many after it, and `head` is then the last one returned, so the
 *  next read continues where this one stopped. */
export function readThread(store: Store, thread: string, after?: number): Result<CanvasThread> {
  const both = [CANVAS_EVENTS.say, CANVAS_EVENTS.turn];
  const r = canvasEvents(store, { types: both, thread, order: after === undefined ? "desc" : "asc", limit: THREAD_SCAN, ...(after === undefined ? {} : { after }) });
  if (!r.ok) return r;
  const all = threadTurns(r.value.events);
  if (after === undefined) return ok({ id: thread, turns: all.slice(-THREAD_TURNS_MAX).map((x) => x.turn), head: r.value.head });
  const kept = all.slice(0, THREAD_TURNS_MAX);
  const cut = kept.length < all.length || r.value.capped;
  return ok({ id: thread, turns: kept.map((x) => x.turn), head: cut ? (kept.at(-1)?.seq ?? r.value.events.at(-1)?.seq ?? after) : Math.max(after, r.value.head) });
}

/** The `at` of an agent turn already filed under `id` in this thread: a retry is filled from it so it appends nothing twice. */
export function heldAgentAt(store: Store, thread: string, id: string): Result<string | undefined> {
  const r = canvasEvents(store, { types: [CANVAS_EVENTS.turn], thread, order: "desc", limit: THREAD_SCAN });
  if (!r.ok) return r;
  for (const x of threadTurns(r.value.events)) if (x.turn.id === id) return ok(x.turn.at);
  return ok(undefined);
}
