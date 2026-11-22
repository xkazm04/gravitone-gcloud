import "server-only";

import { ok, err, type Result } from "@gt/domain/errors";
import type { Candidate, ContractDecision, LineageView, PartVerdict, PartView } from "@gt/domain/partView";
import { optInIds } from "@/lib/research/scope";
import { contractOf, scopeDigestOf, type Contract, type DerivePlan, type Lineage, type ParentBasis } from "@/lib/script/derive";
import { ATTRIBUTION_OF } from "@/lib/script/impact";
import type { ScriptRender } from "@/lib/script/types";
import type { Version } from "@/lib/script/versions";

import { cardsOf, type ResearchRec } from "./fixtureResearch.ts";
import type { ScriptRec } from "./fixtureScript.ts";

// A DERIVED SHORT ON THE PART SIDE (tiger S3), for both sides: the lineage as the views draw it,
// the contract over a candidate, the script verdict's contract step, the `decide-check` op and
// `moved` - read against the PARENT as it is now, so it is stamped on the
// view at the port (./port.ts, ./real.ts), the one place that may read another project.

export type ParentNow = { readonly scopeDigest: string | null; readonly versionId: string } | null;

export const lineageView = (l: Lineage, moved = false): LineageView => ({
  parentId: l.parentId,
  parentTitle: l.parentTitle,
  versionId: l.versionId,
  scopeDigest: l.scopeDigest,
  focal: l.focal,
  targetS: l.targetS,
  wpm: l.wpm,
  closure: l.closure,
  moved,
});

/** A view's optional `lineage` field. */
export const lineageField = (l: Lineage | undefined): { lineage?: LineageView } => (l === undefined ? {} : { lineage: lineageView(l) });

/** The parent's scope digest now (null: no notebook), as `planDerive` pinned it. */
export function scopeDigestNow(r: ResearchRec): string | null {
  const dealt = cardsOf(r);
  return dealt === null ? null : scopeDigestOf(dealt.source.digest, dealt.cards, r.scope, optInIds(dealt.source));
}

/** The accepted version in effect: the last accepted (./fixtureScript.ts `baselineOf`). */
export const acceptedNow = (s: Pick<ScriptRec, "accepted">): string => s.accepted[s.accepted.length - 1]?.id ?? "";

export const parentNowOf = (r: ResearchRec, s: Pick<ScriptRec, "accepted">): ParentNow => ({ scopeDigest: scopeDigestNow(r), versionId: acceptedNow(s) });

/** The parent gone, its accepted version past the pinned one, or its scope digest changed. */
const movedOf = (l: LineageView, now: ParentNow): boolean => now === null || now.versionId !== l.versionId || now.scopeDigest !== l.scopeDigest;

/** Stamp `moved` on a research or script view of a derived project, read against `now(parentId)`. */
export function markMoved(view: PartView, now: (parentId: string) => ParentNow): PartView {
  if (view.kind === "research" && view.data.face === "notebook" && view.data.lineage !== undefined) {
    const l = view.data.lineage;
    return { ...view, data: { ...view.data, lineage: { ...l, moved: movedOf(l, now(l.parentId)) } } };
  }
  if (view.kind === "script" && view.data.face === "document" && view.data.lineage !== undefined) {
    const l = view.data.lineage;
    return { ...view, data: { ...view.data, lineage: { ...l, moved: movedOf(l, now(l.parentId)) } } };
  }
  return view;
}

/* ── the contract ─────────────────────────────────────────────────────────── */

const attributionOf = (base: Version, id: string) => base.attribution?.[id] ?? ATTRIBUTION_OF(id);

export function contractFor(l: Lineage, s: ScriptRec, c: ScriptRender, base: Version): Contract {
  return contractOf({ id: c.id, durationS: c.durationS, words: c.words, beats: base.beats?.[c.id] ?? c.beats, checks: c.checks }, attributionOf(base, c.id), l, s.decided ?? {});
}

/** What a candidate of a derived project adds to its view. */
export function candidateExtras(l: Lineage | undefined, s: ScriptRec, c: ScriptRender, base: Version): Pick<Candidate, "derivedFrom" | "contract"> {
  const derivedFrom = c.derivedFromId === undefined ? {} : { derivedFrom: { id: c.derivedFromId, ...(c.derivedFromBeat === undefined ? {} : { beat: c.derivedFromBeat }) } };
  if (l === undefined) return derivedFrom;
  const k = contractFor(l, s, c, base);
  return { ...derivedFrom, contract: { findings: k.findings, undecided: k.undecided } };
}

/** The script verdict's contract step on the adopted candidate, or null when it passes. */
export function contractVerdict(l: Lineage, s: ScriptRec, adopted: ScriptRender, base: Version): PartVerdict | null {
  const k = contractFor(l, s, adopted, base);
  if (k.violations > 0) return { state: "blocked", codes: [{ code: "contract-violation", text: `${k.violations} contract violation(s) in ${adopted.title}` }] };
  if (k.failed > 0) return { state: "blocked", codes: [{ code: "contract-failed", text: `${k.failed} contract rule(s) decided fail on ${adopted.title}` }] };
  if (k.undecided.length > 0) return { state: "working", codes: [{ code: "contract-undecided", text: `${k.undecided.length} of 4 contract rules undecided` }] };
  return null;
}

/** `decide-check`: one rule's verdict on the adopted candidate of a derived project. */
export function decideCheck(l: Lineage | undefined, s: ScriptRec, op: ContractDecision, at: number): Result<ScriptRec> {
  if (l === undefined) return err("invalid", "not a derived short");
  if (s.adopted === null || !s.candidates.some((c) => c.id === s.adopted)) return err("invalid", "no adopted candidate");
  const mine = s.decided?.[s.adopted] ?? {};
  if (mine[op.rule]?.verdict === op.verdict) return err("invalid", `${op.rule} is already ${op.verdict}`);
  return ok({ ...s, decided: { ...s.decided, [s.adopted]: { ...mine, [op.rule]: { verdict: op.verdict, at } } } });
}

/* ── the derivation's two ends ────────────────────────────────────────────── */

/** What a derivation reads of a parent's research and script records (either side's). */
export function basisOf(id: string, title: string, r: ResearchRec, s: ScriptRec): ParentBasis {
  const dealt = cardsOf(r);
  const base = s.accepted[s.accepted.length - 1];
  const adopted = s.candidates.find((c) => c.id === s.adopted);
  return {
    id,
    title,
    source: dealt?.source ?? null,
    cards: dealt?.cards ?? [],
    scope: r.scope,
    optIn: dealt === null ? new Set() : optInIds(dealt.source),
    versionId: acceptedNow(s),
    attribution: adopted === undefined || base === undefined ? null : attributionOf(base, adopted.id),
  };
}

/** The child's research record: the parent's notebook as it is dealt now, the closure confirmed as
 *  the scope on that notebook's digest, nothing queued, and the lineage. */
export const derivedResearch = (seed: ResearchRec, plan: DerivePlan, topic: string): ResearchRec => ({
  ...seed,
  choice: "notebook",
  topic,
  base: plan.source,
  scope: plan.scope,
  confirmed: plan.scope,
  scopeDigest: plan.source.digest,
  followUps: [],
  revisions: [],
  lineage: plan.lineage,
});

/** The child's title: the parent's, then the focus. */
export const derivedTitle = (parentTitle: string, focal: string): string => `${parentTitle} — short · ${focal}`.slice(0, 200);
