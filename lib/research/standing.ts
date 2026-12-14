import { decodeStep } from "@gt/domain/steps/record";
import { RESEARCH_NOTEBOOK, RESEARCH_SCOPE } from "@gt/domain/steps/research";

import { buildCards, type Card } from "@/lib/notebook/cards";
import { sourceOf, type NotebookSource } from "@/lib/notebook/source";
import type { Notebook } from "@/lib/notebook/types";
import { reviseNotebook, type NotebookRevision } from "@/lib/research/revisions";
import { optInIds, scopeSummary, stateOf, type Scope } from "@/lib/research/scope";

// A CARD'S STANDING AT READ TIME (registry evidence-bound-visuals: "the grade travels, or the
// citation launders"). A figure cites a card by id when it is drawn; the card can be descoped,
// broken by a descope under it, killed by a follow-up, or graded low afterwards. Every reader
// downstream of Research - the frames verdict, the bind picker, the operator's bind - asks THIS
// for what a card supports now, so none of them freezes the card as it was when the figure was
// bound. Pure over the notebook, its applied revisions and the scope: the fixture's working
// record and the real side's step records reach the same function.

export type Confidence = "high" | "medium" | "low";

export type CardStanding = {
  readonly scope: "in" | "descoped" | "not-taken";
  readonly confidence?: Confidence;
  /** A descope under this card (`woundsOf`): broken when nothing it rests on survives. */
  readonly wound?: "broken" | "weakened";
  readonly loadBearing: boolean;
};

/** The notebook dealt now: the base with every applied revision laid over it. */
export function activeSource(base: NotebookSource | null, revisions: readonly NotebookRevision[]): NotebookSource | null {
  if (base === null) return null;
  if (revisions.length === 0) return base;
  const { notebook } = reviseNotebook(base.notebook, revisions);
  return sourceOf(notebook, { kind: base.kind, conclusions: base.conclusions, dimensions: base.dimensions, tags: base.tags });
}

/** The active notebook and its cards, or null while there is no notebook. */
export function dealtCards(base: NotebookSource | null, revisions: readonly NotebookRevision[]): { source: NotebookSource; cards: Card[] } | null {
  const source = activeSource(base, revisions);
  return source === null ? null : { source, cards: buildCards(source) };
}

/** Every card's standing, by id. A fact a revision killed is no card, so it has no standing. */
export function standingFrom(base: NotebookSource | null, revisions: readonly NotebookRevision[], scope: Scope): ReadonlyMap<string, CardStanding> | null {
  const dealt = dealtCards(base, revisions);
  if (dealt === null) return null;
  const optIn = optInIds(dealt.source);
  const wounds = new Map(scopeSummary(dealt.cards, scope, dealt.source).wounds.map((w) => [w.cardId, w.severity]));
  const out = new Map<string, CardStanding>();
  for (const c of dealt.cards) {
    const st = stateOf(scope, c.id, optIn);
    const wound = wounds.get(c.id);
    out.set(c.id, {
      scope: !st.descoped ? "in" : c.optIn === true ? "not-taken" : "descoped",
      ...(c.confidence === undefined ? {} : { confidence: c.confidence }),
      ...(wound === undefined ? {} : { wound }),
      loadBearing: c.loadBearing === true,
    });
  }
  return out;
}

type Records = ReadonlyMap<string, Readonly<Record<string, unknown>>>;
type SourceMeta = { readonly kind: NotebookSource["kind"]; readonly conclusions: NotebookSource["conclusions"]; readonly dimensions: NotebookSource["dimensions"]; readonly tags: NotebookSource["tags"] };

const isObj = (x: unknown): x is Readonly<Record<string, unknown>> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Every card's standing from a project's step records (research-notebook, research-scope), or
 *  null when the project holds no notebook. The notebook was validated when its turn landed. */
export function standingOf(records: Records): ReadonlyMap<string, CardStanding> | null {
  const rawNb = records.get("research-notebook");
  if (rawNb === undefined) return null;
  const nb = decodeStep(RESEARCH_NOTEBOOK, rawNb);
  if (!nb.ok || nb.value.notebook === null) return null;
  const meta = isObj(rawNb["source"]) ? (rawNb["source"] as SourceMeta) : undefined;
  const base = sourceOf(nb.value.notebook as unknown as Notebook, meta === undefined ? { kind: "researched" } : { kind: meta.kind, conclusions: meta.conclusions, dimensions: meta.dimensions, tags: meta.tags });
  const rawScope = records.get("research-scope");
  const sc = rawScope === undefined ? undefined : decodeStep(RESEARCH_SCOPE, rawScope);
  const scope: Scope = sc !== undefined && sc.ok ? (sc.value.scope as Scope) : {};
  return standingFrom(base, nb.value.revisions as unknown as readonly NotebookRevision[], scope);
}

/** What a citation of `cardId` supports now, as a figure reads it: `out` when the card is not in
 *  scope, broken, or no longer in the notebook; `low` when the notebook grades it low (the cap
 *  lib/frames/sceneSpec.ts holds the direction pass to); `sound` otherwise. Medium is not capped,
 *  sceneSpec's own reasoning. */
export type CitationStanding = "sound" | "out" | "low";
export function citationOf(standing: ReadonlyMap<string, CardStanding>, cardId: string): CitationStanding {
  const s = standing.get(cardId);
  if (s === undefined || s.scope !== "in" || s.wound === "broken") return "out";
  return s.confidence === "low" ? "low" : "sound";
}
