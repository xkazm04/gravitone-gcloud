import "server-only";

// THE CANVAS THREAD IN THE LEDGER (spark canvas-agent): `canvas.say` (the person's turn), `canvas.turn` (the agent's),
// `canvas.thread` (a new thread begun), on lane `scout` under subject {kind: "canvas-thread", id}, each appended once
// under its turn id. One rolling thread: the newest `canvas.thread` event names the current one.
import { err, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { Store } from "@gt/kernel/store";

import type { CanvasThread, UserTurn } from "../_agent/kinds.ts";

export type SayFiled = { readonly thread: string; readonly turnId: string; readonly seq: number; readonly appended: boolean };

/** WP-1 implements. */
export function appendCanvasSay(_store: Store, _input: { readonly thread: string; readonly turn: UserTurn }, _actor: Actor): Result<SayFiled> {
  return err("unavailable", "canvas.say: not built yet");
}

/** The current thread's id (minting the first one when the ledger has none). WP-1 implements. */
export function currentThread(_store: Store, _actor: Actor): Result<string> {
  return err("unavailable", "canvas thread: not built yet");
}

/** Begin a new thread: appends `canvas.thread`. WP-1 implements. */
export function newThread(_store: Store, _actor: Actor, _now: Date): Result<string> {
  return err("unavailable", "canvas thread: not built yet");
}

/** One thread folded from the ledger, turns after `after` (a seq) only when given. WP-1 implements. */
export function readThread(_store: Store, _thread: string, _after?: number): Result<CanvasThread> {
  return err("unavailable", "canvas thread: not built yet");
}
