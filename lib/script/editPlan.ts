// THE EDIT PLAN — what the model returns, and what the app does with it.
//
// The shape is deliberately "a list of edits", not "a set of scripts". A model
// that hands back whole scripts voids every review the creator already did and
// every check computed against the beats it discarded; see
// pipeline/RECALIBRATE-PROMPT.md § THE RULE.
//
// Applying a plan produces NEW BEATS, and attribution is recomputed from those
// beats. That is what closes the gap the UAT pass found: with the mock, weights
// moved while the beat chain stayed put, so the Candidates tab showed a script
// that no longer matched its own numbers.

import type { Beat, Connector, ScriptRender } from "@/lib/script/types";
import { RENDERS } from "@/lib/script/renders";
import { splitAcross, type Usage } from "@/lib/script/impact";
import { chainOf } from "@/lib/script/chainBase";
import type { Version } from "@/lib/script/versions";
import type { ScriptDraft } from "@/lib/script/draft";

export type EditOp = "retime" | "rewrite" | "cut" | "insert";

export interface Edit {
  renderId: string;
  op: EditOp;
  /** The beat being changed. On `insert`, the beat to insert AFTER. */
  beatAt?: string;
  afterBeatAt?: string;
  /** `retime` and `insert`. */
  seconds?: number;
  /** `rewrite` and `insert`. */
  text?: string;
  label?: string;
  connector?: Connector;
  /** Notebook card ids the beat rests on. Required on rewrite/insert — the
   *  matrix is recomputed from this, so a wrong list produces a lying matrix. */
  cards?: string[];
  why: string;
}

export interface EditPlan {
  edits: Edit[];
  refusals: { note: string; why: string }[];
  summary: string;
}

/** The shape the engine must return, stated to it as JSON Schema.
 *
 *  The local CLI has no `output_config.format`, so unlike the API path this is a
 *  REQUEST, not a guarantee — which is exactly why `parseEditPlan` below exists.
 *  Trading structured outputs for subscription auth means the validation the
 *  server used to do has to happen here instead; that cost is real and is paid
 *  in one function rather than spread through the callers.
 *
 *  A FUNCTION OF THE DRAFT (script-phase-A). The `renderId` enum used to be
 *  `RENDERS.map(…)`, so the contract itself forbade the model from naming any
 *  render that did not ship in the repo. Key order is part of the contract too:
 *  the recalibrate cassettes are keyed by `sha256(JSON.stringify(schema))`, and
 *  the fixture draft's schema is pinned byte-identical to the old constant. */
export function editPlanSchema(draft: { renders: readonly { id: string }[] }) {
  return {
    type: "object",
    properties: {
      edits: {
        type: "array",
        items: {
          type: "object",
          properties: {
            renderId: { type: "string", enum: draft.renders.map((r) => r.id) },
            op: { type: "string", enum: ["retime", "rewrite", "cut", "insert"] },
            beatAt: { type: "string", description: "mm:ss of the beat being changed" },
            afterBeatAt: { type: "string", description: "insert only — the beat to insert after" },
            seconds: { type: "integer", description: "retime/insert — how long the beat holds" },
            text: { type: "string", description: "rewrite/insert — the spoken line" },
            label: { type: "string", description: "insert — the beat's craft label" },
            connector: { type: "string", enum: ["BUT", "THEREFORE"], description: "insert — link to the previous beat. Required on an insert; a plan without it is rejected" },
            cards: {
              type: "array",
              items: { type: "string" },
              description: "rewrite/insert — notebook card ids this beat rests on. Required.",
            },
            why: { type: "string", description: "written for the person deciding whether to accept it" },
          },
          required: ["renderId", "op", "why"],
          additionalProperties: false,
        },
      },
      refusals: {
        type: "array",
        items: {
          type: "object",
          properties: { note: { type: "string" }, why: { type: "string" } },
          required: ["note", "why"],
          additionalProperties: false,
        },
      },
      summary: { type: "string" },
    },
    required: ["edits", "refusals", "summary"],
    additionalProperties: false,
  } as const;
}

/** The fixture renders' schema: what the recalibrate turn hands the engine
 *  (lib/turns/kinds/recalibrate.ts) and what its cassettes are keyed to. The
 *  producer still recalibrates only the three fixture renders (lib/producers/
 *  script.ts, "KEPT v1 LIMIT"), so a composed draft's schema is not sent yet. */
export const EDIT_PLAN_SCHEMA = editPlanSchema({ renders: RENDERS });

/** One edit's declared properties and their types - the same for every draft
 *  (only `renderId`'s enum varies), so parseEditPlan walks THIS rather than a
 *  hand list that a new property could slip past. `renderId` and `op` are
 *  checked against their enums separately. */
const EDIT_PLAN_ITEM: Readonly<Record<string, { readonly type: string }>> = EDIT_PLAN_SCHEMA.properties.edits.items.properties;

/* ------------------------------------------------------------ application */

const toS = (m: string) => {
  const [a, b] = m.split(":").map(Number);
  return (a || 0) * 60 + (b || 0);
};
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** How long a beat holds, as a whole second.
 *
 *  The schema asks for an integer, but the local CLI has no `output_config`, so
 *  that is a request rather than a guarantee (see the note on EDIT_PLAN_SCHEMA)
 *  — and a fractional duration has nowhere to live: `mmss` would lay the next
 *  beat at "1:07.5", and the share split would have to round it anyway. Rounded
 *  once, here, where the number enters. */
const holds = (s: number) => Math.max(1, Math.round(s));

/** A beat whose connector argues from a predecessor the plan removed or
 *  displaced. Structural, not lexical: the gate that runs after apply is
 *  `gateChains`, which reads evidence and hedge words, so a chain broken at a
 *  seam passes it — the successor's BUT is still a BUT, it just no longer has
 *  anything to be BUT of. */
export interface ChainBreak {
  /** The beat's mark in the APPLIED render — where the reviewer will look. */
  at: string;
  connector: Connector;
  /** Written for the person deciding whether to accept the plan. */
  why: string;
}

export interface AppliedRender {
  beats: Beat[];
  /** Re-checked at the seam, every apply. Empty is the normal answer. */
  chainBreaks: ChainBreak[];
  /** beat mark → card ids, carried by the beats themselves. */
  attribution: Record<string, string[]>;
  /** Seconds each beat holds, after the edits. */
  seconds: Record<string, number>;
}

/** Apply one render's edits, producing new beats and a fresh attribution.
 *
 *  Beat marks are RECOMPUTED from durations rather than trusted from the model:
 *  a plan that retimes beat 3 changes where beats 4..n start, and asking a model
 *  to keep a whole timeline arithmetically consistent is asking it to do the
 *  job a `reduce` does perfectly. */
export function applyEdits(
  render: ScriptRender,
  edits: Edit[],
  baseAttribution: Record<string, string[]>,
): AppliedRender {
  const mine = edits.filter((e) => e.renderId === render.id);

  // Start from the current beats, each with its duration and cards.
  // `wasAfter` is the beat this one's connector was WRITTEN FOR: the mark that
  // stood in front of it in the base render, or null for the opener. An
  // inserted beat carries `undefined` — its connector was authored for the
  // position the plan put it in, so it has no displaced predecessor to lose.
  type Row = { beat: Beat; seconds: number; cards: string[]; wasAfter?: string | null };
  const rows: Row[] = render.beats.map((b, i) => {
    const next = i + 1 < render.beats.length ? toS(render.beats[i + 1].at) : render.durationS;
    return {
      beat: { ...b },
      seconds: Math.max(0, next - toS(b.at)),
      cards: baseAttribution[b.at] ?? [],
      wasAfter: i === 0 ? null : render.beats[i - 1].at,
    };
  });

  const at = (mark?: string) => rows.findIndex((r) => r.beat.at === mark);
  const taken = new Set(render.beats.flatMap((b) => (b.beatId === undefined ? [] : [b.beatId])));
  const freshId = (): string => {
    let k = render.beats.length + 1;
    while (taken.has(`b${k}`)) k++;
    taken.add(`b${k}`);
    return `b${k}`;
  };

  for (const e of mine) {
    if (e.op === "cut") {
      const i = at(e.beatAt);
      if (i >= 0) rows.splice(i, 1);
      continue;
    }
    if (e.op === "retime") {
      const i = at(e.beatAt);
      if (i >= 0 && typeof e.seconds === "number") rows[i].seconds = holds(e.seconds);
      continue;
    }
    if (e.op === "rewrite") {
      const i = at(e.beatAt);
      if (i < 0) continue;
      if (e.text) rows[i].beat = { ...rows[i].beat, text: e.text };
      if (e.label) rows[i].beat = { ...rows[i].beat, label: e.label };
      if (e.cards) rows[i].cards = e.cards;
      if (typeof e.seconds === "number") rows[i].seconds = holds(e.seconds);
      continue;
    }
    if (e.op === "insert") {
      const i = at(e.afterBeatAt);
      rows.splice(i < 0 ? rows.length : i + 1, 0, {
        beat: {
          // A new beat gets a new identity; every survivor keeps the one it came with.
          beatId: freshId(),
          at: "pending",
          kind: "movement",
          label: e.label ?? "inserted",
          // Undeclared stays undeclared. A default here was a THEREFORE nobody
          // asserted; `parseEditPlan` refuses the missing word for model output.
          connector: e.connector ?? null,
          text: e.text ?? "",
        },
        seconds: holds(e.seconds ?? 8),
        cards: e.cards ?? [],
      });
    }
  }

  // Re-lay the timeline. Marks are derived, never asserted.
  let clock = 0;
  const beats: Beat[] = [];
  const attribution: Record<string, string[]> = {};
  const seconds: Record<string, number> = {};
  const chainBreaks: ChainBreak[] = [];
  for (const r of rows) {
    const mark = mmss(clock);
    beats.push({ ...r.beat, at: mark });
    attribution[mark] = r.cards;
    seconds[mark] = r.seconds;
    clock += r.seconds;
  }

  // THE STRUCTURAL INVARIANT, RE-CHECKED AT THE SEAM THE PLAN TOUCHED.
  //
  // `cut` splices a row out and every survivor keeps the connector it was
  // written with — so the beat after a cut argues BUT or THEREFORE from a beat
  // that is no longer in front of it, and the argument now runs against
  // whatever landed there. Nothing downstream can see this: `gateChains` is
  // lexical, and both beats are individually well-formed. It is only visible
  // HERE, where what changed is still known.
  //
  // Reported, never repaired. Rewriting a connector to fit its new neighbour is
  // an edit nobody asked for, made by the code least qualified to judge the
  // argument — the answer is to fix the chain or refuse the note.
  rows.forEach((r, i) => {
    const c = r.beat.connector;
    if (c !== "BUT" && c !== "THEREFORE") return;
    if (r.wasAfter === undefined) return; // inserted: authored for this position
    const nowAfter = i === 0 ? null : (rows[i - 1].beat.at ?? null);
    if (nowAfter === r.wasAfter) return;
    chainBreaks.push({
      at: beats[i].at,
      connector: c,
      why:
        nowAfter === null
          ? `opens the render carrying "${c}", which argues from ${r.wasAfter} — the beat it answered is gone.`
          : `carries "${c}" written for ${r.wasAfter ?? "the opening"}, and now follows ${nowAfter}. The connector asserts a relation to a beat that is no longer in front of it.`,
    });
  });

  return { beats, attribution, seconds, chainBreaks };
}

/** Turn applied renders into the `impact` map the matrix reads.
 *
 *  `splitAcross` rather than a loop that adds the beat's whole duration once per
 *  card — the SAME function the baseline is built with (impact.ts), because a
 *  delta between two differently-computed numbers is not a delta. Crediting the
 *  full duration to every card a beat rests on is what made `budgetOf` sum to a
 *  multiple of the runtime and report a candidate as hundreds of seconds over
 *  budget while the engine's own summary said ten.
 *
 *  THE CUT RECORDS ARE SEEDED, and their absence was a real divergence between
 *  the two engines. `recalibrate()` copies `base.impact` before it applies
 *  anything, so the `kind: "cut"` rows impact.ts builds from each render's
 *  `cutFacts` survive a simulated pass. This function started from `{}` and only
 *  ever wrote `spoken`, so a MODEL pass silently turned every deliberate
 *  exclusion into `unused`. Three things went with them:
 *    · the ✕ and its `why` in the matrix — a fact the render excluded on the
 *      record became indistinguishable from one nobody had considered
 *    · MatrixFootnotes' "in no render" count, quietly inflated
 *    · GUARD 4. `unsupportedIn` builds its `gone` set partly from
 *      `RENDERS.every(… === "cut")`, and nothing was ever `cut` here — so a card
 *      every render had cut was not counted as gone, and stranded turns went
 *      unreported on precisely the path where a model had just rewritten the
 *      script. recalibrate.ts calls GUARD 4 "literally the same function on both
 *      paths"; the function was, its input was not.
 *
 *  SPOKEN WINS OVER A SEEDED CUT HERE, which is the opposite of impact.ts, and
 *  the asymmetry is the point. There, the attribution table and `cutFacts` are
 *  two hand-authored claims about the SAME script, so a clash means the table is
 *  wrong and the cut wins loudly. Here the plan is NEWER than `cutFacts`: an
 *  edit that gives a previously-cut fact a line is the model deliberately
 *  reinstating it, and letting a stale declaration erase that would discard the
 *  work and lie about the script. */
export function impactFrom(
  applied: Record<string, AppliedRender>,
  draft?: Pick<ScriptDraft, "renders">,
): Record<string, Record<string, Usage>> {
  const out: Record<string, Record<string, Usage>> = {};
  for (const r of draft?.renders ?? RENDERS) {
    const a = applied[r.id];
    const map: Record<string, Usage> = {};
    for (const c of r.cutFacts) map[c.factId] = { kind: "cut", seconds: 0, beats: [], why: c.why };
    if (a) {
      for (const [mark, cards] of Object.entries(a.attribution)) {
        const shares = splitAcross(a.seconds[mark] ?? 0, cards.length);
        cards.forEach((id, i) => {
          // Only accumulate onto a previous SPOKEN row — a seeded cut carries
          // no seconds and no beats, and adding to it would start the tally at
          // a row that means "not in this render".
          const prev = map[id];
          const spoken = prev?.kind === "spoken" ? prev : undefined;
          map[id] = {
            kind: "spoken",
            seconds: (spoken?.seconds ?? 0) + shares[i],
            beats: [...(spoken?.beats ?? []), mark],
          };
        });
      }
    }
    out[r.id] = map;
  }
  return out;
}

/* ------------------------------------------------------------- validation */

export class PlanError extends Error {}

/** Extract and validate a plan from the engine's raw text.
 *
 *  Rejects rather than repairs. A plan that is the wrong shape means the engine
 *  misunderstood the job, and quietly patching it produces edits nobody
 *  specified — the failure mode that is hardest to notice afterwards, because
 *  the result still looks like a plan. */
export function parseEditPlan(
  raw: string,
  opts?: { base?: Version; renders?: unknown[]; draft?: Pick<ScriptDraft, "renders"> },
): EditPlan {
  const text = raw.trim();
  // Tolerate a ```json fence; tolerate nothing else.
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();

  let j: unknown;
  try {
    j = JSON.parse(body);
  } catch {
    throw new PlanError("The engine did not return JSON.");
  }
  if (!j || typeof j !== "object") throw new PlanError("The engine returned JSON that is not an object.");

  const o = j as Record<string, unknown>;
  if (!Array.isArray(o.edits)) throw new PlanError("The plan has no `edits` array.");
  if (typeof o.summary !== "string") throw new PlanError("The plan has no `summary`.");

  // The renders a plan may name are the DRAFT's when one is handed in — a fixture
  // id against a draft that does not hold it is a render that does not exist.
  const renders: readonly ScriptRender[] = opts?.draft?.renders ?? RENDERS;
  const renderIds = new Set(renders.map((r) => r.id));
  const ops = new Set<EditOp>(["retime", "rewrite", "cut", "insert"]);
  /** The marks an edit may name, per render. Resolved against base version beats
   *  or payload renders when supplied, else the draft's beats, falling back to
   *  fixture beats. */
  const draftBeats = (renderId: string) => opts?.draft?.renders.find((r) => r.id === renderId)?.beats;
  const marksOf = (renderId: string) => {
    if (opts?.base) {
      const beats = opts.base.beats?.[renderId] ?? draftBeats(renderId) ?? chainOf(undefined, renderId);
      return new Set(beats.map((b) => b.at));
    }
    if (Array.isArray(opts?.renders)) {
      const match = (opts.renders as Record<string, unknown>[]).find((r) => String(r?.id) === renderId);
      if (match && Array.isArray(match.beats)) {
        return new Set((match.beats as { at: string }[]).map((b) => b.at));
      }
    }
    return new Set((draftBeats(renderId) ?? chainOf(undefined, renderId)).map((b) => b.at));
  };

  const edits: Edit[] = o.edits.map((raw, i) => {
    const where = `edits[${i}]`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new PlanError(`${where} is not an edit object.`);
    const e = raw as Record<string, unknown>;
    if (typeof e.renderId !== "string" || !renderIds.has(e.renderId))
      throw new PlanError(`${where} names a render that does not exist: ${String(e.renderId)}`);
    if (typeof e.op !== "string" || !ops.has(e.op as EditOp))
      throw new PlanError(`${where} has an unknown op: ${String(e.op)}`);
    const op = e.op as EditOp;
    if (op !== "insert" && typeof e.beatAt !== "string")
      throw new PlanError(`${where} is a ${op} with no beatAt.`);
    if (op === "insert" && typeof e.afterBeatAt !== "string")
      throw new PlanError(`${where} is an insert with no afterBeatAt.`);
    // The one rule worth failing the whole plan over: a beat that speaks must
    // declare what it rests on, because every number in the matrix is derived
    // from that declaration.
    if ((op === "rewrite" || op === "insert") && !Array.isArray(e.cards))
      throw new PlanError(`${where} is a ${op} with no \`cards\` — a beat must declare the notebook ids it rests on.`);
    if (typeof e.why !== "string" || !e.why.trim())
      throw new PlanError(`${where} has no \`why\`.`);
    // An insert is the one edit that authors a NEW relation to the beat in front
    // of it, so its connector is declared or the plan fails. The schema asks and
    // cannot require; `applyEdits` used to fill the gap with THEREFORE, which is
    // a causal claim nobody made, and passed AND THEN or any other word through
    // into the chain. The trailer's `checkConnectors` already reads undeclared as
    // unmeasured, never as causal — this is the same rule at the explainer's door.
    if (op === "insert" && e.connector !== "BUT" && e.connector !== "THEREFORE")
      throw new PlanError(
        `${where} is an insert whose connector is ${e.connector === undefined ? "missing" : `"${String(e.connector)}"`}. ` +
          `Name the relation to the beat before it: BUT or THEREFORE. If the only honest connector is AND THEN, the beat is a list item, not a link.`,
      );
    // EVERY DECLARED TYPE, read off the schema the engine was handed. Only
    // `cards` and the marks were ever type-checked, so a retime whose seconds
    // arrived as "9" retimed nothing, a label of 42 reached the beat, and a
    // rewrite whose text was 42 passed here and threw a TypeError out of the
    // gate the applied chain is run through. A property the plan leaves out is
    // absent; one it sends is the declared type or the plan fails. `integer` is
    // held as "a finite number": `holds` rounds a fraction where it enters.
    for (const [k, p] of Object.entries(EDIT_PLAN_ITEM)) {
      const v = e[k];
      if (v === undefined) continue;
      const fits =
        p.type === "string" ? typeof v === "string"
        : p.type === "integer" ? typeof v === "number" && Number.isFinite(v)
        : Array.isArray(v) && v.every((x) => typeof x === "string");
      if (!fits) throw new PlanError(`${where} has a \`${k}\` that is not ${p.type === "array" ? "a list of ids" : `a${p.type === "integer" ? "n" : ""} ${p.type}`}: ${JSON.stringify(v)}.`);
    }
    if (op === "retime" && e.seconds === undefined) throw new PlanError(`${where} is a retime with no \`seconds\`, so it would change nothing.`);

    // A MARK THAT NAMES NO BEAT FAILS THE PLAN, because the alternative is that
    // it fails silently. `applyEdits` resolves marks with `findIndex`, and -1
    // has three meanings there and a voice for none of them: a `cut`, `rewrite`
    // or `retime` simply does not happen, and an `insert` lands at the END of
    // the render instead of where it was asked for — a beat relocated to the
    // close of the script with nothing anywhere saying so. Nothing counts them
    // either: refusals, conflicts and unsupported each have a channel on the
    // pad, and "3 of your 7 edits named beats that do not exist" has none.
    //
    // This is the rule this function already states about itself — "Rejects
    // rather than repairs … quietly patching it produces edits nobody
    // specified, the failure mode that is hardest to notice afterwards, because
    // the result still looks like a plan." It checked that a mark was a STRING
    // and never that it resolved, which is that same gap one type down.
    //
    // LAST of the per-edit checks, deliberately. A plan missing `cards` or
    // `why` AND carrying a bad mark should still be reported as the missing
    // field: those are the model misunderstanding the contract, this is it
    // misreading the script, and the first is the more useful thing to say.
    const marks = marksOf(e.renderId);
    const named = op === "insert" ? (e.afterBeatAt as string) : (e.beatAt as string);
    if (!marks.has(named))
      throw new PlanError(
        `${where} is a ${op} on ${e.renderId} at "${named}", which names no beat in that render. Its beats are ${[...marks].join(", ")}.`,
      );

    return e as unknown as Edit;
  });

  // The model's own refusals are shown as its word, so they are held to their
  // shape like everything else: absent reads as none, anything else is a list of
  // {note, why} strings or the plan fails. `"x"` used to become [] in silence.
  if (o.refusals !== undefined) {
    const ok = Array.isArray(o.refusals) && o.refusals.every((r) => !!r && typeof r === "object" && typeof (r as Record<string, unknown>).note === "string" && typeof (r as Record<string, unknown>).why === "string");
    if (!ok) throw new PlanError("The plan's `refusals` is not a list of {note, why}.");
  }

  return {
    edits,
    refusals: (o.refusals as EditPlan["refusals"] | undefined) ?? [],
    summary: o.summary,
  };
}
