// THE MIX DOOR (spark audio-control): the resolved mix a screen plays and an agent reads, the writes, and the remix -
// a lay-only cut over the latest non-dry cut's assembled picture, $0, that supersedes the cut waiting on the Board.
// STUB - WP2 builds it; the signatures are the contract WP3 consumes.

import { AppError, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { ReceiptMode } from "@gt/domain/produce";
import type { MixPatch, MixPlan, ProductionMix } from "@gt/domain/production.mix";
import type { Store } from "@gt/kernel/store";

import type { CutLaunch } from "./productionCut.ts";

/** A sound-store effect an agent or the screen may place. */
export type SfxCandidate = { readonly takeId: string; readonly prompt: string; readonly durS?: number; readonly href: string; readonly at: string };

export type RequestRemixInput = { readonly id: string; readonly mode: ReceiptMode; readonly by: string; readonly actor: Actor; readonly token?: string; readonly dryOnly: boolean; readonly now?: number };

/** The mix as the cut would lay it, every automatic value resolved (measurements cached by blob sha in-process). */
export async function resolveMixPlan(_store: Store, _id: string): Promise<Result<MixPlan>> {
  throw new AppError("internal", "resolveMixPlan is not built yet");
}

/** The newest sound-store effects (kind sfx, not archived), newest first. */
export async function sfxCandidates(_limit = 40): Promise<Result<readonly SfxCandidate[]>> {
  throw new AppError("internal", "sfxCandidates is not built yet");
}

/** A write through setMixIn; an effect's takeId must exist in the sound store with its file. */
export async function writeMix(_store: Store, _id: string, _patch: MixPatch, _actor: Actor): Promise<Result<ProductionMix>> {
  throw new AppError("internal", "writeMix is not built yet");
}

/** Place a sound-store effect: a new `sfx:<n>` clip at startS. */
export async function placeSfx(_store: Store, _id: string, _input: { readonly takeId: string; readonly startS: number; readonly gainDb?: number; readonly pan?: number; readonly preset?: string }, _actor: Actor): Promise<Result<{ readonly clipId: string; readonly mix: ProductionMix }>> {
  throw new AppError("internal", "placeSfx is not built yet");
}

/** The remix's receipt (no token) or its launch. Operator or agent: local ffmpeg, $0. */
export async function requestRemix(_store: Store, _input: RequestRemixInput): Promise<Result<CutLaunch>> {
  throw new AppError("internal", "requestRemix is not built yet");
}
