import type { PartVerdict, VerdictCode } from "@gt/domain/partView";

import { ATTRIBUTION_OF } from "@/lib/script/impact";
import type { EffectiveChain } from "@/lib/script/effective";
import { citationOf, type CardStanding } from "@/lib/research/standing";

// A CLAIM'S FOOTPRINT ACROSS PARTS (tiger S1). For each notebook card: the beats of the accepted
// chain that speak it (SCRIPT use - the attribution the beat document draws as its chips), the
// figure and element layers that cite it (PICTURE use - the layers the frames board draws), and
// the seconds of the cut that rest on it (the picture scenes of those units, each scene counted
// once however many of its layers cite the card). Script use and picture use are kept apart: a
// beat that speaks a claim is not proof that any picture shows it, and the reverse.
//
// Pure over what the views themselves compute: the caller hands in the effective chain
// (lib/script/effective), the units the frames view works on and the scenes the cut derives, so
// the index cannot count a use differently from the part that shows it.

export type ClaimUse = {
  /** The timecodes of the beats that speak the card. */
  readonly beats: readonly string[];
  readonly figures: readonly { readonly unitId: string; readonly layerId: string }[];
  /** The cut's picture scenes that rest on the card, and their seconds summed once each. */
  readonly scenes: readonly string[];
  readonly seconds: number;
};

type Layer = { readonly id: string; readonly factId?: string | undefined };
export type TraceInput = {
  readonly chain: Pick<EffectiveChain, "renderId" | "beats" | "attribution"> | null;
  readonly units: readonly { readonly id: string; readonly texts: readonly Layer[]; readonly elements: readonly Layer[] }[];
  readonly scenes: readonly { readonly id: string; readonly durS: number }[];
};

const EMPTY: ClaimUse = { beats: [], figures: [], scenes: [], seconds: 0 };
const round = (n: number): number => Math.round(n * 10) / 10;

export function claimTrace(i: TraceInput): ReadonlyMap<string, ClaimUse> {
  const beats = new Map<string, string[]>();
  const figures = new Map<string, { unitId: string; layerId: string }[]>();
  const units = new Map<string, Set<string>>();
  if (i.chain !== null) {
    const attribution = i.chain.attribution ?? ATTRIBUTION_OF(i.chain.renderId);
    for (const b of i.chain.beats) for (const card of new Set(attribution[b.at] ?? [])) beats.set(card, [...(beats.get(card) ?? []), b.at]);
  }
  for (const u of i.units) {
    for (const l of [...u.elements, ...u.texts]) {
      if (l.factId === undefined) continue;
      figures.set(l.factId, [...(figures.get(l.factId) ?? []), { unitId: u.id, layerId: l.id }]);
      units.set(l.factId, (units.get(l.factId) ?? new Set()).add(u.id));
    }
  }
  const out = new Map<string, ClaimUse>();
  for (const card of new Set([...beats.keys(), ...figures.keys()])) {
    const on = units.get(card) ?? new Set<string>();
    const scenes = i.scenes.filter((s) => on.has(s.id));
    out.set(card, { beats: beats.get(card) ?? [], figures: figures.get(card) ?? [], scenes: scenes.map((s) => s.id), seconds: round(scenes.reduce((n, s) => n + s.durS, 0)) });
  }
  return out;
}

export const useOf = (trace: ReadonlyMap<string, ClaimUse>, cardId: string): ClaimUse => trace.get(cardId) ?? EMPTY;

/** The cut resting on cards Research no longer stands behind: the seconds named, each scene once
 *  across every such card. null when the cut rests on none. */
export function descopedInCut(trace: ReadonlyMap<string, ClaimUse>, scenes: readonly { readonly id: string; readonly durS: number }[], standing: ReadonlyMap<string, CardStanding> | null): VerdictCode | null {
  if (standing === null) return null;
  const out = [...trace].filter(([card, u]) => u.scenes.length > 0 && citationOf(standing, card) === "out");
  if (out.length === 0) return null;
  const on = new Set(out.flatMap(([, u]) => u.scenes));
  const seconds = round(scenes.filter((s) => on.has(s.id)).reduce((n, s) => n + s.durS, 0));
  const first = out[0]?.[0] ?? "";
  return { code: "claim-descoped", text: out.length === 1 ? `${seconds}s of the cut rest on descoped ${first}` : `${seconds}s of the cut rest on ${out.length} descoped cards` };
}

/** A verdict held from READY by a code (the claim-descoped hold), or unchanged without one. */
export function heldBy(v: PartVerdict, code: VerdictCode | null): PartVerdict {
  if (code === null) return v;
  return { state: v.state === "ready" ? "working" : v.state, codes: [code, ...v.codes] };
}
