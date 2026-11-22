import { z } from "zod";
import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";

// A RESEARCH FOLLOW-UP AS A REAL TURN (Phase 4 wave C, L37). v1's follow-ups were a 700 ms
// canned answer (app/_phases/research/followup.ts `resultFor`: two transcribed results and
// `undefined` for everything else). The answer's shape is v1's `FollowUpResult` - a summary, the
// EFFECTS the board knows (confirms, downgrades, kills, resolves-unknown, adds-fact), sources and
// a verdict - and it passes an ALLOWLIST door before it can become a revision: an effect naming an
// id the notebook does not hold, or "adding" a fact id it already has, refuses the whole answer
// with the ids named, never a partial apply (structured-output: op-grammar-allowlisting,
// schema-validation-and-repair: missing values never arrive as confident defaults).
//
// A FACT ADDED BY A FOLLOW-UP ARRIVES GRADED. The notebook door (lib/notebook/shape.ts) wants every
// fact dated, with PLURAL sources that each carry an evidence class, and a stated confidence; an
// adds-fact with one free-text source would be the one path by which an ungraded claim entered the
// research asset (content-research-grounding). So the effect carries the same fields, and the class
// is never defaulted here or at the applier (lib/research/revisions.ts).

/** lib/notebook/shape.ts EVIDENCE_CLASSES, CONFIDENCES and CLAIM_MAX, as data. This package sits
 *  below lib/ and cannot import them; tests/next-server/producer-step-followup.test.ts holds the
 *  two together (the door's sets are read off NOTEBOOK_SCHEMA, these must equal them). */
export const EVIDENCE_CLASSES = ["primary", "secondary", "aggregator", "vendor", "self-published", "protected"] as const;
export const CONFIDENCES = ["high", "medium", "low"] as const;
export const CLAIM_MAX = 90;

/** The notebook as the turn reads it: ids, claims and the unknowns' questions (lib/notebook/types). */
export type FollowUpNotebook = {
  readonly topic: string;
  readonly facts: readonly { readonly id: string; readonly claim: string; readonly confidence: string }[];
  readonly unknowns: readonly { readonly id: string; readonly what: string }[];
};

const stated = z.object({ kind: z.enum(["confirms", "downgrades", "kills", "resolves-unknown"]), targetId: z.string().min(1), note: z.string().min(1) });
const added = { kind: z.literal("adds-fact"), factId: z.string().min(1), claim: z.string().min(1), asOf: z.string().min(1), note: z.string().optional() };
const verdict = z.enum(["strengthened", "weakened", "resolved", "inconclusive"]);

// Two spellings of one shape. The STRICT one is handed to the engine (its enums constrain decoding
// on a cloud rung). The answer is READ through the LENIENT one, whose enums are plain strings, so a
// wrong class is refused by the door below WITH the fact id named, not by zod without it.
const strictSchema = z.object({
  summary: z.string().min(1),
  effects: z.array(
    z.discriminatedUnion("kind", [
      stated,
      z.object({ ...added, confidence: z.enum(CONFIDENCES), sources: z.array(z.object({ name: z.string().min(1), evidenceClass: z.enum(EVIDENCE_CLASSES) })).min(1) }),
    ]),
  ),
  sources: z.array(z.string()),
  verdict,
});
const lenientSchema = z.object({
  summary: z.string().min(1),
  effects: z.array(
    z.discriminatedUnion("kind", [
      stated,
      z.object({ ...added, confidence: z.string(), sources: z.array(z.object({ name: z.string().min(1), evidenceClass: z.string() })).min(1) }),
    ]),
  ),
  sources: z.array(z.string()),
  verdict,
});
export type FollowUpAnswer = z.output<typeof strictSchema>;
type Lenient = z.output<typeof lenientSchema>["effects"][number];

/** The schema handed to the engine (enforced on a cloud rung, appended on a local one). */
export const followUpJsonSchema = (): Record<string, unknown> => z.toJSONSchema(strictSchema);

const oneOf = <T extends string>(set: readonly T[], v: string): v is T => (set as readonly string[]).includes(v);

/** What the notebook door would say about this fact (lib/notebook/shape.ts: confidence, evidence class, claim budget). */
function doorProblems(e: Lenient & { kind: "adds-fact" }): string[] {
  const out: string[] = [];
  if (!oneOf(CONFIDENCES, e.confidence)) out.push(`confidence "${e.confidence}" is not one of ${CONFIDENCES.join(", ")}`);
  for (const s of e.sources)
    if (!oneOf(EVIDENCE_CLASSES, s.evidenceClass)) out.push(`source "${s.name}" has evidenceClass "${s.evidenceClass}", not one of ${EVIDENCE_CLASSES.join(", ")}`);
  if (e.claim.length > CLAIM_MAX) out.push(`the claim is ${e.claim.length} characters; the budget is ${CLAIM_MAX}`);
  if (/\.$/.test(e.claim.trim())) out.push("the claim ends in a period");
  return out;
}

export function followUpPrompt(nb: FollowUpNotebook, q: { prompt: string; cardId?: string }): string {
  return [
    "You are revising a research notebook with ONE follow-up. Answer with ONE JSON object and nothing else.",
    `Effects you may return: confirms | downgrades | kills (a fact id) · resolves-unknown (an unknown id) · adds-fact (a NEW fact id, its claim of ${CLAIM_MAX} characters or fewer and no trailing period, confidence, asOf - the date you checked - and sources: [{ name, evidenceClass }], at least one, each evidenceClass one of ${EVIDENCE_CLASSES.join(" | ")}).`,
    "A follow-up that only confirms is the suspicious kind: say what weakened, what you could not find, and give verdict `inconclusive` when nothing moved.",
    "",
    "## THE FOLLOW-UP",
    JSON.stringify(q),
    "",
    "## FACTS (id, claim, confidence)",
    JSON.stringify(nb.facts.map((f) => ({ id: f.id, claim: f.claim, confidence: f.confidence }))),
    "",
    "## UNKNOWNS (id, what)",
    JSON.stringify(nb.unknowns.map((u) => ({ id: u.id, what: u.what }))),
    "",
    "## TOPIC",
    nb.topic,
  ].join("\n");
}

/** The answer through its door: shape, then every id against the notebook it revises, then each added fact against the notebook door's rules. */
export function parseFollowUp(raw: unknown, nb: FollowUpNotebook): Result<FollowUpAnswer> {
  const p = parseAt("follow-up answer", lenientSchema, raw);
  if (!p.ok) return p;
  const facts = new Set(nb.facts.map((f) => f.id));
  const unknowns = new Set(nb.unknowns.map((u) => u.id));
  const stray = p.value.effects.flatMap((e) => (e.kind === "adds-fact" ? (facts.has(e.factId) ? [`${e.factId} already exists`] : []) : (e.kind === "resolves-unknown" ? unknowns : facts).has(e.targetId) ? [] : [`${e.targetId} is not in this notebook`]));
  // The SET is checked as well as each effect (op-grammar-allowlisting: a create carries its
  // identity, a relative op is the dangerous class). Two adds of one new id would land the first
  // and drop the second as "already-there" (lib/research/revisions.ts) - a partial apply - and two
  // downgrades of one fact step it down two rungs, where an effect may only ever claim one.
  const seen = new Set<string>();
  for (const e of p.value.effects) {
    const key = e.kind === "adds-fact" ? `add:${e.factId}` : e.kind === "downgrades" ? `down:${e.targetId}` : undefined;
    if (key === undefined) continue;
    if (seen.has(key)) stray.push(e.kind === "adds-fact" ? `${e.factId} is added twice` : `${e.targetId} is downgraded twice`);
    seen.add(key);
  }
  // The door, per added fact: an ungraded or over-budget fact refuses the whole answer, id named.
  for (const e of p.value.effects) if (e.kind === "adds-fact") for (const why of doorProblems(e)) stray.push(`${e.factId} fails the notebook door: ${why}`);
  if (stray.length > 0) return err("invalid", `The engine returned effects this notebook cannot hold (${stray.join("; ")}). Nothing was changed.`);
  // Every class and confidence passed `oneOf` above, so the strict shape holds.
  return ok({ ...p.value, effects: p.value.effects.map((e) => (e.kind === "adds-fact" ? { kind: e.kind, factId: e.factId, claim: e.claim, confidence: e.confidence, sources: e.sources.map((s) => ({ name: s.name, evidenceClass: s.evidenceClass })), asOf: e.asOf, ...(e.note === undefined ? {} : { note: e.note }) } : e)) } as FollowUpAnswer);
}
