import "server-only";

import { claimTrace, type ClaimUse } from "@/lib/parts/claimTrace";
import { effectiveChain } from "@/lib/script/effective";

import { derivedOf } from "./fixtureCut.ts";
import { unitsOf } from "./framesChain.ts";
import type { KCtx } from "./kinds.ts";

// Every card's footprint in THIS project (lib/parts/claimTrace), from the functions the parts'
// own views call: the chain the beat document draws (effectiveChain), the units the frames board
// works on (framesChain `unitsOf`), the scenes the cut derives (fixtureCut `derivedOf`). A part the
// recipe does not plan contributes nothing - never another kind's seed.

export function usesIn(ctx: KCtx): ReadonlyMap<string, ClaimUse> {
  const planned = (kind: string): boolean => ctx.plan.parts.some((p) => p.kind === kind);
  const chain = planned("script") ? effectiveChain(ctx.rec("script")) : null;
  const units = planned("frames") ? unitsOf(ctx, ctx.rec("frames")) : [];
  const scenes = planned("cut") ? derivedOf(ctx).scenes : [];
  return claimTrace({ chain, units, scenes });
}
