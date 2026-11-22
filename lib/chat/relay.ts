// A SURFACE'S CONVERSATION IN THE LEDGER - the relay every chat surface files through (lifted from the scout canvas's
// _live/thread.ts, 2026-11-22). Here in lib/, not app/_server/, because a job on the worker files through it too (the
// moodboard's image turn, lib/producers/reelMoodboard.ts), and `server-only` refuses a process that is not Next's. `<surface>.say` (the person's turn), `<surface>.turn` (the agent's, or a job's),
// `<surface>.thread` (a new thread begun), on the surface's lane under subject {kind: <surface>-thread, id}, each
// appended once under its turn id. One rolling thread per surface: the newest `.thread` event names the current one.
//
// The /audio studio relay's shapes: a retried send finds the turn it already filed and appends nothing twice; a
// DIFFERENT turn under a used id is a conflict, never an overwrite. Turns are judged by the surface's own door BEFORE
// they reach here - this module files what the door passed and folds it back.
import { randomBytes } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor, EventData } from "@gt/domain/event";
import { queryEvents } from "@gt/kernel/events-query";
import { appendOnce } from "@gt/kernel/ingest";
import type { Store } from "@gt/kernel/store";

import type { AnyTurn, ChatSurface, ChatThread, SayFiled } from "../../app/(studio)/_chat/wire.ts";

export type { SayFiled } from "../../app/(studio)/_chat/wire.ts";

/** The most events of one surface a read scans (bounded-enumeration; the kernel's own page cap). */
export const THREAD_SCAN = 1000;
/** The most turns one read returns. */
export const THREAD_TURNS_MAX = 200;

/** `<type with - for .>:<id>`: the kernel's key door takes `<source>:<id>` with a source of a-z, 0-9 and - (no dot). */
const keyOf = (type: string, id: string): string => `${type.replace(/\./g, "-")}:${id}`;
const subject = (s: ChatSurface, thread: string) => ({ kind: s.subjectKind, id: thread });

/** A ledger row as the fold and the inbox read it. `actor` is who filed it: a job's turn is a `machine`'s. */
export type ChatLedgerEvent = { readonly seq: number; readonly at: string; readonly type: string; readonly data: unknown; readonly actor?: Actor };
type Page = { readonly events: readonly ChatLedgerEvent[]; readonly head: number; readonly capped: boolean };

/** A surface's events of one thread (or every thread), by seq. */
export function chatEvents(store: Store, s: ChatSurface, q: { readonly types: readonly string[]; readonly thread?: string; readonly after?: number; readonly order: "asc" | "desc"; readonly limit: number }): Result<Page> {
  const page = queryEvents(store, {
    type: [...q.types],
    subject: { kind: s.subjectKind, ...(q.thread === undefined ? {} : { id: q.thread }) },
    by: "seq",
    order: q.order,
    limit: q.limit,
    ...(q.after === undefined ? {} : { after: q.after }),
  });
  if (!page.ok) return page;
  return ok({ events: page.value.events.map((e) => ({ seq: e.seq, at: e.at, type: e.type, data: e.data, actor: e.actor })), head: page.value.head, capped: page.value.capped });
}

function fileTurn(store: Store, s: ChatSurface, type: string, thread: string, turn: AnyTurn, actor: Actor): Result<SayFiled> {
  const appended = store.tx((t) => appendOnce(t, { actor, type, lane: s.lane, key: keyOf(type, turn.id), subject: subject(s, thread), data: { thread, turn } }));
  if (!appended.ok) return appended;
  if (!appended.value.same) return err("conflict", `${type}: turn ${turn.id} is already in the ledger with other content; a new turn needs a new id`);
  return ok({ thread, turnId: turn.id, seq: appended.value.event.seq, appended: appended.value.appended });
}

/** File the person's turn (already through the surface's user-turn door). */
export function appendSay(store: Store, s: ChatSurface, input: { readonly thread: string; readonly turn: AnyTurn & { readonly from: "user" } }, actor: Actor): Result<SayFiled> {
  return fileTurn(store, s, s.events.say, input.thread, input.turn, actor);
}

/** File an agent's turn (already through the surface's agent-turn door, or built by a job). Filing one executes nothing. */
export function appendTurn(store: Store, s: ChatSurface, input: { readonly thread: string; readonly turn: AnyTurn & { readonly from: "agent" } }, actor: Actor): Result<SayFiled> {
  return fileTurn(store, s, s.events.turn, input.thread, input.turn, actor);
}

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";

/** A thread id: the surface's prefix, a short slug and the day, `cv-k3x9-20261121`. */
export function mintThreadId(s: ChatSurface, now: Date, random: (n: number) => Uint8Array = (n) => randomBytes(n)): string {
  const slug = [...random(4)].map((b) => BASE36[b % 36] ?? "0").join("");
  return `${s.threadPrefix}-${slug}-${now.toISOString().slice(0, 10).replace(/-/g, "")}`;
}

const threadOf = (data: unknown): string | null => {
  const t = typeof data === "object" && data !== null ? (data as { thread?: unknown }).thread : undefined;
  return typeof t === "string" && t !== "" ? t : null;
};

/** Begin a new thread: appends `<surface>.thread`. */
export function newThread(store: Store, s: ChatSurface, actor: Actor, now: Date): Result<string> {
  const id = mintThreadId(s, now);
  const appended = store.tx((t) => appendOnce(t, { actor, type: s.events.thread, lane: s.lane, key: keyOf(s.events.thread, id), subject: subject(s, id), data: { thread: id } }));
  return appended.ok ? ok(id) : appended;
}

/** The newest thread's id, or null before the first one: a read that writes nothing (the agent's inbox). */
export function latestThread(store: Store, s: ChatSurface): Result<string | null> {
  const r = chatEvents(store, s, { types: [s.events.thread], order: "desc", limit: 1 });
  return r.ok ? ok(threadOf(r.value.events[0]?.data)) : r;
}

/** The current thread's id (minting the first one when the ledger has none). The store is synchronous, so the read
 *  and the first mint cannot interleave with another caller in this process. */
export function currentThread(store: Store, s: ChatSurface, actor: Actor): Result<string> {
  const held = latestThread(store, s);
  if (!held.ok) return held;
  return held.value !== null ? ok(held.value) : newThread(store, s, actor, new Date());
}

/** The thread a row names, or null. */
export const threadOfRow = (e: ChatLedgerEvent): string | null => threadOf(e.data);

/** A filed turn as the fold reads it back: the door judged it on the way in, so only the frame is checked here - a
 *  row that lost it is skipped rather than handed to the column as a turn. */
function turnOf<T extends AnyTurn>(s: ChatSurface, e: ChatLedgerEvent): T | null {
  const t = typeof e.data === "object" && e.data !== null ? (e.data as { turn?: unknown }).turn : undefined;
  if (typeof t !== "object" || t === null) return null;
  const { id, from } = t as { id?: unknown; from?: unknown };
  if (typeof id !== "string") return null;
  if (e.type === s.events.say && from === "user") return t as T;
  if (e.type === s.events.turn && from === "agent") return t as T;
  return null;
}

/** Turns of a thread with the seq each was filed at, oldest first. */
export function threadTurns<T extends AnyTurn>(s: ChatSurface, events: readonly ChatLedgerEvent[]): { readonly seq: number; readonly at: string; readonly turn: T }[] {
  const out: { seq: number; at: string; turn: T }[] = [];
  for (const e of [...events].sort((a, b) => a.seq - b.seq)) {
    const turn = turnOf<T>(s, e);
    if (turn !== null) out.push({ seq: e.seq, at: e.at, turn });
  }
  return out;
}

/** One thread folded from the ledger, turns after `after` (a seq) only when given. Without `after` the newest
 *  THREAD_TURNS_MAX turns; with it the oldest that many after it, and `head` is then the last one returned, so the
 *  next read continues where this one stopped. */
export function readThread<T extends AnyTurn>(store: Store, s: ChatSurface, thread: string, after?: number): Result<ChatThread<T>> {
  const both = [s.events.say, s.events.turn];
  const r = chatEvents(store, s, { types: both, thread, order: after === undefined ? "desc" : "asc", limit: THREAD_SCAN, ...(after === undefined ? {} : { after }) });
  if (!r.ok) return r;
  const all = threadTurns<T>(s, r.value.events);
  if (after === undefined) return ok({ id: thread, turns: all.slice(-THREAD_TURNS_MAX).map((x) => x.turn), head: r.value.head });
  const kept = all.slice(0, THREAD_TURNS_MAX);
  const cut = kept.length < all.length || r.value.capped;
  return ok({ id: thread, turns: kept.map((x) => x.turn), head: cut ? (kept.at(-1)?.seq ?? r.value.events.at(-1)?.seq ?? after) : Math.max(after, r.value.head) });
}

/** The `at` of an agent turn already filed under `id` in this thread: a retry is filled from it so it appends nothing twice. */
export function heldAgentAt(store: Store, s: ChatSurface, thread: string, id: string): Result<string | undefined> {
  const r = chatEvents(store, s, { types: [s.events.turn], thread, order: "desc", limit: THREAD_SCAN });
  if (!r.ok) return r;
  for (const x of threadTurns(s, r.value.events)) if (x.turn.id === id) return ok(x.turn.at);
  return ok(undefined);
}

/** Whether `id` is a person's turn of this thread: an agent's `replyTo` must name one. */
export function saidIn(store: Store, s: ChatSurface, thread: string, id: string): Result<boolean> {
  const r = chatEvents(store, s, { types: [s.events.say], thread, order: "desc", limit: THREAD_SCAN });
  if (!r.ok) return r;
  return ok(threadTurns(s, r.value.events).some((x) => x.turn.id === id));
}

/* ── a surface's hand-edited card ────────────────────────────────────────── */

/** A card as the person left it, saved between turns: its own id and instant, the card whole. */
export type SavedDraft = { readonly id: string; readonly at: string; readonly draft: unknown };

/** File the card as it stands (`<surface>.draft`, already through the surface's draft door), once under its id. */
export function appendDraft(store: Store, s: ChatSurface, input: { readonly thread: string } & SavedDraft, actor: Actor): Result<{ readonly seq: number }> {
  const type = s.events.draft;
  if (type === undefined) return err("invalid", `${s.id} keeps no draft card`);
  const data = { thread: input.thread, id: input.id, at: input.at, draft: input.draft };
  const appended = store.tx((t) => appendOnce(t, { actor, type, lane: s.lane, key: keyOf(type, `${input.thread}-${input.id}`), subject: subject(s, input.thread), data: JSON.parse(JSON.stringify(data)) as EventData }));
  if (!appended.ok) return appended;
  if (!appended.value.same) return err("conflict", `${type}: draft ${input.id} is already in the ledger with another card`);
  return ok({ seq: appended.value.event.seq });
}

/** The newest card saved on a thread, or null: the person's hand edits since the last turn. */
export function latestDraft(store: Store, s: ChatSurface, thread: string): Result<SavedDraft | null> {
  const type = s.events.draft;
  if (type === undefined) return ok(null);
  const r = chatEvents(store, s, { types: [type], thread, order: "desc", limit: 1 });
  if (!r.ok) return r;
  const d = r.value.events[0]?.data;
  if (typeof d !== "object" || d === null) return ok(null);
  const { id, at, draft } = d as { id?: unknown; at?: unknown; draft?: unknown };
  return typeof id === "string" && typeof at === "string" && draft !== undefined ? ok({ id, at, draft }) : ok(null);
}
