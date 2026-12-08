// THE CHOKEPOINT — every image call in the app enters here.
//
// Callers ask for a CAPABILITY. That is the whole design: the dev/prod vendor
// split is one table in this file, and changing it is a one-line edit rather
// than a search across surfaces.
//
// A caller may also STEER (`prefer` / `avoid`, see orderFor) — but a steer
// moves within the table, it does not replace it. No caller anywhere names a
// vendor and gets it: it names one it would rather have, or one it must not
// have, and the plan still decides.
//
// The fallback chain is not defensive padding. Google's image models refuse
// recognisable public figures outright, and the fix that works in practice is
// a cross-vendor re-route, not a retry — so `reroutable` errors walk to the
// next CONFIGURED provider, and everything else throws immediately.
//
// THE INVARIANT THIS FILE KEEPS: **no elimination is silent.** A candidate can
// drop out of the chain four ways — it lacks the capability, it cannot honour a
// field of THIS request, it has no key, or it failed when called — and every
// one of them lands in `trail`, which reaches the caller three ways: as the
// error thrown at the end, as `provenance.reroutedFrom` when a later vendor
// served, and as one line on the server log either way. The chain may bill a
// fallback when the preferred vendor has no key; what it may never do is leave
// anyone unable to find out that it did.

import { ImagingError, noAlternative, noKey, presumedBilled, unexpectedFailure, unsupported } from "./errors";
import { withAnswerLedger, type AnswerLedger } from "./http";
import {
  estimatePendingUsd,
  reachByCapability,
  release,
  reserve,
  settle,
  type Hold,
} from "./budget";
import { estimateRef, priceRef } from "./pricing";
import { KEY_VAR, currentEnv, isConfigured, type ImagingEnv } from "./env";
import { logCall } from "./log";
import { agyProvider } from "./providers/agy";
import { leonardoStudioProvider } from "./providers/leonardoStudio";
import { leonardoFlareProvider } from "./providers/leonardoFlare";
import { codexProvider } from "./providers/codex";
import { googleProvider } from "./providers/google";
import { leonardoProvider } from "./providers/leonardo";
import { ollamaProvider } from "./providers/ollama";
import { qwenProvider } from "./providers/qwen";
import type {
  Capability,
  GenerateRequest,
  GeneratedImages,
  ImagingProvider,
  Provenance,
  ProviderId,
  ProviderSteer,
  RecognizeRequest,
  Recognition,
  RerouteStep,
  EditRequest,
} from "./types";

/**
 * Vendor preference per capability, most-preferred first.
 *
 * dev  — the operator's agy CLI first where it is present, then Google for
 *        pixels (measured, see below) with Leonardo behind it as the re-route
 *        target; the local eye (Ollama) first for recognition, Google behind it.
 * prod — Google throughout: one vendor, one style-lock mechanism, and the
 *        reference-image window the production style block is tuned against.
 *
 * The trailing entries are re-route targets, reached only when the preferred
 * vendor refuses or is rate-limited AND the fallback actually has a key.
 */
const PLAN: Record<ImagingEnv, Record<Capability, ProviderId[]>> = {
  dev: {
    // MEASURED, not assumed. Leonardo was the dev generator on the premise
    // that Lucid Origin had the better quality-per-credit. The 6-style × 5-beat
    // grid (pipeline/build-style-trials.mts, both providers, 60 graded cells)
    // says the opposite once "quality" means USABLE — on-brief AND free of
    // text, which is the bar a plate has to clear to be worth anything:
    //
    //   leonardo   7/30 usable (23%)   $0.0257/render →  $0.110 per usable
    //   google    26/30 usable (87%)   $0.0450/render →  $0.052 per usable
    //
    // 14 cells flipped between the two and every one flipped the same way.
    // Leonardo drew the countable mechanism 0 times out of 6; Nano Banana drew
    // it 4. So the cheaper render was the more expensive plate, and Leonardo
    // stays in the chain as a fallback rather than as the default.
    // "agy" leads: the operator's own CLI, verified live this spark (see
    // providers/agy.ts header). It never costs a slot when unavailable — the
    // SAME no-key skip that already governs leonardo/google here handles it,
    // via `isConfigured("agy")`'s presence probe (env.ts) — so a clone of this
    // repo without `agy` installed falls straight through to google/leonardo,
    // the chain that already existed, with nothing new to fail.
    generate: ["agy", "google", "leonardo"],
    // Leonardo is absent on purpose: its only adjustment surface is background
    // removal, not instruction-driven editing, so even in dev an edit is a
    // Nano Banana call.
    edit: ["google"],
    // Local first: the resident eye (qwen3.8:27b on this machine's own GPU,
    // $0, nothing leaves the box) leads wherever OLLAMA_HOST is set; the
    // cloud eyes stay as re-route targets, so a box without a daemon keeps
    // working and the elimination lands in `trail` like every other skip.
    // Qwen CLOUD removed from the plan entirely (operator, 2026-09-01): the
    // local eye covers the capability at $0, and a cloud rung nobody wants
    // billed is not a fallback, it is a surprise. The adapter stays for the
    // day a steer or another deployment genuinely needs it.
    recognize: ["ollama", "google"],
  },
  prod: {
    generate: ["google"],
    edit: ["google"],
    recognize: ["google"],
  },
};

const PROVIDERS: Record<ProviderId, () => ImagingProvider> = {
  leonardo: leonardoProvider,
  google: googleProvider,
  qwen: qwenProvider,
  ollama: ollamaProvider,
  agy: agyProvider,
  "leonardo-studio": leonardoStudioProvider,
  "leonardo-flare": () => leonardoFlareProvider(),
  codex: () => codexProvider(),
};

/**
 * Providers reached ONLY by name: never planned, never a fallback.
 *
 * The Leonardo studio spends the operator's prepaid studio credits through
 * their own signed-in browser. That is a choice somebody makes on purpose for
 * one piece of work (the music-video still), not a vendor any Frames, poster
 * or playground call should land on because the providers ahead of it had no
 * key. So it is absent from PLAN in both environments, and `orderFor` puts it
 * in a chain only when the request's `prefer` names it — and then ALONE: a
 * request that chose whose credits to spend is not quietly moved onto a
 * vendor billed in dollars because the studio's browser was closed. It fails
 * with the studio's own sentence instead.
 *
 * Leonardo Flare (GPT Image 2.5 over the API key) is prefer-only for the same
 * reason in a different currency: it is the operator's ruling for /scout's
 * stills (2026-10-22), and no plan row was asked to change for it.
 */
const PREFER_ONLY: ReadonlySet<ProviderId> = new Set<ProviderId>(["leonardo-studio", "leonardo-flare", "codex"]);

/** Is this provider reachable only by a request that names it? */
export const isPreferOnly = (id: ProviderId): boolean => PREFER_ONLY.has(id);

/** Who would answer this capability right now, in order. Exported so the
 *  integration probe and any diagnostics surface report the same truth the
 *  router acts on rather than restating it. */
export function planFor(cap: Capability, env: ImagingEnv = currentEnv()): ProviderId[] {
  return PLAN[env][cap];
}

/** One capability whose preferred provider never served, though the capability
 *  ran. `servedBy` is who answered instead. */
export interface UnreachedTop {
  cap: Capability;
  top: ProviderId;
  servedBy: ProviderId[];
}

/**
 * Capabilities that saw traffic and NEVER reached the top of their plan.
 *
 * The plan's first entry holds its position because it won a measured
 * cost-per-usable grid (see PLAN above). Nothing until now checked whether that
 * winner is ever actually CALLED — and it can go uncalled for two opposite
 * reasons, which is exactly why the fact is worth recording at the time:
 *
 *   · the grid is stale and the entry no longer deserves the position; or
 *   · the work never reached it — a steer, a missing key, or a run that stopped
 *     at the cheapest provider that could serve.
 *
 * A capability with no traffic is NOT reported: never asking for something is
 * not the same as asking and not reaching. And an elimination is not silent
 * here either — the router already trails per-call re-routes; this is the
 * window-level view the trail cannot give, because no single call departed
 * from the plan.
 */
export async function unreachedPlanTops(
  now: number = Date.now(),
  env: ImagingEnv = currentEnv(),
): Promise<UnreachedTop[]> {
  const reach = await reachByCapability(now);
  const out: UnreachedTop[] = [];
  for (const [cap, servedBy] of Object.entries(reach)) {
    const plan = PLAN[env][cap as Capability];
    const top = plan?.[0];
    if (!top || servedBy.includes(top)) continue;
    out.push({ cap: cap as Capability, top, servedBy });
  }
  return out;
}

/**
 * The chain this request will actually walk: the plan, steered.
 *
 * `avoid` REMOVES. It is the half that VISUAL-STYLE.md §7 needs — the move
 * after a safety refusal is another vendor, and a re-route that could quietly
 * land back on the refusing vendor is not a re-route. So when avoidance empties
 * the chain this throws `no-alternative` rather than serving the avoided
 * vendor: in production it ALWAYS empties the chain, because every prod
 * capability is single-entry by design.
 *
 * `prefer` only REORDERS, and only when it can be honoured — the named vendor
 * has to be planned for this capability and have a key. A preference that
 * cannot be honoured is dropped, not raised: the caller asked for a better
 * first try, not for a failure. Which vendor actually served is in
 * `provenance.provider`, so a dropped preference is visible after the fact.
 * The one exception is a PREFER_ONLY provider, which no plan holds: naming it
 * replaces the chain rather than reordering it (see PREFER_ONLY).
 *
 * Exported so a diagnostics surface can show the real order without restating
 * the rules — the same reason planFor is exported.
 */
export function orderFor(
  cap: Capability,
  steer: ProviderSteer = {},
  env: ImagingEnv = currentEnv(),
): ProviderId[] {
  // A pin is a chain of one whatever the plan holds: the caller quoted this vendor's price.
  // `avoid` naming the same vendor cancels it, as it does a preference.
  if (steer.pin && steer.pin !== steer.avoid) return [steer.pin];

  // A prefer-only provider is its own one-entry chain, configured or not: an
  // unconfigured one must still land in `trail` as `no-key` (its sentence names
  // the variable to set) rather than drop the preference and bill the plan.
  // `avoid` naming the same provider cancels it, as it would any preference.
  if (steer.prefer && PREFER_ONLY.has(steer.prefer) && steer.prefer !== steer.avoid) return [steer.prefer];

  // A prefer-only provider must never sit in a plan row; one that did would be
  // reachable as a fallback, which is the whole thing PREFER_ONLY forbids.
  const chain = planFor(cap, env).filter((id) => !PREFER_ONLY.has(id));
  const kept = steer.avoid ? chain.filter((id) => id !== steer.avoid) : chain;
  if (!kept.length) throw noAlternative(steer.avoid as ProviderId, cap);

  const p = steer.prefer;
  if (p && p !== steer.avoid && kept.includes(p) && isConfigured(p))
    return [p, ...kept.filter((id) => id !== p)];
  return kept;
}

/**
 * A per-request narrowing of the chain: what this request needs, and the test
 * that decides who has it.
 *
 * `needs` is a plain-language noun phrase and it is not decoration — when the
 * constraint empties the chain it is the only thing that explains WHY a vendor
 * that is configured and capable still did not get the call.
 */
interface Constraint {
  readonly needs: string;
  readonly test: (p: ImagingProvider) => boolean;
}

/**
 * Did this failure cost money? The rule and its enumerated table live in
 * errors.ts (`presumedBilled`), because http.ts reads the same rule to decide
 * whether a vendor work request may be re-sent: the meter and the transport
 * must not disagree about which attempts were billed.
 *
 * Re-exported under this name so the probe suite asserts THIS predicate rather
 * than restating the table, which is the same reason planFor and orderFor are
 * exported: a second copy of a decision is a second authority for it.
 */
export const billedOnFailure: (err: ImagingError) => boolean = presumedBilled;

async function run<T extends { provenance: Provenance }>(
  cap: Capability,
  call: (p: ImagingProvider) => Promise<T> | undefined,
  steer: ProviderSteer,
  constraint?: Constraint,
  pendingImages: number = 1,
): Promise<T> {
  const started = Date.now();
  /** Every vendor that dropped out, and why. This is the same record twice
   *  over: it settles into `provenance.reroutedFrom` when a later vendor
   *  served, and into the settle log either way. */
  const trail: RerouteStep[] = [];

  /**
   * The figure to book when the call itself reported none.
   *
   * `estimatePendingUsd` is the dearest declared PER-IMAGE rate — `pricing.ts`'s
   * `estimatePerImage` builds it by filtering to `bills: "per-image"` rows. It
   * can therefore only stand in for a capability the vendor bills per image.
   *
   * `recognize` is billed per TOKEN by both vendors that serve it, and all four
   * recognize rows in pricing.ts are deliberately unpriced for exactly that
   * reason. Substituting the image rate there is not a conservative guess, it is
   * a category error with a price tag: at $0.045 a call, 111 recognitions
   * exhaust the default $5 window and every generation after them is refused for
   * money that was never spent. The /library proof sheet recognises every plate
   * it shows, so that is an afternoon's work, not a pathological loop.
   *
   * `undefined` is the honest answer and budget.ts already knows what to do with
   * it: book nothing, and count it in `counters.unpriced` so the window total
   * reads as the lower bound it is. The pre-call GATE is deliberately left
   * erring high (see assertWithinBudget below) — a guard may guess, a ledger
   * may not.
   */
  const standInUsd = (): number | undefined =>
    cap === "recognize" ? undefined : estimatePendingUsd(pendingImages);
  const standInRef = (): string | undefined => (cap === "recognize" ? undefined : estimateRef());
  /** The request's CURRENT hold, or undefined once a billed failure has spent it
   *  and no later vendor has been called yet. `finally` releases whichever one
   *  this is when the request ends. */
  let hold: Hold | undefined;
  try {
    // SPEND CEILING (lib/imaging/budget.ts). Reserve a budget hold with the pre-call estimate
    // BEFORE any vendor is touched — once per request, not per candidate in the chain.
    // An `over-budget` throw here lands in the same catch/log path as any other failure
    // and never reroutes. A billed failure spends this hold; `walk` then takes the
    // next one just before it calls another vendor (see "a billed failure spent the hold").
    hold = await reserve(estimatePendingUsd(pendingImages));
    return await walk();
  } catch (e) {
    const err = e instanceof ImagingError ? e : null;
    logCall({
      cap,
      env: currentEnv(),
      ms: Date.now() - started,
      steer,
      tried: trail,
      kind: err?.kind ?? "failed",
      provider: err?.provider,
      message: err?.message ?? String(e),
    });
    throw e;
  } finally {
    if (hold) await release(hold);
  }

  async function walk(): Promise<T> {
    const chain = orderFor(cap, steer);
    /** The first thing that went wrong. It describes the vendor we MEANT to
     *  use, which is the honest headline when the whole chain comes up empty. */
    let first: ImagingError | null = null;
    /** How many candidates the request-level constraint eliminated. */
    let rejected = 0;

    for (let i = 0; i < chain.length; i++) {
      const id = chain[i];
      const provider = PROVIDERS[id]();

      // A plan entry that cannot do the job is a bug in the table above, not a
      // runtime condition. As the FIRST choice it throws — nothing else was
      // asked for, so there is no result to hide it behind.
      if (!provider.capabilities.includes(cap)) {
        if (i === 0) throw unsupported(id, cap);
        first ??= unsupported(id, cap);
        trail.push({ provider: id, why: "unsupported" });
        continue;
      }

      // A provider that cannot honour this request is passed over even when it
      // is the preferred one — silently dropping the field would be worse.
      if (constraint && !constraint.test(provider)) {
        rejected++;
        trail.push({ provider: id, why: "constraint" });
        continue;
      }

      // No key: step over it, at ANY position, but record it. Calling it
      // instead would reach the same place by a longer road — the adapter's own
      // keyFor() throws `no-key`, which is reroutable — while spending a
      // provider construction to get there. Recording is what makes the skip
      // non-silent: an unconfigured primary is why the caller ends up on a
      // fallback, and it is the message they get if the fallback has no key
      // either.
      if (!isConfigured(id)) {
        first ??= noKey(id, KEY_VAR[id]);
        trail.push({ provider: id, why: "no-key" });
        continue;
      }

      // A BILLED FAILURE SPENT THE HOLD (card IMG-A stage 2, 2026-10-07).
      //
      // The catch below settles a billed failure into a failed row, and settling
      // removes the hold. The request used to walk on to the next vendor holding
      // the dead id: that vendor was called with no ceiling check, and while it
      // ran `held` did not include it. Only `refused` is both billed and
      // reroutable, so this reached the dev chains, the ones with a second entry.
      //
      // So the next vendor reserves its own estimate, and it does so HERE, after
      // every skip above, not when the previous vendor failed. A chain whose
      // remaining entries are all `no-key` or constraint drop-outs calls nobody,
      // and it must end on that honest error rather than an `over-budget` for a
      // call it was never going to make. A refusal ends the request: over-budget
      // is not reroutable, and a ceiling with no room beats rerouting. The vendor
      // it kept from being called goes in `trail` like every other elimination.
      if (!hold) {
        try {
          hold = await reserve(estimatePendingUsd(pendingImages));
        } catch (e) {
          trail.push({ provider: id, why: e instanceof ImagingError ? e.kind : "failed" });
          throw e;
        }
      }
      const current = hold;
      const answers: AnswerLedger = { answered: false };

      try {
        const out = withAnswerLedger(answers, () => call(provider));
        if (out === undefined) throw unsupported(id, cap);
        const served = await out;
        // The re-route is kept WITH the result, not only in the log: an asset
        // outlives the process that made it.
        if (trail.length) served.provenance = { ...served.provenance, reroutedFrom: [...trail] };
        // Settle the budget hold against the window. Prefer the figure the call actually
        // carried (vendor-reported or estimated); fall back to the pre-call
        // estimate so an unreported cost still counts toward the next ceiling.
        await settle(current, {
          usd: served.provenance.costUsd ?? standInUsd(),
          cap,
          provider: served.provenance.provider,
          model: served.provenance.model,
          outcome: "served",
          // The call's OWN basis, not a re-derivation from "did a number
          // arrive". Every Google generate arrives carrying a figure that
          // pricing.ts labelled `estimated` — our arithmetic over a declared
          // rate, not a receipt — and booking it as "vendor" made a window
          // built entirely of estimates read as an invoice. Telling those two
          // apart is the whole reason SpendBasis exists.
          basis: served.provenance.costBasis === "vendor-reported" ? "vendor" : "estimate",
          // Which table row the estimate stands on: the served model's own row
          // when the call carried a figure, else the stand-in's dearest row.
          price:
            served.provenance.costBasis === "vendor-reported"
              ? undefined
              : served.provenance.costUsd !== undefined
                ? priceRef(served.provenance.provider, served.provenance.model)
                : standInRef(),
        });
        // Settled, so the hold is gone: `finally` has nothing left to release,
        // and asking it to would cost one more ledger transaction per call.
        hold = undefined;
        logCall({
          cap,
          env: currentEnv(),
          ms: Date.now() - started,
          steer,
          tried: trail,
          provider: served.provenance.provider,
          model: served.provenance.model,
          costUsd: served.provenance.costUsd,
        });
        return served;
      } catch (e) {
        const err = e instanceof ImagingError ? e : unexpectedFailure(id, e, answers.answered);
        // BOOK THE FAILURE IF THE VENDOR RAN IT (added 2026-08-24).
        //
        // Spend used to be booked only on the branch above, so a call that
        // reached the vendor, was executed, and then timed out or came back
        // unusable consumed units the vendor WILL bill and booked nothing. The
        // meter therefore under-read most during an incident, which is the worst
        // shape an under-count can have.
        //
        // The judgement is per candidate, not per request, and it is made here
        // rather than in budget.ts because this is the only place that knows
        // whether the vendor was actually asked. See `billedOnFailure` for which
        // kinds count and — more importantly — which do not: `no-key`,
        // `unsupported` and the request-constraint drop-out never leave this
        // process, and every one of the three is handled by a `continue` above
        // that does not reach this catch at all.
        if (billedOnFailure(err)) {
          await settle(current, {
            usd: standInUsd(),
            cap,
            provider: id,
            outcome: "failed",
            // Always an estimate: a call that failed reported no figure of its
            // own, so this is our dearest declared rate standing in for one —
            // and `undefined` where that rate is the wrong UNIT, which books
            // nothing rather than inventing a number (see standInUsd).
            basis: "estimate",
            price: standInRef(),
          });
          // Spent. A later vendor in this request reserves its own (above).
          hold = undefined;
        }
        first ??= err;
        const step: RerouteStep & { origin?: "adapter" } = {
          provider: id,
          why: err.kind,
          ...(err.stage ? { stage: err.stage } : {}),
          ...(err.origin === "adapter" ? { origin: "adapter" as const } : {}),
        };
        trail.push(step);
        if (!err.reroutable) throw err;
        // else: try the next configured vendor
      }
    }

    // Nothing served the request. Report the most specific cause we hold, and
    // the request-level constraint outranks the vendor error: "no API key for
    // google" on its own does not explain why google was the only candidate for
    // a request that carries references, and the reader is left to guess at the
    // narrowing.
    if (constraint && rejected) {
      const eligible = chain.filter((id) => constraint.test(PROVIDERS[id]()));
      const why = first ? ` ${first.message}` : "";
      throw new ImagingError(
        eligible.length
          ? `This request needs a provider that supports ${constraint.needs}; for ${cap} that is ` +
            `${eligible.join(" or ")}, which could not serve it.${why}`
          : `This request needs a provider that supports ${constraint.needs}, and none of the ` +
            `${cap} chain (${chain.join(", ")}) does.${why}`,
        first?.kind ?? (eligible.length ? "no-key" : "unsupported"),
        first?.provider,
        first?.detail,
      );
    }
    // The floor only fires if a PLAN row above were emptied — every other way
    // out of the loop records `first`.
    throw first ?? new ImagingError(`No provider is configured for ${cap}.`, "no-key");
  }
}

export const generate = async (req: GenerateRequest): Promise<GeneratedImages> => {
  const served = await run(
    "generate",
    (p) => p.generate?.(req),
    req,
    // Style-locked generation must go to a provider that actually reads the
    // references. In dev that means the request never falls back to Leonardo —
    // deliberately: an unconditioned image in the wrong style is not a cheaper
    // success, it is a failure that looks like one.
    req.references?.length
      ? { needs: "reference images", test: (p) => Boolean(p.supportsReferences) }
      : undefined,
    // A batch of N images is priced (and gated) as N, not 1.
    req.count ?? 1,
  );
  // Stamped here rather than in each adapter, for the reason the reference
  // constraint above is also decided here: an adapter that forgets is exactly
  // the silent case the declaration exists to prevent.
  if (req.negativePrompt?.trim())
    served.provenance.negativePromptChannel =
      PROVIDERS[served.provenance.provider]().negativePromptChannel;
  return served;
};

export const edit = (req: EditRequest): Promise<GeneratedImages> =>
  run("edit", (p) => p.edit?.(req), req);

export const recognize = (req: RecognizeRequest): Promise<Recognition> =>
  run("recognize", (p) => p.recognize?.(req), req);
