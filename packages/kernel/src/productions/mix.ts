// A PRODUCTION'S MIX (spark audio-control): the `productions.mix` column (./schema.ts migration 5) and the remix's
// supersede. STUB - WP1 builds it; the signatures are the contract.

import { AppError } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import type { ProductionCut } from "@gt/domain/production";
import type { MixPatch, ProductionMix } from "@gt/domain/production.mix";

import type { Tx } from "../store.ts";

/** Merge a patch into the production's mix. Operator or agent; refused unless the stage is `audio` or `cutting`;
 *  an effect's take is not checked here (the door that places it checks the sound store). Emits `production.mix`. */
export function setMixIn(_t: Tx, _id: string, _patch: MixPatch, _actor: Actor): ProductionMix {
  throw new AppError("internal", "setMixIn is not built yet");
}

/** The next free `sfx:<n>` on a production's mix. */
export function nextSfxClipId(_mix: ProductionMix | undefined): string {
  throw new AppError("internal", "nextSfxClipId is not built yet");
}

/** A cut waiting on the Board leaves it for a remix: on-board -> superseded. Any other state is left as it is
 *  (returned unchanged). Emits `production.cut` {cut, state: "superseded", by}. */
export function supersedeCutIn(_t: Tx, _id: string, _cutId: string, _byCutId: string, _actor: Actor): ProductionCut {
  throw new AppError("internal", "supersedeCutIn is not built yet");
}
