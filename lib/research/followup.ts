// Follow-up research: what comes back when a card is deepened or a question asked.
//
// These two results are REAL — run in the terminal on 2026-08-11 against the same
// notebook, not invented for the prototype. They are here because they demonstrate
// the two outcomes that matter and are easy to forget when designing this surface:
//
//   · a deepen can KILL a fact rather than confirm it (f-liquidity)
//   · a question can RESOLVE an open unknown and add evidence (the whale question)
//
// A follow-up UI that only knows how to render "here is more" is wrong.

import { FACT_BY_ID, UNKNOWN_BY_ID } from "@/lib/notebook/notebook";
import { fixtureSource, type NotebookSource } from "@/lib/notebook/source";
import type { Confidence, FactSource } from "@/lib/notebook/types";

type EvidenceClass = FactSource["evidenceClass"];

export type FollowUpKind = "deepen-card" | "question";

/** What a returned result does to the notebook. */
export type Effect =
  | { kind: "confirms"; targetId: string; note: string }
  | { kind: "downgrades"; targetId: string; note: string }
  | { kind: "kills"; targetId: string; note: string }
  | { kind: "resolves-unknown"; targetId: string; note: string }
  | { kind: "adds-fact"; factId: string; claim: string; confidence: "high" | "medium" | "low"; sources: { name: string; evidenceClass: EvidenceClass }[]; asOf: string; note?: string };

export interface FollowUpRequest {
  id: string;
  kind: FollowUpKind;
  /** For deepen-card. */
  cardId?: string;
  /** The question, or the auto-written reason a card was queued. */
  prompt: string;
  /** Where the system itself suggested the reason. */
  systemReason?: string;
  /** `unanswered` is a TERMINAL state, and it exists because the alternative was
   *  worse: a request this prototype has no transcribed answer for used to sit
   *  at `queued` after the run finished, indistinguishable from one still
   *  waiting its turn. A dispatch that returns nothing has to say so. */
  status: "queued" | "running" | "returned" | "unanswered";
  result?: FollowUpResult;
}

export interface FollowUpResult {
  summary: string;
  effects: Effect[];
  sources: string[];
  /** Stated because a follow-up that only confirms is the suspicious kind. */
  verdict: "strengthened" | "weakened" | "resolved" | "inconclusive";
}

/* ------------------------------------------------------------------ the two real results */

/** The day the two transcripts below were run. They predate graded adds-fact effects, so each source is
 *  graded `aggregator` - the class the applier used to assume for every follow-up source - and the
 *  transcript's words are otherwise verbatim. */
const TRANSCRIBED = "2026-08-11";

export const CANNED: Record<string, FollowUpResult> = {
  /** Deepen on f-liquidity — load-bearing at LOW confidence, the notebook's own danger flag. */
  "f-liquidity": {
    verdict: "weakened",
    summary:
      "The 93% / 7.6x figure still traces to a single vendor (Keyrock) and is not independently corroborated. Worse for the claim: the relationship it describes has broken down in exactly the window this script covers — by Q4 2025, global M2 grew more than 12% while Bitcoin fell roughly 12%. Independent work (CF Benchmarks) finds month-to-month M2/BTC correlation is weak and only strengthens over 6-24 month horizons.",
    effects: [
      { kind: "kills", targetId: "f-liquidity",
        note: "Still single-sourced after a second search. It was already cut from both renders; this closes it rather than leaving it as a temptation." },
      { kind: "adds-fact", factId: "f-m2-divergence",
        claim: "Global M2 grew more than 12% over the last twelve months while Bitcoin fell roughly 12% — the liquidity relationship broke down through 2026",
        confidence: "medium", asOf: TRANSCRIBED, sources: [{ name: "CF Benchmarks", evidenceClass: "aggregator" }, { name: "Onramp research", evidenceClass: "aggregator" }],
        note: "STRONGER than the fact it replaces, and it argues the same thesis: an asset that stopped responding to liquidity is an asset being managed as a position." },
    ],
    sources: [
      "https://www.cfbenchmarks.com/blog/the-m2-bitcoin-relationship-what-the-data-actually-shows",
      "https://onrampbitcoin.com/research/bitcoins-macro-liquidity-cycle",
    ],
  },

  /** The typed question about on-chain whale behaviour. */
  "q-whales": {
    verdict: "resolved",
    summary:
      "Yes — and it resolves the notebook's open contradiction. The accumulation and the distribution are DIFFERENT COHORTS. Wallets over 1,000 BTC absorbed roughly 270,000 BTC in 30 days to 23 April, and CryptoQuant tracked a similar figure again in late June/early July while price fell below $58,000. But mid-sized holders of 100-1,000 BTC distributed about 77,800 BTC over the same 60-day window — slightly MORE than the whales absorbed — and retail wallets distributed too. Heavy whale buying and a falling price are consistent because the buying is being met.",
    effects: [
      { kind: "resolves-unknown", targetId: "u-oncchain-contradiction",
        note: "The 380k accumulation and the 3.67m distribution are not in conflict: they describe different cohorts on different clocks. The notebook's instruction to present them as 'competing readings' can be replaced with the actual answer." },
      { kind: "adds-fact", factId: "f-whale-absorb",
        claim: "Wallets holding over 1,000 BTC accumulated roughly 270,000 BTC in the 30 days to 23 April 2026, and again over a fortnight in late June/early July while price fell below $58,000",
        confidence: "medium", asOf: TRANSCRIBED, sources: [{ name: "CryptoQuant via aggregators", evidenceClass: "aggregator" }] },
      { kind: "adds-fact", factId: "f-midtier-distribute",
        claim: "Holders of 100-1,000 BTC distributed about 77,800 BTC over the same 60-day window — slightly more than the whale cohort absorbed",
        confidence: "medium", asOf: TRANSCRIBED, sources: [{ name: "on-chain cohort analysis via aggregators", evidenceClass: "aggregator" }],
        note: "THE answer to the question. Whale accumulation is real AND cancelled out." },
      { kind: "confirms", targetId: "f-supply-2pct",
        note: "The accumulation in the steel-man is corroborated — but it is now clear it was one cohort, not the market." },
    ],
    sources: [
      "https://www.cryptoseyes.com/insights/whale-accumulation-270k-btc-april-2026/",
      "https://www.cryptopolitan.com/this-btc-cohort-has-the-fastest-accumulation-rate-in-2026/",
      "https://bgeometrics.com/blog/2026-06-bitcoin-2026-whale-accumulation-onchain-cohorts/",
    ],
  },
};

/* ------------------------------------------- where the transcript has been overtaken */

/** THE TRANSCRIPT IS EVIDENCE, AND EVIDENCE CAN BE WRONG.
 *
 *  `CANNED["q-whales"]` states that mid-tier holders distributed 77,800 BTC —
 *  "slightly MORE than the whales absorbed". It is not: 77,800 is 29% of
 *  ~270,000, and the two figures cover different windows. The notebook caught
 *  this (facts.ts, `f-midtier-distribute`) and carries the corrected row, the
 *  arithmetic, and a confidence downgraded to `low`.
 *
 *  Two bad options and one good one. EDITING THE TRANSCRIPT destroys the
 *  evidence — this is what a real run returned on 2026-08-11, and a fixture
 *  quietly rewritten to be right is a fixture that can no longer show how a run
 *  goes wrong. RENDERING IT ALONE lets a reader carry a false sentence away as a
 *  finding, on the one surface whose whole job is to report what research found.
 *  So the transcript stands verbatim and the notebook's version stands beside
 *  it, DERIVED — a hand-typed correction is exactly how the original error
 *  survived three renders.
 *
 *  WHAT COUNTS AS A CORRECTION, and why it is not just "the strings differ".
 *  `f-whale-absorb` also reads differently from its transcript ("over a
 *  fortnight" was dropped) and nothing is wrong with either version. Flagging
 *  that would train the reader to ignore the flag, which is the whole alarm
 *  gone. So a divergence is reported only when the notebook SAYS WHY its row is
 *  what it is — `confidenceNote`, the field the schema requires to be "stated,
 *  never implied". THE LIMIT, stated rather than discovered: a correction landed
 *  without a `confidenceNote` is invisible here. That is a reason to write one,
 *  not a reason to widen this to every wording difference.
 *
 *  Not a general fact-checker. It compares the facts THIS transcript claims to
 *  have added against the notebook's own rows for them, and nothing else. */
export interface Revision {
  factId: string;
  /** What the run returned, verbatim. */
  transcribed: string;
  transcribedConfidence: Confidence;
  /** What the notebook carries now. */
  current: string;
  currentConfidence: Confidence;
  /** Why the confidence is what it is. Present by construction — it is the test. */
  why: string;
  /** The notebook's fuller account of the correction, where it has one. */
  detail?: string;
}

export function revisionsOf(result: FollowUpResult): Revision[] {
  const out: Revision[] = [];
  for (const e of result.effects) {
    if (e.kind !== "adds-fact") continue;
    const f = FACT_BY_ID[e.factId];
    if (!f?.confidenceNote) continue;
    if (f.claim.trim() === e.claim.trim() && f.confidence === e.confidence) continue;
    out.push({
      factId: e.factId,
      transcribed: e.claim,
      transcribedConfidence: e.confidence,
      current: f.claim,
      currentConfidence: f.confidence,
      why: f.confidenceNote,
      detail: f.note,
    });
  }
  return out;
}

/* ------------------------------------------------- where an effect actually stands */

/** WHERE AN EFFECT STANDS against the notebook on screen. Derived every render
 *  from the live card set, never trusted from the transcript.
 *
 *  THERE IS NO APPLY ACTION, and this function does not pretend there could be
 *  one. Applying an effect means editing the notebook, and the notebook here is
 *  a single static module shared by every project — there is nowhere per-project
 *  to write one. The one per-project document that DOES persist is the scope
 *  (useScope.ts), and it records kept-or-cut, not confidence and not new facts.
 *  So every branch below is a statement of fact about what already IS. None of
 *  them is a promise.
 *
 *  Derived rather than written down because the fixture already moved once: these
 *  two results were transcribed from a real terminal run, and the notebook has
 *  since absorbed that run — the facts they add are already cards, the fact they
 *  kill is already deleted, the unknown they resolve is already flagged resolved.
 *  A hardcoded caption would have been true on the day it was written and a lie
 *  by the next fixture change. Same rule `orphanedCuts` follows in the Script
 *  step: a record naming a card the notebook no longer has gets REPORTED, not
 *  quietly drawn as though it still pointed at something. */
export interface Standing {
  /** A few words, drawn beside the effect. */
  label: string;
  /** The whole reason, for the title. */
  why: string;
  /** The notebook on screen already carries this. The effect is not pending —
   *  it landed, before the user ever saw it. */
  landed: boolean;
}

// What is still true once every project can hold its own notebook: the scope
// records kept or cut, and no follow-up has a record to land its effect in.
const GLOBAL_NOTEBOOK = "No effect has a record to land in.";

export function standingOf(e: Effect, cardIds: ReadonlySet<string>): Standing {
  switch (e.kind) {
    case "adds-fact":
      return cardIds.has(e.factId)
        ? {
            label: "already in the notebook",
            landed: true,
            why: `${e.factId} is already a card on the triage board. This result was transcribed from a real run and that run's output is already in the fixture.`,
          }
        : { label: "not applied", landed: false, why: `Adding a fact edits the notebook. ${GLOBAL_NOTEBOOK}` };

    case "kills":
      return cardIds.has(e.targetId)
        ? { label: "not applied", landed: false, why: `Nothing on this surface writes an effect anywhere. ${GLOBAL_NOTEBOOK}` }
        : {
            label: "already gone",
            landed: true,
            why: `This notebook has no card ${e.targetId}. The fact was deleted outright when this round landed — not descoped, removed.`,
          };

    case "confirms":
      return cardIds.has(e.targetId)
        ? {
            label: "changes no decision",
            landed: true,
            why: `A confirmation leaves ${e.targetId} exactly where it is — still a card, still yours to keep or cut. There is nothing to write.`,
          }
        : { label: "no such id here", landed: false, why: `This notebook has no card ${e.targetId}.` };

    case "resolves-unknown": {
      const u = UNKNOWN_BY_ID[e.targetId];
      if (!u)
        return {
          label: "no such id here",
          landed: false,
          why: `This notebook carries no unknown ${e.targetId} — the transcript names an id the fixture does not have.`,
        };
      return u.resolvedBy
        ? { label: "already resolved", landed: true, why: `The notebook already records ${e.targetId} as resolved.` }
        : { label: "not applied", landed: false, why: `Unknowns live in the notebook. ${GLOBAL_NOTEBOOK}` };
    }

    case "downgrades":
      // AND THIS BRANCH CONSULTS THE NOTEBOOK TOO, which it did not.
      //
      // Every other kind checks whether its target is actually here, and says
      // "no such id here" when it is not — the rule this whole function is
      // built on ("a record naming a card the notebook no longer has gets
      // REPORTED, not quietly drawn as though it still pointed at something").
      // `downgrades` returned "not applied" unconditionally, so a transcript
      // naming an id the fixture does not carry read as a legitimate pending
      // effect rather than a broken reference — the one failure the docstring
      // says it exists to prevent, in the one branch that could not detect it.
      //
      // Measured: 4 of the 5 effect kinds consulted `cardIds`; this was the
      // fifth. The CANNED fixture carries no downgrade today, which is exactly
      // why nobody had met it: the kind is in the `Effect` union, the queue
      // renders whatever the union allows, and the first real downgrade would
      // have been the one to find out.
      return cardIds.has(e.targetId)
        ? {
            label: "not applied",
            landed: false,
            why: `Scope records kept or cut, not confidence — a downgrade of ${e.targetId} has nowhere per-project to go. ${GLOBAL_NOTEBOOK}`,
          }
        : { label: "no such id here", landed: false, why: `This notebook has no card ${e.targetId}.` };
  }
}

/** The system writes the reason where it can infer one, so a creator queueing a
 *  card does not have to articulate what the notebook already knows. */
export function suggestedReason(card: {
  loadBearing?: boolean;
  confidence?: string;
  kind: string;
}): string | undefined {
  if (card.loadBearing && card.confidence === "low")
    return "Load-bearing at low confidence — the notebook already flags this as needing a second source before any script may state it.";
  if (card.confidence === "low") return "Low confidence — a second source would decide whether it can be used at all.";
  if (card.kind === "reversal") return "A turn is only as strong as its weakest evidence.";
  return undefined;
}

/** Matches a typed question to a canned result. Prototype only — a real run
 *  dispatches the question to the research process. */
export function matchQuestion(q: string): string | null {
  const s = q.toLowerCase();
  if (/whale|on.?chain|cohort|holder/.test(s)) return "q-whales";
  return null;
}

/** What a dispatch of this request comes back with — or `undefined`, which is
 *  the honest majority case: there are two transcribed answers and nothing else.
 *  One function so the queue cannot decide "answered" one way when it dispatches
 *  and another way when it resolves. */
export function resultFor(
  r: Pick<FollowUpRequest, "kind" | "cardId" | "prompt">,
  source: NotebookSource = fixtureSource(),
): FollowUpResult | undefined {
  // The two transcripts are Bitcoin's. On any other notebook "whale holders" is a
  // question about a different topic, and answering it with them is wrong.
  if (source.kind !== "replay") return undefined;
  const key = r.kind === "question" ? matchQuestion(r.prompt) : (r.cardId ?? null);
  return key ? CANNED[key] : undefined;
}
