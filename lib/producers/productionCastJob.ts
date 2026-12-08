import type { Job } from "@gt/domain/job";
import type { ResourceLane } from "@gt/domain/lane";
import type { ModelOption } from "@gt/domain/produce";
import type { Production } from "@gt/domain/production";
import { append } from "@gt/kernel/events";
import { enqueueIn } from "@gt/kernel/job";
import type { Tx } from "@gt/kernel/store";
import { CAST_REQUEST, PRODUCTION_CAST, type CastRequest } from "@gt/producers/production-cast/define";
import { TEXT_SEAT } from "@gt/producers/research/facts";

import { CODEX_MODEL } from "../imaging/local/codex.ts";
import { MODEL } from "../model.ts";
import type { CastLaunchInput } from "./castLaunch.ts";
import { CODEX_SEAT } from "./scoutStillOption.ts";

// A PRODUCTION-CAST JOB: its lane, its receipt options and its enqueue, shared by the launches of ./productionCast.ts (roles,
// lines, faces) and ./productionSlate.ts (a slate of voices).

export const PRODUCTION_CAST_LANE: ResourceLane = "seat.text";
const TURN_SECONDS = 60;
const DRAW_SECONDS = 120;

export function seatOption(): ModelOption {
  return { key: `production-cast/claude-seat/${MODEL}`, lane: PRODUCTION_CAST_LANE, provider: "claude-seat", model: MODEL, label: "text turn · seat", secondsPerUnit: TURN_SECONDS, usdPerUnit: null, unpricedReason: TEXT_SEAT, src: "illustrative", basis: { seconds: { src: "illustrative", note: "a short text turn, not yet measured" }, usd: { src: "real", note: TEXT_SEAT } } };
}

export function drawOption(): ModelOption {
  return { key: `production-cast/codex/${CODEX_MODEL}`, lane: PRODUCTION_CAST_LANE, provider: "codex", model: CODEX_MODEL, label: "casting portrait · 1:1 · codex", secondsPerUnit: DRAW_SECONDS, usdPerUnit: 0, src: "illustrative", basis: { seconds: { src: "illustrative", note: "one Codex image turn, not yet measured" }, usd: { src: "real", note: CODEX_SEAT } } };
}

export const ESTIMATES = {
  turn: { seconds: TURN_SECONDS, usd: null, unpricedReason: TEXT_SEAT },
  draw: { seconds: DRAW_SECONDS, usd: 0 },
} as const;

type RequestBody = CastRequest extends infer R ? (R extends unknown ? Omit<R, "by"> : never) : never;


export const castJobId = (productionId: string, key: string): string => `job:${PRODUCTION_CAST}:${productionId}:${key}`;

export function enqueueCast(t: Tx, input: CastLaunchInput, productionId: string, id: string, mode: Job["mode"], request: RequestBody): void {
  enqueueIn(t, { id, of: { kind: "run", id: `production:${productionId}/cast` }, producer: PRODUCTION_CAST, lane: PRODUCTION_CAST_LANE, mode }, input.actor);
  append(t, { actor: input.actor, type: CAST_REQUEST, subject: { kind: "job", id }, data: { ...request, by: input.by } });
}

/** The concept's words for a seat turn: the outline's beats when the board has them. */
export const beatsOf = (p: Production): readonly string[] => p.board.panels.map((x) => x.beat);
