// THE CHOKEPOINT — every reasoning call in the app enters here.
//
// lib/imaging/router.ts's sibling, and it keeps that file's invariant word for
// word: **no elimination is silent.** A candidate can drop out of the chain five
// ways — it lacks the capability, this deployment forbids its transport, its
// binary is absent, it has no key, or it failed when called — and every one of
// them lands in `trail`, which reaches the caller three ways: as the error
// thrown at the end, as `provenance.reroutedFrom` when a later engine served,
// and as one line on the server log either way.
//
// ── WHAT THIS FILE IS FOR, WHICH IS NOT WHAT IMAGING'S IS FOR ───────────────
//
// The image router exists to cross a POLICY edge: Google refuses recognisable
// public figures, and only another vendor's policy can clear that. Quality and
// cost decide the order.
//
// This one exists to cross a PLATFORM edge. The local `claude` engine cannot
// exist on Cloud Run — no binary, no interactive login, and no configuration
// that changes either — so the same product needs a different engine depending
// on where it is running, with the same callers, the same prompts and the same
// validated output. That is the registry's fallback-ladder technique
// (agent-cli-transport), and this file is its implementation:
//
//   rung 1  preferred   the local CLI on the operator's seat
//   rung 2  alternate   a metered cloud API behind the same contract
//   rung 3  floor       — DELIBERATELY ABSENT. See NO FLOOR below.
//   rung 4  refusal     an error naming every candidate and why each dropped out
//
// TWO PROPERTIES MAKE IT A LADDER RATHER THAN A PILE, and both are enforced
// here rather than left to callers:
//   · SELECTION IS INSPECTABLE. `provenance.rung` and `provenance.transport`
//     travel with every answer to every surface that shows it. A cloud answer
//     that rendered indistinguishably from a local one would be the ladder's
//     cardinal sin — "the model was unavailable, here is the other engine" and
//     "the engine you configured answered" are different findings.
//   · DESCENT HAS A REASON. Every step down records WHY, in the trail's own
//     vocabulary, so a fleet quietly living on rung 2 is diagnosable from its
//     descent reasons rather than from a hunch.
//
// ── NO FLOOR, AND WHY THAT IS THE HONEST ANSWER ─────────────────────────────
//
// The technique's rung 3 is a deterministic stand-in that keeps a product
// demonstrable with no model at all. Neither of this app's turns has one. There
// is no heuristic that writes an edit plan over a creator's notebook, and there
// is no rule-based art direction — the /api/frames header records that the FIRST
// version of that step was exactly such a table ("nine roles, nine canned
// compositions") and that it produced "a narrated slide deck", which is the
// defect the model was brought in to fix. Shipping that table back as a silent
// floor would reintroduce the original failure with a fresh coat of paint.
//
// So this engine takes the technique's rung 4 instead: honest refusal, with the
// whole descent record in the message. That is a deliberate choice against a
// floor, not an omission of one, and `LadderRung` has no `floor` member so that
// nothing can quietly claim otherwise.

import { canSpawnLocalBinaries, describePosture, localPosture } from "../deployment";
import { currentTextEnv, isConfigured, KEY_VAR, RETRIEVE_FLAG, retrievalEnabled, type TextEnv } from "./env";
import { noAlternative, noEngine, TextError, unsupported } from "./errors";
import { parseAgainstSchema, schemaInstruction } from "./json";
import { logTurn, promptDigest, type TurnLog } from "./log";
import { bookFailedTurn, bookServedTurn } from "./spend";
import { emitLightTrack } from "./lighttrack";
import { claudeCliProvider } from "./providers/claudeCli";
import { claudeCliRetrieveProvider } from "./providers/claudeCliRetrieve";
import { googleProvider } from "./providers/google";
import { ollamaProvider } from "./providers/ollama";
import type {
  LadderRung,
  ProbeResult,
  RerouteStep,
  TextProvider,
  TextProviderId,
  TextRequest,
  TextResult,
  TurnClass,
} from "./types";

/**
 * WHO ANSWERS WHICH TURN, IN WHICH POSTURE. The whole local/cloud split is this
 * one table, and changing it is a one-line edit rather than a search across
 * surfaces.
 *
 * `local` — the CLI first, the cloud behind it. The second entry is not
 *   decoration: an operator who has set GOOGLE_AI_API_KEY gets a working studio
 *   on the day their `claude` login expires, with the receipt saying so.
 * `cloud` — Google alone. The CLI is not listed because on a managed platform it
 *   cannot exist, and listing a candidate that is structurally impossible would
 *   put a guaranteed elimination in every trail — noise that teaches a reader to
 *   stop reading trails.
 *
 * `probe` is single-entry in both postures on purpose: a health check that walks
 * a chain reports the chain's health, not the engine's, and is therefore useless
 * for deciding whether the engine is up.
 */
const PLAN: Record<TextEnv, Record<TurnClass, TextProviderId[]>> = {
  local: {
    "edit-plan": ["claude-cli", "google"],
    compose: ["claude-cli", "google"],
    "scene-direction": ["claude-cli", "google"],
    "style-synthesis": ["claude-cli", "google"],
    research: ["claude-cli", "google"],
    "sound-hunt": ["claude-cli", "google"],
    "sound-lesson": ["claude-cli", "google"],
    "suno-propose": ["claude-cli", "google"],
    "suno-riff": ["claude-cli", "google"],
    "mv-treatment": ["claude-cli", "google"],
    "mv-metadata": ["claude-cli", "google"],
    "ad-ideas": ["claude-cli", "google"],
    "ad-scenarios": ["claude-cli", "google"],
    repair: ["claude-cli", "google"],
    "voice-fx": ["claude-cli", "google"],
    // The one turn the local daemon leads (spark scout-vision S6): free, so worth
    // writing at all; the seat behind it, never the metered key.
    draft: ["ollama", "claude-cli"],
    // The one turn that carries audio (TextRequest.audio): only google can hear
    // it, so it is google alone in both postures. Listing the CLI would put a
    // guaranteed `invalid-request` at the head of every trail.
    "suno-listen": ["google"],
    "lyric-times": ["google"],
    "track-listen": ["google"],
    // A live screen's answer (lib/games/live.ts): the seat ALONE. No paid
    // fallback by the owner's rule (spark game-mechanics): a signed-out or
    // absent seat means the screen's choices simply appear.
    "game-live": ["claude-cli"],
    // The live world's writer and the picture bank's judge (spark dating-sim): the seat alone, as game-live.
    "game-world": ["claude-cli"],
    "game-bank-match": ["claude-cli"],
    "game-trial": ["claude-cli"],
    probe: ["claude-cli"],
  },
  cloud: {
    "edit-plan": ["google"],
    compose: ["google"],
    "scene-direction": ["google"],
    "style-synthesis": ["google"],
    research: ["google"],
    "sound-hunt": ["google"],
    "sound-lesson": ["google"],
    "suno-propose": ["google"],
    "suno-riff": ["google"],
    "mv-treatment": ["google"],
    "mv-metadata": ["google"],
    "ad-ideas": ["google"],
    "ad-scenarios": ["google"],
    repair: ["google"],
    "voice-fx": ["google"],
    // A hosted box has no seat, and a draft is not worth a metered call: the
    // daemon where OLLAMA_HOST names one, an honest no-key refusal where not.
    draft: ["ollama"],
    "suno-listen": ["google"],
    "lyric-times": ["google"],
    "track-listen": ["google"],
    // No seat on a hosted box and no metered call for play: nobody. The walk
    // refuses with "no candidates were planned" and the choices appear.
    "game-live": [],
    "game-world": [],
    "game-bank-match": [],
    "game-trial": [],
    probe: ["google"],
  },
};

const PROVIDERS: Record<TextProviderId, () => TextProvider> = {
  "claude-cli": claudeCliProvider,
  google: googleProvider,
  "claude-cli-retrieve": claudeCliRetrieveProvider,
  ollama: ollamaProvider,
};

/** The night-fill's draft turn (lib/foundry/scout/plan.ts `draft` items): a
 *  prompt in, markdown out, never a candidate. Named here so a caller spells it
 *  once. */
export const DRAFT_TURN = "draft" satisfies TurnClass;

/**
 * WHO MAY SEARCH AND FETCH FOR WHICH TURN — the `retrieve` capability's plan,
 * kept apart from PLAN above on purpose (research-run-engine-B).
 *
 * A separate table because it is a separate seam (types.ts::TextCapability): a
 * retrieval candidate in PLAN would be walked by `reason()`, which would either
 * refuse it as `unsupported` or — worse — serve a reasoning turn through a
 * tool-carrying argv. Nothing in PLAN changes, so with TEXT_RETRIEVE off every
 * reasoning turn walks exactly the chain it walked before this table existed.
 *
 * `cloud` is empty for now: the Google rung's grounding (its grounding metadata
 * mapped onto the same SourceReceipt) is the card's later work, and an empty row
 * is an honest "no retrieval engine here", which the caller answers by falling
 * back to `reason`. ROLLBACK is deleting the `research` row: every run is
 * `reason` again, byte for byte.
 */
const RETRIEVE_PLAN: Record<TextEnv, Partial<Record<TurnClass, TextProviderId[]>>> = {
  local: { research: ["claude-cli-retrieve"] },
  cloud: {},
};

/** The retrieval chain for this turn — empty where nothing may retrieve. */
export function retrievePlanFor(turn: TurnClass, env: TextEnv = currentTextEnv()): TextProviderId[] {
  return RETRIEVE_PLAN[env][turn] ?? [];
}

/** The operator's gate on a retrieval candidate, or `null` when it is open.
 *  `policy-forbidden` in the taxonomy's own word, with ITS remedy — the flag —
 *  rather than blockError's, which names LOCAL_BINARIES: two policies, two
 *  remedies, and errors.ts's header is explicit that conflating remedies is how
 *  the wrong flag gets deleted. */
function retrievalBlock(id: TextProviderId): TextError | null {
  if (retrievalEnabled() || !PROVIDERS[id]().capabilities.includes("retrieve")) return null;
  return new TextError(
    `Web retrieval is off for this engine by policy: ${RETRIEVE_FLAG}=1 in .env.local lets a research run search ` +
      `and fetch (WebSearch and WebFetch only) — see .env.example. Off, the run is reasoned, not retrieved.`,
    "policy-forbidden",
    id,
  );
}

/** Per-turn wall-clock ceilings. The application's, always — no tool in this
 *  class ships one, and a cloud endpoint's own timeout is its business. These
 *  sit under each route's `maxDuration` so the engine gives up before the
 *  platform kills the handler and the creator gets a sentence instead of a
 *  dropped connection. */
const DEFAULT_TIMEOUT_MS: Record<TurnClass, number> = {
  "edit-plan": 600_000,
  // Up to three whole beat chains in one structured answer — the largest
  // output any turn writes. Same ceiling as the other long turns, under
  // /api/script's own `maxDuration`, so the engine gives up first.
  compose: 600_000,
  "scene-direction": 600_000,
  "style-synthesis": 300_000,
  // The same ceiling as the other two long turns, and for the same reason: a
  // notebook is nine phases of judgement and one large structured answer. It
  // sits under /api/research's own `maxDuration` so the engine gives up first.
  research: 600_000,
  // The sound turns are small: one idea or one hunt's results in, one
  // structured answer out. Five minutes is generous, and sits under the sound
  // routes' own maxDuration (app/api/sound/hunts/route.ts) so the engine gives
  // up before the platform does.
  "sound-hunt": 300_000,
  "sound-lesson": 300_000,
  // The Suno pair: a lane's few example styles in, at most eight short prompts
  // out — the size of a hunt map, so the hunt's ceiling.
  "suno-propose": 300_000,
  "suno-riff": 300_000,
  // The music-video pair: a title and a one-screen analysis summary in, one
  // small schema-shaped answer out - the Suno pair's size.
  "mv-treatment": 300_000,
  "mv-metadata": 300_000,
  // The two ads concept rounds: a brief (and, for scenarios, one picked idea)
  // in, one schema-shaped answer out — staged generation and gate screening
  // inside the one turn, so longer than a sound map and far shorter than a
  // notebook. Under app/api/ads/{ideas,scenarios}'s own maxDuration (320s) so
  // the engine gives up first and the creator gets a sentence.
  "ad-ideas": 300_000,
  "ad-scenarios": 300_000,
  // A repair returns the WHOLE object (a notebook is the largest answer the app
  // writes), so it gets the long ceiling even though it is flash-class: the
  // output is as long as the research turn's, the thinking is not.
  repair: 600_000,
  // One sentence in, one chain of at most eight stages out: the smallest
  // answer any turn writes, so the sound turns' ceiling is generous.
  "voice-fx": 300_000,
  // A draft is one short piece of markdown, but the daemon may have to load a
  // 17 GB model off disk before its first token - minutes on a cold card.
  draft: 300_000,
  // One take of a few minutes in, one small read out; the few MB sent inline
  // are the slow half. The sound turns' ceiling.
  "suno-listen": 300_000,
  "lyric-times": 300_000,
  "track-listen": 300_000,
  // The router's floor. The live screen's own 8 s ceiling is its caller's
  // (lib/games/live.ts aborts through `signal`), because a ceiling under
  // MIN_TIMEOUT_MS is floored here by design.
  "game-live": 30_000,
  "game-world": 60_000,
  "game-bank-match": 30_000,
  "game-trial": 60_000,
  probe: 30_000,
};

/** The floor under a caller-supplied ceiling. A nonsensical value is
 *  MISCONFIGURATION and is floored, never read as "immediately" — the subtlest
 *  route to a product's bottom rung is a knob, not an outage. */
const MIN_TIMEOUT_MS = 30_000;

function resolveTimeout(req: TextRequest): number {
  const fallback = DEFAULT_TIMEOUT_MS[req.turn];
  const ms = req.timeoutMs;
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < MIN_TIMEOUT_MS) return fallback;
  return ms;
}

/** May the walk go on from `err` to `next`? A signed-out seat stops before a metered
 *  rung (errors.ts::reroutableTo); no next rung is trivially fine. */
function descendsTo(err: TextError, next: TextProviderId | undefined): boolean {
  return next === undefined || err.reroutableTo(PROVIDERS[next]().transport);
}

/** Who would answer this turn right now, in order. Exported so a diagnostics
 *  surface reports the truth the router acts on rather than restating it. */
export function planFor(turn: TurnClass, env: TextEnv = currentTextEnv()): TextProviderId[] {
  return PLAN[env][turn];
}

/**
 * The chain this request will actually walk: the plan, steered.
 *
 * Identical rules to lib/imaging/router.ts::orderFor, and identical for a
 * reason — a caller who has learned that `avoid` removes and `prefer` only
 * reorders should not have to learn a second dialect for the other engine.
 *
 * `avoid` REMOVES, and empties the chain rather than serving the avoided engine.
 * `prefer` only REORDERS, and only when it can be honoured; a preference that
 * cannot be is dropped rather than raised, because the caller asked for a better
 * first try, not for a failure. Which engine actually served is in
 * `provenance.provider`, so a dropped preference is visible after the fact.
 */
export function orderFor(
  turn: TurnClass,
  steer: { prefer?: TextProviderId; avoid?: TextProviderId } = {},
  env: TextEnv = currentTextEnv(),
): TextProviderId[] {
  const chain = planFor(turn, env);
  const kept = steer.avoid ? chain.filter((id) => id !== steer.avoid) : chain;
  // A plan the caller's `avoid` emptied is no-alternative; a plan that was empty
  // to begin with (`game-live` in cloud posture) walks nothing and is refused at
  // the bottom of the ladder with "no candidates were planned".
  if (!kept.length && steer.avoid) throw noAlternative(steer.avoid, turn);

  const p = steer.prefer;
  if (p && p !== steer.avoid && kept.includes(p) && isConfigured(p))
    return [p, ...kept.filter((id) => id !== p)];
  return kept;
}

/** Why a provider cannot even be attempted, without spending anything to find
 *  out — or `null` when it can. The cheap gate; the adapter's own `probe()` is
 *  the expensive one and runs only for the local transport, which is the only
 *  one whose availability a config lookup cannot settle. */
function cheapBlock(id: TextProviderId): RerouteStep["why"] | null {
  const keyVar = KEY_VAR[id];
  if (keyVar) return isConfigured(id) ? null : "no-key";
  // A keyless (local) provider. Whether this deployment may spawn at all is
  // lib/deployment.ts's answer, reused rather than re-derived — the technique's
  // "one predicate, shared", with this gate as defence in depth.
  if (!canSpawnLocalBinaries())
    return localPosture() === "policy-forbidden" ? "policy-forbidden" : "managed-platform";
  return null;
}

/**
 * RUN ONE REASONING TURN. The only entry point; nothing else in the app may
 * import a provider directly.
 */
export async function reason(req: TextRequest): Promise<TextResult> {
  const started = Date.now();
  const env = currentTextEnv();
  const timeoutMs = resolveTimeout(req);
  const steer = { prefer: req.prefer, avoid: req.avoid };
  const promptSha = promptDigest(req.prompt, req.audio);
  /** Every candidate that dropped out, and why. The same record twice over: it
   *  settles into `provenance.reroutedFrom` when a later engine served, and into
   *  the settle log either way. */
  const trail: RerouteStep[] = [];

  try {
    const out = await walk();
    const l: TurnLog = {
      turn: req.turn,
      env,
      ms: Date.now() - started,
      promptChars: out.provenance.promptChars,
      promptSha,
      steer,
      tried: trail,
      provider: out.provenance.provider,
      model: out.provenance.model,
      rung: out.provenance.rung,
      costUsd: out.provenance.costUsd,
      schema: out.provenance.schemaEnforcement,
      inputTokens: out.provenance.inputTokens,
      outputTokens: out.provenance.outputTokens,
    };
    // Same settle point, two sinks: stdout always, LightTrack only when an
    // operator has opted in. Neither call may affect the other — see
    // lib/text/lighttrack.ts's own contract for why it can never throw here.
    logTurn(l);
    emitLightTrack(l);
    await bookServedTurn(out.provenance);
    return out;
  } catch (e) {
    const err = e instanceof TextError ? e : null;
    const l: TurnLog = {
      turn: req.turn,
      env,
      ms: Date.now() - started,
      promptChars: req.prompt.length,
      promptSha,
      steer,
      tried: trail,
      kind: err?.kind ?? "failed",
      provider: err?.provider,
      message: err?.message ?? String(e),
    };
    logTurn(l);
    emitLightTrack(l);
    await bookFailedTurn(req.turn, e);
    throw e;
  }

  async function walk(): Promise<TextResult> {
    const chain = orderFor(req.turn, steer, env);
    /** The first thing that went wrong. It describes the engine we MEANT to
     *  use, which is the honest headline when the whole chain comes up empty. */
    let first: TextError | null = null;
    /** Did any candidate the walk descended past actually reach its engine (a
     *  429, a safety refusal)? The refusal at the bottom carries it, so a spend
     *  meter counts the call (spend.ts::bookFailedTurn). */
    let reached = false;

    for (let i = 0; i < chain.length; i++) {
      const id = chain[i];
      // A CANCEL STOPS THE WALK. Checked before every candidate, including the
      // first: a turn the caller has stopped is not served by the next rung —
      // that would be a second bill for an answer nobody is waiting for. The
      // trail says how far the walk got before the cancel landed.
      if (req.signal?.aborted)
        throw new TextError(
          `The ${req.turn} turn was cancelled before ${id} was asked. Nothing was changed.`,
          "cancelled",
          id,
        );
      const provider = PROVIDERS[id]();

      // A plan entry that cannot do the job is a bug in the table above, not a
      // runtime condition. As the FIRST choice it throws — nothing else was
      // asked for, so there is no result to hide it behind.
      if (!provider.capabilities.includes("reason")) {
        if (i === 0) throw unsupported(id, "reason");
        first ??= unsupported(id, "reason");
        trail.push({ provider: id, why: "unsupported" });
        continue;
      }

      // The cheap gate. Stepping over instead of calling is not just an
      // optimisation for the local engine: spawning a process to discover that
      // this is Cloud Run would cost a spawn and produce a worse message.
      const blocked = cheapBlock(id);
      if (blocked) {
        first ??= blockError(id, blocked);
        trail.push({ provider: id, why: blocked });
        continue;
      }

      // THE EXPENSIVE GATE, and only where a config lookup cannot settle it. A
      // keyless local transport can be present-and-broken in ways the
      // environment cannot show — no binary, or a binary nobody logged into —
      // and finding that out by dispatching a minutes-long turn is the wrong
      // trade. A key-holding provider skips this: its 401 arrives fast, is
      // classified `no-key`, and walks the chain from the catch below.
      if (!KEY_VAR[id]) {
        const p = await provider.probe();
        if (!p.ok) {
          const why = p.why ?? "not-installed";
          first ??= new TextError(p.detail, why === "no-key" ? "no-key" : why, id);
          trail.push({ provider: id, why });
          continue;
        }
      }

      // The schema, enforced the best way this provider can. A provider that
      // enforces natively is handed the schema untouched and decides for itself
      // (providers/google.ts may still fall back to prompted, and says so in the
      // receipt). A provider that cannot gets the instruction appended here, in
      // ONE place, so two adapters cannot word the same demand differently.
      const prompt =
        req.schema && !provider.enforcesSchema
          ? `${req.prompt}\n${schemaInstruction(req.schema)}`
          : req.prompt;

      try {
        const served = await provider.reason({ ...req, prompt }, timeoutMs);
        const rung: LadderRung = i === 0 ? "preferred" : "alternate";

        // VALIDATE, whichever way enforcement happened — including natively.
        // See json.ts: native enforcement constrains the answer against the
        // schema the VENDOR was given, which for Gemini is a translated subset,
        // so a `required` this app depends on can be dropped in translation and
        // enforced away. Re-checking costs microseconds and closes that gap.
        const json = req.schema ? checkServed(id, served, req.schema) : undefined;

        return {
          ...served,
          json,
          provenance: {
            ...served.provenance,
            rung,
            // The descent is kept WITH the result, not only in the log: a staged
            // version outlives the process that made it, and "which engine
            // wrote this plan" is a question asked long after the log rotated.
            ...(trail.length ? { reroutedFrom: [...trail] } : {}),
            // A provider that appended nothing reports `none`; the router is the
            // only one that knows it appended, so it is the one that says so.
            schemaEnforcement:
              req.schema && !provider.enforcesSchema ? "prompted" : served.provenance.schemaEnforcement,
          },
        };
      } catch (e) {
        const err = e instanceof TextError ? e : new TextError(String(e), "failed", id);
        first ??= err;
        reached ||= err.dispatched;
        trail.push({ provider: id, why: trailReason(err) });
        // Only a reroutable failure walks. Everything else stops here: a
        // minutes-long metered turn is not something to repeat on a hunch, and
        // `bad-response` in particular usually means our own prompt or parser is
        // wrong — which a second engine reproduces, more expensively.
        if (!err.reroutable || !descendsTo(err, chain[i + 1])) throw err;
      }
    }

    // THE BOTTOM OF THE LADDER. There is no floor for these turns (see the
    // header), so this is rung 4: honest refusal, carrying the whole descent
    // record. The message names every candidate and why each dropped out,
    // because "the model could not be reached" is precisely the sentence that
    // sends an operator to look in the one place the fault is not.
    const why = trail.map((t) => `${t.provider} (${t.why})`).join(", ") || "no candidates were planned";
    const refusal = noEngine(
      `No reasoning engine could serve this ${req.turn} turn. Tried: ${why}. ` +
        // `first` describes the engine we MEANT to use, and its message already
        // names that engine's remedy. Appending describePosture() as well
        // printed the same sentence twice in the 2026-08-27 pass, because when
        // the first candidate is the local one the two say the same thing — so
        // the posture is added only when it is not already implied.
        `${first ? first.message : `This deployment is in ${env} posture — ${describePosture()}.`} ` +
        `Nothing was changed.`,
      // The kind of the engine we meant to use, NOT a hardcoded "not-installed".
      // See errors.ts::noEngine for the measured defect this replaces.
      first?.kind,
    );
    refusal.dispatched = reached;
    throw refusal;
  }
}

/**
 * RUN ONE RETRIEVAL TURN — a turn that may search and fetch, and comes back
 * with a receipt per page fetched (research-run-engine-B).
 *
 * The second entry point, not a mode of the first: `reason()` is untouched and
 * cannot reach a retrieval adapter. The walk keeps reason()'s invariant word for
 * word — no elimination is silent — and its gates in its order (cancel, the
 * capability, the cheap gate, the probe), with ONE gate in front of the cheap
 * one: the operator's flag (`retrievalBlock`). Off, the turn is refused
 * `policy-forbidden` before anything is probed or spawned.
 *
 * A refusal carries the trail in `detail.trail`, because the caller this exists
 * for (/api/research) falls back to `reason()` when no retrieval engine can
 * serve, and the receipt it then returns should still say which retrieval
 * candidates dropped out and why.
 */
export async function retrieve(req: TextRequest): Promise<TextResult> {
  const started = Date.now();
  const env = currentTextEnv();
  const timeoutMs = resolveTimeout(req);
  const steer = { prefer: req.prefer, avoid: req.avoid };
  const promptSha = promptDigest(req.prompt, req.audio);
  const trail: RerouteStep[] = [];

  try {
    const out = await walk();
    const l: TurnLog = {
      turn: req.turn,
      env,
      ms: Date.now() - started,
      promptChars: out.provenance.promptChars,
      promptSha,
      steer,
      tried: trail,
      provider: out.provenance.provider,
      model: out.provenance.model,
      rung: out.provenance.rung,
      costUsd: out.provenance.costUsd,
      schema: out.provenance.schemaEnforcement,
    };
    logTurn(l);
    emitLightTrack(l);
    await bookServedTurn(out.provenance);
    return out;
  } catch (e) {
    const err = e instanceof TextError ? e : null;
    const l: TurnLog = {
      turn: req.turn,
      env,
      ms: Date.now() - started,
      promptChars: req.prompt.length,
      promptSha,
      steer,
      tried: trail,
      kind: err?.kind ?? "failed",
      provider: err?.provider,
      message: err?.message ?? String(e),
    };
    logTurn(l);
    emitLightTrack(l);
    await bookFailedTurn(req.turn, e);
    throw e;
  }

  async function walk(): Promise<TextResult> {
    const chain = retrievePlanFor(req.turn, env).filter((id) => id !== req.avoid);
    let first: TextError | null = null;
    let reached = false; // as in reason()

    for (let i = 0; i < chain.length; i++) {
      const id = chain[i];
      if (req.signal?.aborted)
        throw new TextError(`The ${req.turn} retrieval was cancelled before ${id} was asked.`, "cancelled", id);
      const provider = PROVIDERS[id]();

      if (!provider.capabilities.includes("retrieve") || !provider.retrieve) {
        first ??= unsupported(id, "retrieve");
        trail.push({ provider: id, why: "unsupported" });
        continue;
      }
      const gated = retrievalBlock(id);
      if (gated) {
        first ??= gated;
        trail.push({ provider: id, why: "policy-forbidden" });
        continue;
      }
      const blocked = cheapBlock(id);
      if (blocked) {
        first ??= blockError(id, blocked);
        trail.push({ provider: id, why: blocked });
        continue;
      }
      if (!KEY_VAR[id]) {
        const p = await provider.probe();
        if (!p.ok) {
          const why = p.why ?? "not-installed";
          first ??= new TextError(p.detail, why === "no-key" ? "no-key" : why, id);
          trail.push({ provider: id, why });
          continue;
        }
      }

      const prompt =
        req.schema && !provider.enforcesSchema ? `${req.prompt}\n${schemaInstruction(req.schema)}` : req.prompt;
      try {
        const served = await provider.retrieve({ ...req, prompt }, timeoutMs);
        const json = req.schema ? checkServed(id, served, req.schema) : undefined;
        return {
          ...served,
          json,
          // A retrieval answer ALWAYS carries its receipts, even when there are
          // none — "fetched nothing" is a finding, not an absence of one.
          receipts: served.receipts ?? [],
          provenance: {
            ...served.provenance,
            rung: i === 0 ? "preferred" : "alternate",
            ...(trail.length ? { reroutedFrom: [...trail] } : {}),
            schemaEnforcement:
              req.schema && !provider.enforcesSchema ? "prompted" : served.provenance.schemaEnforcement,
          },
        };
      } catch (e) {
        const err = e instanceof TextError ? e : new TextError(String(e), "failed", id);
        first ??= err;
        reached ||= err.dispatched;
        trail.push({ provider: id, why: trailReason(err) });
        if (!err.reroutable || !descendsTo(err, chain[i + 1])) throw err;
      }
    }

    // A plan the caller's `avoid` emptied is not an empty plan: name the
    // candidate it ruled out (reason()'s no-alternative says the same).
    const avoided = req.avoid !== undefined && retrievePlanFor(req.turn, env).includes(req.avoid) ? req.avoid : undefined;
    const why =
      trail.map((t) => `${t.provider} (${t.why})`).join(", ") ||
      (avoided ? `none (${avoided} was ruled out by the caller)` : "no candidates were planned");
    const refusal = new TextError(
      `No retrieval engine could serve this ${req.turn} turn. Tried: ${why}. ` +
        (first
          ? first.message
          : avoided
            ? `${avoided} is the only engine planned to retrieve a ${req.turn} turn in ${env} posture, and the caller ruled it out.`
            : `Nothing may retrieve for a ${req.turn} turn in ${env} posture.`),
      // The engine we meant to use, as in reason(); `unsupported` when the
      // plan named nobody, which is the cloud posture today.
      first?.kind ?? "unsupported",
      first?.provider,
      { trail: [...trail] },
    );
    refusal.dispatched = reached;
    throw refusal;
  }
}

/** The schema check on an answer an engine has already SERVED. A refusal here
 *  comes after the turn ran and billed, so the `bad-response` it throws carries
 *  the served receipt's cost (`detail.costUsd`/`costBasis`/`model`): spend.ts
 *  books a vendor-reported one as a failed turn, and a caller summing attempts
 *  (repair.ts) can see the attempt was paid for. The parse door's own excerpt
 *  rides along as `detail.excerpt`. */
function checkServed(id: TextProviderId, served: TextResult, schema: Record<string, unknown>): unknown {
  try {
    return parseAgainstSchema(id, served.text, schema);
  } catch (e) {
    if (!(e instanceof TextError)) throw e;
    const p = served.provenance;
    const err = new TextError(e.message, e.kind, e.provider, {
      excerpt: e.detail,
      costUsd: p.costUsd,
      costBasis: p.costBasis,
      model: p.model,
    });
    err.dispatched = true;
    throw err;
  }
}

/** The error for a candidate blocked before it was called. Written once so a
 *  trail entry and the message a caller reads cannot disagree. */
function blockError(id: TextProviderId, why: RerouteStep["why"]): TextError {
  switch (why) {
    case "no-key":
      return new TextError(
        `No API key for ${id}. Set ${KEY_VAR[id]} in .env.local — see .env.example.`,
        "no-key",
        id,
      );
    case "policy-forbidden":
      return new TextError(
        `The ${id} engine is available on this machine but ${describePosture("policy-forbidden")}.`,
        "policy-forbidden",
        id,
      );
    case "managed-platform":
      return new TextError(
        `The ${id} engine cannot run here: ${describePosture("managed-platform")}. ` +
          `Configure a cloud engine instead — see .env.example.`,
        "managed-platform",
        id,
      );
    default:
      return new TextError(`${id} is unavailable (${why}).`, "failed", id);
  }
}

/** An error's kind, in the trail's vocabulary. Total over the kinds a provider
 *  call can actually raise; anything else is `failed`. */
function trailReason(e: TextError): RerouteStep["why"] {
  switch (e.kind) {
    case "no-key":
    case "not-installed":
    case "not-logged-in":
    case "policy-forbidden":
    case "managed-platform":
    case "refused":
    case "rate-limited":
    case "timeout":
    case "bad-response":
    case "invalid-request":
    case "unsupported":
    case "cancelled":
      return e.kind;
    default:
      return "failed";
  }
}

/**
 * IS ANY ENGINE AVAILABLE, and which one would answer?
 *
 * For a diagnostics surface and for a route that wants to fail fast with a good
 * sentence rather than after a minutes-long attempt. It walks the same plan the
 * router walks and asks the same two gates, with ONE deliberate difference: it
 * probes EVERY unblocked candidate, where the router's walk probes only keyless
 * providers (a key-holding provider's 401 is fast there, so the router skips
 * the probe). A diagnostics surface should report what a provider can really
 * do, not assume it from key presence. Today the two agree because the
 * key-holding adapter's probe is a free key-presence check; if such a probe
 * ever reaches the vendor, this surface may report a provider down that the
 * router would still try, or spend a call the router would not.
 */
export async function engineStatus(turn: TurnClass = "edit-plan"): Promise<{
  env: TextEnv;
  serving: TextProviderId | null;
  candidates: { provider: TextProviderId; ok: boolean; detail: string }[];
}> {
  const env = currentTextEnv();
  const candidates: { provider: TextProviderId; ok: boolean; detail: string }[] = [];
  let serving: TextProviderId | null = null;
  const probed = new Map<TextProviderId, Promise<ProbeResult>>();

  // The retrieval candidates first, because when one is open it is what a run
  // of this turn would use (/api/research tries it before reasoning). Off, it is
  // reported `policy-forbidden` with the flag that opens it, and every other
  // row is exactly what it was (research-run-engine-B).
  for (const id of [...retrievePlanFor(turn, env), ...planFor(turn, env)]) {
    const gated = retrievalBlock(id);
    if (gated) {
      candidates.push({ provider: id, ok: false, detail: gated.message });
      continue;
    }
    const blocked = cheapBlock(id);
    if (blocked) {
      candidates.push({ provider: id, ok: false, detail: blockError(id, blocked).message });
      continue;
    }
    // One probe per BINARY: the retrieval rung's probe IS the reasoning
    // adapter's (claudeCliRetrieve.ts), so two candidates would spawn
    // `claude --version` twice for one answer.
    const key = id === "claude-cli-retrieve" ? "claude-cli" : id;
    const p = await (probed.get(key) ?? probed.set(key, PROVIDERS[id]().probe()).get(key)!);
    candidates.push({ provider: id, ok: p.ok, detail: p.detail });
    if (p.ok && !serving) serving = id;
  }
  return { env, serving, candidates };
}
