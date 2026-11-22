import "server-only";

import { recipeById } from "@gt/catalog/recipes";
import { err, ok, type Result } from "@gt/domain/errors";
import { scriptFaceOf } from "@gt/domain/partView";
import { explainerRender } from "@/lib/frames/frames";
import { trailerChain, unitsFromRender } from "@/lib/frames/picture/unit";
import { chainDigest, effectiveChain } from "@/lib/script/effective";
import { derive } from "@/lib/script/trailer/ops";

import type { Alt, FramesRec, UnitRec } from "./fixtureFrames.ts";
import { isAds } from "./fixtureFramesView.ts";
import type { KCtx } from "./kinds.ts";

// THE CHAIN FRAMES DERIVES FROM, AND A REDERIVE OVER IT (split out of ./fixtureFrames.ts for the
// 400-line rule when tiger C3b made the chain the ACCEPTED one). An explainer reads its adopted
// candidate THROUGH the accepted version (lib/script/effective `effectiveChain`, the rule the
// script view and the frames producer read), so an accepted rewrite under the same candidate
// reaches the picture; the record stores the chain's `digest` beside its id and `sourceMoved` is
// a digest comparison, not a candidate-id one.
//
// A REDERIVE carries a surviving unit's work. A unit named by its beat's stable id keeps
// everything: a beat that only moved in time keeps its plate, clip and layers exactly; one whose
// line was rewritten keeps its plate too, stamped with the line it was drawn for, so it reads
// stale (lib/frames `plateBehind`) until it is rendered again. A legacy unit, named by its
// timecode, is carried only when its line is unchanged: a different line at the same timecode may
// be a different beat, so its work is not carried onto it - its plate is held as an alternative
// of the unit, adoptable, never silently re-attached.

export type Chain = { readonly id: string; readonly title: string; readonly units: readonly UnitRec[]; readonly lane: "explainer" | "trailer"; readonly digest: string };

/** The chain Script adopted and its units (v1 useFrames' lane rule: a trailer, or a free project
 *  on beats, reads the composed spine; an explainer reads its ADOPTED render, through the accepted
 *  version - no positional default). null when there is nothing adopted or composed yet. */
export function chainOf(ctx: KCtx): Chain | null {
  if (isAds(ctx)) return null;
  const s = ctx.rec("script");
  const face = scriptFaceOf(ctx.project.discipline, ctx.research().choice);
  if (face === "trailer") {
    if (s.cut === null) return null;
    const cut = derive(s.cut).cut;
    const template = recipeById(ctx.project.recipe)?.template ?? "trailer";
    const chain = trailerChain(cut, { template, durationS: ctx.project.targetS ?? 120 });
    return { ...chain, lane: "trailer", digest: chainDigest(chain.id, []) };
  }
  const eff = effectiveChain(s);
  if (eff === null) return null;
  return { id: eff.renderId, title: eff.render.title, units: unitsFromRender(explainerRender(eff.render), eff.render), lane: "explainer", digest: eff.digest };
}

/** The units the editor works on: the stored ones, else the adopted chain's. */
export function unitsOf(ctx: KCtx, r: FramesRec): readonly UnitRec[] {
  return r.units ?? chainOf(ctx)?.units ?? [];
}

/** The chain fields a first store stamps: the stored ones once stored, else the chain's now. */
export function stampOf(ctx: KCtx, r: FramesRec): Pick<FramesRec, "renderId" | "sourceDigest"> {
  if (r.renderId !== null) return { renderId: r.renderId, sourceDigest: r.sourceDigest };
  const c = chainOf(ctx);
  return { renderId: c?.id ?? null, sourceDigest: c?.digest ?? null };
}

/** Has Script's chain moved under the stored units? Another candidate, or - where the record
 *  holds the digest it was derived from - another chain under the same one. A record from before
 *  digests were stored is compared by id only: its digest is unknown, not equal. */
export function sourceMoved(chain: Chain | null, r: FramesRec): boolean {
  if (chain === null || r.renderId === null) return false;
  return r.renderId !== chain.id || (r.sourceDigest !== null && r.sourceDigest !== chain.digest);
}

export function rederived(ctx: KCtx, r: FramesRec): Result<FramesRec> {
  const chain = chainOf(ctx);
  if (chain === null) return err("invalid", "nothing adopted to derive from");
  const kept = new Map(unitsOf(ctx, r).map((u) => [u.id, u]));
  const alts: Record<string, { readonly activeId: string | null; readonly alts: readonly Alt[] }> = { ...r.alts };
  const units = chain.units.map((u): UnitRec => {
    const k = kept.get(u.id);
    if (k === undefined) return u;
    const lineMoved = k.line.trim() !== u.line.trim();
    if (lineMoved && u.beatRef.beatId === undefined) {
      if (k.plate.state === "ready") {
        const col = alts[u.id] ?? { activeId: null, alts: [] };
        alts[u.id] = { activeId: col.activeId, alts: [...col.alts, { id: `${u.id}~held${col.alts.length}`, plate: k.plate, createdAt: ctx.now }] };
      }
      return u;
    }
    const plate = lineMoved && k.plate.state === "ready" && k.plate.renderedLine === undefined ? { ...k.plate, renderedLine: k.line } : k.plate;
    return { ...u, plate, clip: k.clip, elements: k.elements, texts: k.texts, ...(k.rationale === undefined ? {} : { rationale: k.rationale }) };
  });
  return ok({ ...r, units, renderId: chain.id, sourceDigest: chain.digest, alts, proposal: null, checkpoint: null });
}
