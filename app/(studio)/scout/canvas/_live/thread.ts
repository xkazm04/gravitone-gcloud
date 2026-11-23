import "server-only";

// THE CANVAS THREAD IN THE LEDGER (spark canvas-agent): `canvas.say` (the person's turn), `canvas.turn` (the agent's),
// `canvas.thread` (a new thread begun), on lane `scout` under subject {kind: "canvas-thread", id}, each appended once
// under its turn id. One rolling thread: the newest `canvas.thread` event names the current one.
//
// Since 2026-11-22 the relay is shared (lib/chat/relay.ts, which /reels/new files through too); this module
// binds it to the canvas surface under the names the canvas and its tests already call. Both turns are judged by
// ../_agent/door.ts BEFORE they reach here - this module files what the door passed and folds it back.
import type { Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { Store } from "@gt/kernel/store";

import * as relay from "../../../../../lib/chat/relay.ts";
import { CANVAS_CHAT, type AgentTurn, type CanvasEventType, type CanvasThread, type CanvasTurn, type UserTurn } from "../_agent/kinds.ts";

export type { SayFiled } from "../../../../../lib/chat/relay.ts";
export { THREAD_SCAN, THREAD_TURNS_MAX } from "../../../../../lib/chat/relay.ts";

/** A ledger row as the fold and the inbox read it. */
export type CanvasLedgerEvent = relay.ChatLedgerEvent;

/** Canvas events of one thread (or every thread), by seq. */
export const canvasEvents = (store: Store, q: { readonly types: readonly CanvasEventType[]; readonly thread?: string; readonly after?: number; readonly order: "asc" | "desc"; readonly limit: number }) => relay.chatEvents(store, CANVAS_CHAT, q);

/** File the person's turn (already through `parseUserTurn`). */
export const appendCanvasSay = (store: Store, input: { readonly thread: string; readonly turn: UserTurn }, actor: Actor): Result<relay.SayFiled> => relay.appendSay(store, CANVAS_CHAT, input, actor);

/** File the agent's turn (already through `parseAgentTurn`). It carries proposals; filing one executes nothing. */
export const appendCanvasTurn = (store: Store, input: { readonly thread: string; readonly turn: AgentTurn }, actor: Actor): Result<relay.SayFiled> => relay.appendTurn(store, CANVAS_CHAT, input, actor);

/** A thread id: a short slug and the day, `cv-k3x9-20261121`. */
export const mintThreadId = (now: Date, random?: (n: number) => Uint8Array): string => relay.mintThreadId(CANVAS_CHAT, now, random);

/** Begin a new thread: appends `canvas.thread`. */
export const newThread = (store: Store, actor: Actor, now: Date): Result<string> => relay.newThread(store, CANVAS_CHAT, actor, now);

/** The newest thread's id, or null before the first one: a read that writes nothing (the agent's inbox). */
export const latestThread = (store: Store): Result<string | null> => relay.latestThread(store, CANVAS_CHAT);

/** The current thread's id (minting the first one when the ledger has none). */
export const currentThread = (store: Store, actor: Actor): Result<string> => relay.currentThread(store, CANVAS_CHAT, actor);

/** Turns of a thread with the seq each was filed at, oldest first. */
export const threadTurns = (events: readonly CanvasLedgerEvent[]) => relay.threadTurns<CanvasTurn>(CANVAS_CHAT, events);

/** One thread folded from the ledger, turns after `after` (a seq) only when given. */
export const readThread = (store: Store, thread: string, after?: number): Result<CanvasThread> => relay.readThread<CanvasTurn>(store, CANVAS_CHAT, thread, after);

/** The `at` of an agent turn already filed under `id` in this thread. */
export const heldAgentAt = (store: Store, thread: string, id: string): Result<string | undefined> => relay.heldAgentAt(store, CANVAS_CHAT, thread, id);
