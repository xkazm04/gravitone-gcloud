import "server-only";

import { kernel } from "@/lib/kernelStore";
import { LIVE_GATES, openReadyGates, type GateDeps } from "@/lib/parts/gates";
import { projectRecords, revertPart, undoPart, writePartIn, type PartOutcome } from "@gt/kernel/parts/driver";
import type { Reader, Store } from "@gt/kernel/store";
import { driveStep, launchPartAct, partActReceipt, researchProducer, researchUnits, withRecords, type StepFactory, type StepReceipt, type UnitsFn } from "@/lib/producers/research";
import { scriptProducer, scriptUnits } from "@/lib/producers/script";
import { voiceProducer, voiceUnits } from "@/lib/producers/voice";
import { wordsProducer, wordsUnits } from "@/lib/producers/words";
import { scoreProducer, scoreUnits } from "@/lib/producers/score";
import { cutProducer, cutUnits } from "@/lib/producers/cut";
import { framesProducer, framesUnits } from "@/lib/producers/frames";
import { motionProducer, motionUnits } from "@/lib/producers/motion";
import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { dryOnlyFrom } from "@gt/kernel/dryrun";
import { isMusicConfigured } from "@/lib/music/elevenlabs";
import type { EditorKind, PartActKind, PartOp, PartOpResult, PartReceipt, PartView } from "@gt/domain/partView";

import type { ServerPart } from "./port.ts";
import { actModeOf } from "./actMode.ts";
import { isLaterKind, later } from "./kinds.ts";
import { actorOfWho, opPlan, sceneOf, unwrap, viewOf, type OpPlan, type Scene } from "./realScene.ts";
import { markMoved, parentNowOf, type ParentNow } from "./deriveView.ts";
import { researchOf } from "./realResearch.ts";
import { scriptOf } from "./realScript.ts";
import { diffIn, restoreIn } from "./realTrail.ts";
import { withCredentials } from "./cutCredentials.ts";
import { credentialInputsIn } from "@/lib/parts/credentialsRead";

// THE REAL PART SIDE (L36) - the PartPort over the kernel's `parts` module: the part's records
// are rows under their v1 keys, every edit is a row in an append-only op log, undo appends the
// prior value (refused when a job rewrote the record since), a stale base is a conflict that
// hands back the view as it is now. What each op MEANS, each act's units and dry landing, each
// verdict and each view are the per-kind modules' (./fixtureResearch.ts, ./fixtureScript.ts,
// ./kinds.ts), called, not forked; the records of each kind map to and from their working
// records in ./realResearch.ts, ./realScript.ts and each later kind's module, and ./realScene.ts
// reads one part in one reader - this project's plan and records, and nothing else.
//
// Every act is a kernel job under the part kind's producer (L37); its output lands the same way.

export type RealDeps = {
  readonly store: () => Result<Store>;
  readonly now: () => number;
  readonly gates: GateDeps;
  /** How long a confirm waits for its job to end before answering with it running (default ACT_WAIT_MS). */
  readonly actWaitMs?: number;
};

/** The mode an act is priced and launched in: `live` for the voice act alone (./actMode.ts). */
const modeOf = (kind: EditorKind, act: PartActKind): "dry" | "live" => actModeOf(kind, act, { dryOnly: dryOnlyFrom(process.env), keyed: isMusicConfigured() });

/** A dry act lands in milliseconds; a live turn takes minutes and is answered as running. */
const ACT_WAIT_MS = 2500;

/** The producer each editor kind's acts run under (L37), built for the job's own lane, and the
 *  units its receipt and its job's plan step share - ONE row per kind, so a kind can never be
 *  priced and enqueued with no producer to drive it. A kind absent here has no producer bound yet. */
type Bound = { readonly factory: StepFactory; readonly units: UnitsFn };
const BOUND: Readonly<Partial<Record<EditorKind, Bound>>> = {
  research: { factory: researchProducer, units: withRecords(researchUnits) },
  script: { factory: scriptProducer, units: withRecords(scriptUnits) },
  words: { factory: wordsProducer, units: wordsUnits },
  voice: { factory: voiceProducer, units: voiceUnits },
  score: { factory: scoreProducer, units: scoreUnits },
  cut: { factory: cutProducer, units: cutUnits },
  frames: { factory: framesProducer, units: framesUnits },
  motion: { factory: motionProducer, units: motionUnits },
};
/** The receipt and the confirm refuse an unbound kind with the same words. */
const boundOf = (kind: EditorKind): Result<Bound> => {
  const b = BOUND[kind];
  return b === undefined ? err("unavailable", `no producer is bound for a ${kind} part yet`) : ok(b);
};

/** What an unbound kind's act still needs, as the act bar draws a need. */
export const NO_PRODUCER = "a producer";

/**
 * An unbound kind's acts drawn as what they wait on, not as live buttons (fable-ten A). They used
 * to draw ready and fail at the receipt with `boundOf`'s refusal; now the act bar draws each as
 * the need it has (PartEditor: an act with `needs` is a state, not a control), so nothing is
 * pressed that the confirm could never launch. The receipt and the confirm still refuse in
 * `boundOf`'s words for a caller that asks anyway (the MCP door). The article and strips recipes
 * stay composable: their RUN-level producers make them on the Floor (lib/producers/registry.ts).
 */
export function unboundActs(v: PartView): PartView {
  if (BOUND[v.kind] !== undefined) return v;
  return { ...v, acts: v.acts.map((a) => (a.needs.includes(NO_PRODUCER) ? a : { ...a, needs: [...a.needs, NO_PRODUCER] })) };
}

/** A derived Short's parent as it is now, in the same reader (./deriveView.ts); gone reads null. */
function parentNowIn(r: Reader, parentId: string): ParentNow {
  if (r.get("SELECT 1 AS x FROM projects WHERE id = ?", parentId) === undefined) return null;
  const recs = projectRecords(r, parentId).records;
  return parentNowOf(researchOf({ title: parentId }, recs), scriptOf(recs));
}

export function makeRealPart(deps: RealDeps): ServerPart {
  const withStore = <T,>(fn: (s: Store) => Result<T>): Result<T> => {
    const k = deps.store();
    return k.ok ? fn(k.value) : k;
  };
  const kick = (store: Store, projectId: string): void => {
    // After the answer, so a gate that THROWS (a blob root, a clock) is this log line too - never
    // an unhandled rejection in the server process.
    void openReadyGates({ ...deps.gates, store: () => ok(store) }, projectId, { by: "agent", surface: "parts", who: "part-gates" }).then(
      (r) => {
        if (!r.ok) console.error(`[part-gates] ${projectId}: ${r.error.message}`);
      },
      (e: unknown) => console.error(`[part-gates] ${projectId}: ${errorMessage(e)}`),
    );
  };
  const read = (store: Store, projectId: string, key: string): Result<PartView> =>
    unwrap(
      store.read((r) => {
        const s = sceneOf(r, projectId, key, deps.now());
        if (!s.ok) return s;
        const v = withCredentials(viewOf(r, s.value), s.value.ctx, () => credentialInputsIn(r, projectId, s.value.read.plan.parts));
        return ok(markMoved(unboundActs(v), (parentId) => parentNowIn(r, parentId)));
      }),
    );
  const write = (projectId: string, key: string, baseRev: number, op: PartOp | null, run: (t: Reader, s: Scene) => OpPlan) =>
    withStore((store) => {
      const w = store.tx((t) => {
        const s = sceneOf(t, projectId, key, deps.now());
        if (!s.ok) return s;
        const plan = run(t, s.value);
        return writePartIn(t, { projectId, partId: s.value.part.id, baseRev: op === null ? "current" : baseRev, act: plan.act, op: plan.raw, label: plan.label, by: plan.by, next: () => plan.next });
      });
      const o = unwrap(w);
      if (!o.ok) return o;
      kick(store, projectId);
      const view = read(store, projectId, key);
      if (!view.ok) return view;
      return ok({ outcome: o.value, view: view.value });
    });

  /** A kernel verb that appends a row by itself (undo, revert): run it, kick the gates, answer the view. */
  const back = (projectId: string, key: string, run: (store: Store, partId: string) => Result<PartOutcome>): Result<PartOpResult> =>
    withStore((store) => {
      const partId = unwrap(
        store.read((r) => {
          const s = sceneOf(r, projectId, key, deps.now());
          return s.ok ? ok(s.value.part.id) : s;
        }),
      );
      if (!partId.ok) return partId;
      const u = run(store, partId.value);
      if (!u.ok) return u;
      kick(store, projectId);
      const view = read(store, projectId, key);
      if (!view.ok) return view;
      return ok(u.value.kind === "conflict" ? { kind: "conflict", current: view.value } : { kind: "applied", view: view.value });
    });

  return {
    loadPart: ({ projectId, key }) => withStore((store) => read(store, projectId, key)),
    opPart: ({ projectId, key, baseRev, op }, who) => {
      const w = write(projectId, key, baseRev, op, (_t, s) => opPlan(s, op, actorOfWho(who)));
      if (!w.ok) return w;
      return ok(w.value.outcome.kind === "conflict" ? { kind: "conflict", current: w.value.view } : { kind: "applied", view: w.value.view });
    },
    undoPart: ({ projectId, key, baseRev }, who) => back(projectId, key, (store, partId) => undoPart(store, { projectId, partId, baseRev, by: actorOfWho(who) })),
    diffPart: ({ projectId, key, n, against }) => withStore((store) => unwrap(store.read((r) => diffIn(r, projectId, key, deps.now(), n, against)))),
    revertPart: ({ projectId, key, baseRev, n }, who) => back(projectId, key, (store, partId) => revertPart(store, { projectId, partId, baseRev, n, by: actorOfWho(who) })),
    restorePart: ({ projectId, key, baseRev, n, groups }, who) => back(projectId, key, (store) => unwrap(store.tx((t) => restoreIn(t, projectId, key, deps.now(), { baseRev, n, groups, by: actorOfWho(who) })))),
    actReceipt: ({ projectId, key, act, target }) => receiptFor(deps, projectId, key, act, target),
    act: async ({ projectId, key, act, token, target }, who) => {
      const store = deps.store();
      if (!store.ok) return store;
      const launched = launchAct(deps, store.value, projectId, key, act, token, actorOfWho(who), target);
      if (!launched.ok) return launched;
      if (launched.value.kind === "stale") return ok(launched.value);
      const { jobId, kind_: kind } = launched.value;
      // The job is the act (decision 3): driven here so a studio with no worker running still
      // lands it, and fenced by the lane slot so a worker that claims it first wins and this drive
      // reads `busy`. The confirm answers when the job ends or the wait runs out, whichever is
      // first; a longer act shows in the view's `running` and lands where the editor reads it.
      const bound = boundOf(kind);
      if (!bound.ok) return bound;
      const drive = driveStep(bound.value.factory, store.value, jobId, { hooks: { onSettled: async () => kick(store.value, projectId) } }).then(
        (r) => {
          if (!r.ok) console.error(`[part-act] ${jobId}: ${r.error.message}`);
        },
        (e: unknown) => console.error(`[part-act] ${jobId}: ${errorMessage(e)}`),
      );
      await Promise.race([drive, new Promise((res) => setTimeout(res, deps.actWaitMs ?? ACT_WAIT_MS).unref())]);
      const view = read(store.value, projectId, key);
      return view.ok ? ok({ kind: "launched", jobId, view: view.value }) : view;
    },
  };
}

/**
 * The confirm half of an act, in ONE transaction: the receipt is recomputed from what this
 * transaction reads, a stale token answers the fresh receipt and writes nothing, and only then is
 * the act's job enqueued (L37 `enqueueActIn`: the same act on the same unit while its job is live
 * is that job - a double click is one purchase). The job runs under the part kind's producer on
 * the chosen option's lane, DRY but for the voice act, which the receipt arms live (modeOf above).
 */
function launchAct(deps: RealDeps, store: Store, projectId: string, key: string, act: PartActKind, token: string, actor: Actor, target?: string): Result<{ kind: "stale"; fresh: PartReceipt } | { kind: "go"; jobId: string; kind_: EditorKind }> {
  const now = deps.now();
  const scene = unwrap(store.read((r) => sceneOf(r, projectId, key, now)));
  if (!scene.ok) return scene;
  const kind = scene.value.kind;
  const bound = boundOf(kind);
  if (!bound.ok) return bound;
  const needs = moduleNeeds(scene.value, act, target);
  if (!needs.ok) return needs;
  const ref = { projectId, partId: scene.value.part.id, act, ...(target === undefined ? {} : { target }) };
  const l = launchPartAct(store, ref, bound.value.units, { mode: modeOf(kind, act), now, token, actor });
  if (!l.ok) return l;
  return l.value.kind === "stale" ? ok({ kind: "stale", fresh: partReceiptOf(l.value.fresh, act) }) : ok({ kind: "go", jobId: l.value.jobId, kind_: kind });
}

/** A later kind's own refusal (the view's `needs`: "write words needs a track"), the one the fixture
 *  side's receipt gives. The producer's units price the purchase; they do not know what the editor
 *  still lacks, so both halves ask the module first. */
function moduleNeeds(scene: Scene, act: PartActKind, target?: string): Result<number> {
  return isLaterKind(scene.kind) ? later(scene.kind).units(scene.ctx, act, target) : ok(0);
}

/** The lib receipt in the editor contract's words (its act is this editor's own). */
function partReceiptOf(r: StepReceipt, act: PartActKind): PartReceipt {
  const { target: _target, ...subject } = r.subject;
  return { ...r, subject: { ...subject, act } };
}

/**
 * An act's receipt. A kind with a bound producer (L37) is priced from THAT producer's units - the
 * same function its job's plan step books - placed among the live queue (lib/producers
 * `partActReceipt`). A kind whose producer is not bound yet is refused here as its confirm refuses
 * it: the editor side's static receipt was a price for a purchase the confirm could never launch.
 * Every receipt reads `dry` but the voice act's, which reads `live` where this process may spend
 * (./actMode.ts): its confirm is the arm (decision 4: a confirm of a live receipt).
 */
function receiptFor(deps: RealDeps, projectId: string, key: string, act: PartActKind, target?: string): Result<PartReceipt> {
  const k = deps.store();
  if (!k.ok) return k;
  const now = deps.now();
  const scene = unwrap(k.value.read((r) => sceneOf(r, projectId, key, now)));
  if (!scene.ok) return scene;
  const bound = boundOf(scene.value.kind);
  if (!bound.ok) return bound;
  const needs = moduleNeeds(scene.value, act, target);
  if (!needs.ok) return needs;
  const r = partActReceipt(k.value, { projectId, partId: scene.value.part.id, act, ...(target === undefined ? {} : { target }) }, bound.value.units, { mode: modeOf(scene.value.kind, act), now });
  return r.ok ? ok(partReceiptOf(r.value, act)) : r;
}

export const realPart: ServerPart = makeRealPart({
  store: () => {
    const k = kernel();
    return k.ok ? ok(k.value.store) : k;
  },
  now: () => Date.now(),
  gates: LIVE_GATES,
});
