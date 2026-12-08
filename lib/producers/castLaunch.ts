import { err, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { Job } from "@gt/domain/job";
import { LANE_CAPACITY } from "@gt/domain/lane";
import type { Receipt, ReceiptMode } from "@gt/domain/produce";
import { armLive, DRY } from "@gt/kernel/dryrun";
import { loadJob } from "@gt/kernel/job";
import { readQueue } from "@gt/kernel/records/read";
import { receiptFor, type PlanLine } from "@gt/kernel/records/receipt";
import type { Reader, Store, Tx } from "@gt/kernel/store";

// A CASTING LAUNCH: the receipt, then its confirm. Shared by a production's round (./productionCast.ts) and a slate's
// recording (./voiceSlateRound.ts). The plan is made twice, once for the receipt and once inside the confirm's
// transaction, so what is enqueued is what the confirmed receipt said or nothing is.

export type CastLaunchInput = { readonly mode: ReceiptMode; readonly by: string; readonly actor: Actor; readonly dryOnly: boolean; readonly token?: string; readonly now?: number };
export type CastLaunch = { readonly kind: "receipt"; readonly receipt: Receipt } | { readonly kind: "stale"; readonly fresh: Receipt } | { readonly kind: "launched"; readonly jobId: string; readonly receipt: Receipt };

export type Plan = { readonly lines: readonly PlanLine[]; readonly lane: "article" | "image" | "audio"; readonly apply: (t: Tx, mode: Job["mode"]) => string };

export function launch(store: Store, input: CastLaunchInput, plan: (r: Reader) => Result<Plan>): Result<CastLaunch> {
  const now = input.now ?? Date.now();
  const receiptOf = (r: Reader, p: Plan): Receipt => receiptFor({ subject: { kind: "run", lane: p.lane }, lines: [...p.lines], plan: [...p.lines], queue: readQueue(r), capacity: LANE_CAPACITY, now, mode: input.mode });
  const first = store.read((r) => {
    const p = plan(r);
    return p.ok ? ok(receiptOf(r, p.value)) : p;
  });
  if (!first.ok) return first;
  if (!first.value.ok) return first.value;
  if (input.token === undefined) return ok({ kind: "receipt", receipt: first.value.value });
  const token = input.token;
  const out = store.tx((t): Result<CastLaunch> => {
    const p = plan(t);
    if (!p.ok) return p;
    const receipt = receiptOf(t, p.value);
    if (receipt.token !== token) return ok({ kind: "stale", fresh: receipt });
    const mode = input.mode === "dry" ? ok(DRY) : armLive(input.actor, t.at, `cast receipt ${token.slice(0, 12)} confirmed`, { dryOnly: input.dryOnly });
    if (!mode.ok) return mode;
    return ok({ kind: "launched", jobId: p.value.apply(t, mode.value), receipt });
  });
  if (!out.ok) return out;
  return out.value;
}

export const operatorOnly = (actor: Actor, what: string): Result<void> => (actor.kind === "operator" ? ok(undefined) : err("refused", `cast: only the operator ${what} (${actor.kind} ${actor.id} tried)`));

/** A job by its id; undefined when there is none. */
export function jobIn(r: Reader, id: string | undefined): Job | undefined {
  return id === undefined || r.get("SELECT 1 AS x FROM jobs WHERE id = ?", id) === undefined ? undefined : loadJob(r, id).job;
}

export const inFlight = (s: Job["state"] | undefined): boolean => s === "queued" || s === "running";
