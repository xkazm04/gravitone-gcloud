// A SHORT DERIVED FROM ONE CLAIM (tiger S3) - the pure half: which cards a claim needs to stand
// (its closure), the scope that keeps exactly those, the digest a parent's scope is pinned by, and
// the derived-short contract over a candidate.
//
// THE CLOSURE is the focus plus everything it rests on (`Card.dependsOn`), what qualifies or
// bounds it, and what contests it - a fact's `qualifies` / `contests` edges, read in BOTH
// directions, because a claim cut from the long video keeps its counter-evidence or it is not the
// same claim (the registry's derived-short-contract risk: narrowing to one claim must not strip
// the context that makes it defensible). The walk is transitive. A card the library marks
// required (the steel-man) is always in: it cannot be descoped in any project, so a closure that
// left it out would be a scope the research part refuses.
//
// THE CONTRACT. Four rules are computed here and read pass or violation: runtime against the
// target, words against floor(s x wpm / 60), the hook at 0:00, every attributed card inside the
// closure - but the close's, which may name the parent's different question (rules 2 and 3). The four rules of the registry's contract (complete alone; the withheld thing is a
// different question; the pointer explicit and last; no parent dependence) are not measurable by
// any check here - "the author is structurally the least qualified person to detect the failure"
// - so each reads `unmeasured` until a person decides it. A render's own check row for one of them
// is the model's claim about itself: it rides as the finding's quote, never as its verdict.

import { createHash } from "node:crypto";

import { err, ok, type Result } from "@gt/domain/errors";
import type { DeriveFrom } from "@gt/domain/produce";
import { CONTRACT_RULES, type ContractRule, type ContractVerdict, type Finding } from "@gt/domain/partView";

import type { NotebookSource } from "@/lib/notebook/source";
import { stateOf, type Card, type Scope } from "@/lib/research/scope";
import { atSeconds } from "@/lib/script/trailer/types";
import type { Beat, CheckRow, ScriptRender } from "@/lib/script/types";
import { COMPOSE_TEMPLATE_RANGES } from "@/lib/script/validate";

export const SHORT_TEMPLATE = "short-form-clip";
export const SHORT_RECIPE = `film/${SHORT_TEMPLATE}`;

/** The derivation as the child's research-lineage record holds it. */
export type Lineage = {
  readonly parentId: string;
  readonly parentTitle: string;
  readonly versionId: string;
  readonly scopeDigest: string;
  readonly focal: string;
  readonly targetS: number;
  readonly wpm: number;
  readonly closure: readonly string[];
};

export type Decided = Readonly<Record<string, Readonly<Partial<Record<ContractRule, { readonly verdict: ContractVerdict; readonly at: number }>>>>>;

/** The machine whose rows land a derived child's research (the import's `v1-import` shape). */
export const deriveActorId = (parentId: string): string => `derive:${parentId}`;

export const wordBudget = (targetS: number, wpm: number): number => Math.floor((targetS * wpm) / 60);

/** The closure of `focus` over depends-on, qualifies and contests (both ways), in card order. */
export function closureOf(cards: readonly Card[], source: NotebookSource, focus: readonly string[]): string[] {
  const facts = new Map((source.notebook.facts ?? []).map((f) => [f.id, f]));
  const ids = new Set(cards.map((c) => c.id));
  const edges = new Map<string, Set<string>>();
  const link = (a: string, b: string): void => {
    if (!ids.has(a) || !ids.has(b)) return;
    (edges.get(a) ?? edges.set(a, new Set()).get(a))?.add(b);
  };
  for (const c of cards) {
    for (const d of c.dependsOn) link(c.id, d);
    const f = facts.get(c.id);
    for (const o of [...(f?.qualifies ?? []), ...(f?.contests ?? [])]) {
      link(c.id, o);
      link(o, c.id);
    }
  }
  const seen = new Set<string>();
  const todo = [...focus, ...cards.filter((c) => c.required === true).map((c) => c.id)].filter((id) => ids.has(id));
  while (todo.length > 0) {
    const id = todo.pop() ?? "";
    if (seen.has(id)) continue;
    seen.add(id);
    for (const n of edges.get(id) ?? []) if (!seen.has(n)) todo.push(n);
  }
  return cards.filter((c) => seen.has(c.id)).map((c) => c.id);
}

/** Every card decided: the closure in, everything else out (an opt-in conclusion included). */
export function closureScope(cards: readonly Card[], closure: readonly string[]): Scope {
  const keep = new Set(closure);
  return Object.fromEntries(cards.map((c) => [c.id, { descoped: !keep.has(c.id), liked: false, deepen: false }]));
}

/** A scope's identity: the notebook it was decided on and the cards it keeps. A like or a deepen
 *  costs the script nothing (lib/research/scope.ts `scopeDiffs`) and does not move it. */
export function scopeDigestOf(notebookDigest: string, cards: readonly Card[], scope: Scope, optIn: ReadonlySet<string>): string {
  const kept = cards.filter((c) => !stateOf(scope, c.id, optIn).descoped).map((c) => c.id);
  return createHash("sha256").update(JSON.stringify({ notebookDigest, kept })).digest("hex").slice(0, 16);
}

/** What a derivation reads of its parent. */
export type ParentBasis = {
  readonly id: string;
  readonly title: string;
  readonly source: NotebookSource | null;
  readonly cards: readonly Card[];
  readonly scope: Scope;
  readonly optIn: ReadonlySet<string>;
  /** The accepted version in effect (the last accepted). */
  readonly versionId: string;
  /** The adopted candidate's beat -> cards, when one is adopted. */
  readonly attribution: Readonly<Record<string, readonly string[]>> | null;
};

export type DerivePlan = { readonly lineage: Lineage; readonly scope: Scope; readonly source: NotebookSource };

/** Plan a derivation, or refuse it in the work's words. Nothing is written here. */
export function planDerive(p: ParentBasis, from: DeriveFrom): Result<DerivePlan> {
  const band = COMPOSE_TEMPLATE_RANGES[SHORT_TEMPLATE] ?? [15, 60];
  if (from.targetS < band[0] || from.targetS > band[1]) return err("refused", `a ${SHORT_TEMPLATE} runs ${band[0]}-${band[1]} s; ${from.targetS} s is outside it`);
  if (p.source === null) return err("refused", `${p.title} has no notebook to derive from`);
  if (from.versionId !== p.versionId) return err("conflict", `${p.title}'s accepted version is ${p.versionId}, not ${from.versionId}`);
  let focus: string[];
  if (from.cardId !== undefined) {
    const card = p.cards.find((c) => c.id === from.cardId);
    if (card === undefined) return err("not-found", `${p.title} has no card ${from.cardId}`);
    if (stateOf(p.scope, card.id, p.optIn).descoped) return err("refused", `${card.id} is out of ${p.title}'s scope`);
    focus = [card.id];
  } else {
    if (p.attribution === null) return err("refused", `${p.title} has no adopted candidate to take a beat from`);
    focus = [...(p.attribution[from.beatAt ?? ""] ?? [])];
    if (focus.length === 0) return err("not-found", `no card is stated at ${from.beatAt ?? ""} in ${p.title}'s adopted candidate`);
  }
  const closure = closureOf(p.cards, p.source, focus);
  const lineage: Lineage = {
    parentId: p.id,
    parentTitle: p.title,
    versionId: p.versionId,
    scopeDigest: scopeDigestOf(p.source.digest, p.cards, p.scope, p.optIn),
    focal: from.cardId ?? from.beatAt ?? "",
    targetS: from.targetS,
    wpm: from.wpm,
    closure,
  };
  return ok({ lineage, scope: closureScope(p.cards, closure), source: p.source });
}

/** A dry compose for a derived child stands in with the parent's own short-form renders - the ones
 *  written from the parent's notebook, which the child's notebook is. */
export const derivedStandIn = (l: Pick<Lineage, "parentId"> | undefined, composed: Readonly<Record<string, readonly ScriptRender[]>>): readonly ScriptRender[] =>
  l === undefined ? [] : (composed[l.parentId] ?? []).filter((r) => r.template === SHORT_TEMPLATE);

/* ── the contract ─────────────────────────────────────────────────────────── */

const RULE_NAME: Readonly<Record<ContractRule, string>> = {
  "complete-alone": "complete alone",
  "withheld-differs": "withheld question differs",
  "pointer-last": "pointer explicit and last",
  "no-parent-dependence": "no parent dependence",
};
/** A render's own check row for a rule, by the words the shipped renders label them with. */
const CLAIMED: Readonly<Record<ContractRule, RegExp>> = {
  "complete-alone": /complete on its own/i,
  "withheld-differs": /withheld thing/i,
  "pointer-last": /pointer/i,
  "no-parent-dependence": /dependence on the parent/i,
};

export type ContractCandidate = { readonly id: string; readonly durationS: number; readonly words: number; readonly beats: readonly Pick<Beat, "at" | "kind">[]; readonly checks?: readonly CheckRow[] };

export type Contract = { readonly findings: Finding[]; readonly undecided: ContractRule[]; readonly violations: number; readonly failed: number };

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function contractOf(c: ContractCandidate, attribution: Readonly<Record<string, readonly string[]>>, l: Lineage, decided: Decided): Contract {
  const out: Finding[] = [];
  const f = (rule: string, pass: boolean, detail: string, at?: string): void => {
    out.push({ rule, subject: c.id, verdict: pass ? "pass" : "violation", detail, ...(at === undefined ? {} : { at }) });
  };
  f("runtime", c.durationS <= l.targetS, `${mmss(c.durationS)} against a ${mmss(l.targetS)} target`);
  const budget = wordBudget(l.targetS, l.wpm);
  f("word budget", c.words <= budget, `${c.words} words against ${budget} at ${l.wpm} wpm`);
  const first = c.beats[0];
  const hooked = first !== undefined && first.kind === "hook" && atSeconds(first.at) === 0;
  f("hook", hooked, first === undefined ? "no beats" : `${first.kind} at ${first.at}`, first?.at);
  // The close may open the withheld NEW loop and point at the parent (contract rules 2 and 3): the
  // cards it names are that other question's, not the clip's claim, so they are not held to the closure.
  const keep = new Set(l.closure);
  const closes = new Set(c.beats.filter((b) => b.kind === "close").map((b) => b.at));
  const outside = Object.entries(attribution).flatMap(([at, ids]) => (closes.has(at) ? [] : ids.filter((id) => !keep.has(id)).map((id) => ({ at, id }))));
  f("attribution", outside.length === 0, outside.length === 0 ? `${l.closure.length} cards in the closure` : `${outside.map((o) => o.id).join(", ")} outside the closure`, outside[0]?.at);
  const mine = decided[c.id] ?? {};
  const undecided: ContractRule[] = [];
  let failed = 0;
  for (const rule of CONTRACT_RULES) {
    const d = mine[rule];
    if (d === undefined) undecided.push(rule);
    else if (d.verdict === "fail") failed++;
    const claim = c.checks?.find((x) => CLAIMED[rule].test(x.label));
    out.push({
      rule: RULE_NAME[rule],
      subject: c.id,
      verdict: d === undefined ? "unmeasured" : d.verdict === "pass" ? "pass" : "violation",
      detail: d === undefined ? "undecided" : `decided ${d.verdict}`,
      ...(claim === undefined ? {} : { quote: `${claim.state}: ${claim.detail}` }),
    });
  }
  return { findings: out, undecided, violations: out.slice(0, 4).filter((x) => x.verdict === "violation").length, failed };
}
