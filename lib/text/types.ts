// THE VOCABULARY OF THE TEXT ENGINE — one module, imported by every side.
//
// This is lib/imaging/types.ts's sibling, and the parallel is deliberate down to
// the field names: an app that describes an image call one way and a reasoning
// call another way has two mental models where it needs one. `Provenance`,
// `RerouteStep`, `CostBasis` and the steer pair all mean here exactly what they
// mean there.
//
// WHAT IS NOT PARALLEL, AND WHY. Three things are true of a reasoning call and
// not of an image call, and each one earns a field:
//
//   1. THE TRANSPORT IS PART OF THE ANSWER. An image is an image whoever drew
//      it. A reasoning answer that came from a local subprocess billed to the
//      operator's seat and one that came from a metered cloud endpoint are the
//      same shape and different findings — different money, different privacy
//      boundary, different availability story. `transport` and `rung` carry it.
//   2. SCHEMA ENFORCEMENT IS A VENDOR CAPABILITY, NOT A REQUEST FIELD. The
//      `claude` CLI has no `output_config.format`, which /api/recalibrate's own
//      header records as a cost it pays: "the plan's shape is a REQUEST, not a
//      guarantee". Gemini enforces `responseSchema` at the vendor. Both can
//      serve the same caller, so the caller states the schema once and
//      `schemaEnforcement` says which way it was honoured.
//   3. THE TURN HAS A CLASS. Reasoning calls in this app are not
//      interchangeable — an edit plan is minutes of Opus at high effort, a
//      probe is a health check. `TurnClass` is the closed vocabulary routing
//      and spend attribution key on.

/** Every text provider this app knows how to reach. A closed union so a typo is
 *  a type error rather than a silent skip in the plan table. */
export const TEXT_PROVIDER_IDS = ["claude-cli", "google", "claude-cli-retrieve", "ollama"] as const;
export type TextProviderId = (typeof TEXT_PROVIDER_IDS)[number];

/**
 * What a text provider can be asked to DO.
 *
 * `reason` came first, and it is a statement rather than a placeholder: every
 * reasoning call in this app is the same shape — a built prompt in, one answer
 * out, no tool use, no multi-turn. `lib/claudeCli.ts` enforces that shape at the
 * transport (`--allowed-tools "" --max-turns 1`) for a reason its header states
 * in full, and the cloud adapter matches it by sending no tool declarations.
 *
 * A second member is what an agentic capability would be — a run that may read
 * the workspace — and it would be a SEPARATE SEAM, not a flag on this one. The
 * registry's agent-cli-transport golden path is explicit about why: folding a
 * neutral generate path and a workspace-touching path into one function with a
 * mode flag "would make 'which mode am I in?' a bug that type-checks."
 *
 * `retrieve` IS THAT SECOND MEMBER, scoped to the web and nothing else
 * (research-run-engine-B). A retrieval run may SEARCH and FETCH — exactly
 * `WebSearch,WebFetch`, never a tool that reads, writes or runs anything on this
 * machine — and every page it fetched comes back as a `SourceReceipt`. It is a
 * separate seam all the way down, as the paragraph above requires: its own
 * adapter (providers/claudeCliRetrieve.ts, its own provider id), its own router
 * entry point (router.ts::retrieve, never a flag on `reason()`), its own plan
 * table, and an operator flag (`TEXT_RETRIEVE`, off by default) without which
 * the rung is `policy-forbidden` and nothing about `reason` changes.
 */
export type TextCapability = "reason" | "retrieve";

/**
 * ONE PAGE THE ENGINE ACTUALLY FETCHED in this run — the evidence "researched"
 * is derived from (research-run-engine-B).
 *
 * Built by the retrieval adapter from a `WebFetch` tool_use / tool_result pair
 * in the CLI's stream, never from anything the model wrote about its sources:
 * a citation is a claim, a receipt is a record. A fetch that failed is not a
 * receipt. A URL that appeared only in a search result list is not a receipt
 * either — nothing was read.
 */
export interface SourceReceipt {
  /** The address as the engine asked for it. */
  url: string;
  /** The search whose result list surfaced this URL, or `null` when the engine
   *  went to the address directly. */
  query: string | null;
  /** When this process observed the result arrive (ISO 8601). */
  fetchedAt: string;
  /** The CLI's own byte count for the page where it reports one; otherwise the
   *  UTF-8 size of the excerpt the model was handed. */
  bytes: number;
  /** sha256 (hex) of the text the MODEL READ — the tool result — so two runs
   *  that saw different text at the same address can be told apart. */
  excerptHash: string;
}

/**
 * WHAT KIND OF TURN THIS IS. A closed vocabulary, per the registry's
 * model-routing/turn-classification technique.
 *
 * It exists so that routing, pricing and the log all key on the same word.
 * Without it the production call sites are distinguishable only by which
 * route handler they came from, which means spend cannot be attributed, a
 * routing rule cannot be written for one and not the other, and a new call site
 * shows up unlabelled on every chart.
 *
 *   · `edit-plan`        /api/recalibrate — notes in, an edit plan out. The
 *                        dearest turn in the app: a ~40KB prompt at high effort,
 *                        minutes long, and its output is validated against a
 *                        schema before anything is changed.
 *   · `scene-direction`  /api/frames — a script and a notebook in, scene specs
 *                        out. Sixteen art-direction decisions in one turn.
 *   · `probe`            a health check. Must be cheap or free, and must never
 *                        be routed like the turns above.
 *   · `style-synthesis`  lib/foundry/extract — a gallery's readbacks in, named
 *                        styles with recipes out. One turn per extract run,
 *                        schema-shaped, a few KB of prompt; cheap enough for
 *                        flash, and its answer is validated for coverage
 *                        before anything is generated from it.
 *   · `research`         /api/research — a topic in, a notebook out. Step 1's
 *                        own turn, and it gets its own word rather than
 *                        borrowing `edit-plan`'s for the reason this whole type
 *                        exists: a research run and a recalibration are the two
 *                        dearest things the app does, they are started by
 *                        different people for different reasons, and a spend
 *                        chart that cannot separate them is a spend chart
 *                        nobody can act on. Its output is validated against
 *                        NOTEBOOK-SCHEMA.md (lib/notebook/validate.ts) before
 *                        it is accepted.
 *
 *                        ITS ONE PROPERTY NOTHING ELSE HERE HAS: the prompt it
 *                        serves (pipeline/RESEARCH-PROMPT.md) asks for 4–8 WEB
 *                        SEARCHES, and this engine has no tools on either rung
 *                        — `lib/claudeCli.ts` spawns with `--allowed-tools ""
 *                        --max-turns 1` and the Google adapter declares none.
 *                        So a `research` turn is REASONED FROM THE MODEL'S OWN
 *                        TRAINING, not retrieved, and the route says so to the
 *                        engine and the surface says so to the creator. Do not
 *                        quietly promote this turn to a tool-using one: that is
 *                        a second capability and a separate seam, per the note
 *                        on `TextCapability` above. (That seam now exists —
 *                        `retrieve`, behind TEXT_RETRIEVE — and a `research`
 *                        turn served by it is a different turn on a different
 *                        door; this one is unchanged.)
 *
 *   · `sound-hunt`       /api/sound/hunts — an operator's musical (or sound-
 *                        effect) problem in, a MAP of variants out: axes of
 *                        variation, each ending in concrete prompts to render.
 *                        Prompt: pipeline/SOUND-HUNT-PROMPT.md. Schema-shaped and
 *                        validated in lib/sound/hunt.ts before a node is kept.
 *                        Cheap — a few KB of prompt, flash-class — and it spends
 *                        nothing on the vendor: the map is drafted, the operator
 *                        chooses which leaves to render.
 *   · `sound-lesson`     /api/sound/hunts/[id]/lesson — a finished hunt's
 *                        winners and losers in, ONE drafted "when X, brief Y,
 *                        because Z" claim out. A sibling word rather than reusing
 *                        `sound-hunt`, for the reason this type exists: drafting
 *                        a map and drafting a lesson are different turns with
 *                        different prompts, and a spend chart that merged them
 *                        could not say which one a team actually leans on. The
 *                        draft is never stored by the model — a human confirms
 *                        it (lib/sound/ledger.ts appendLesson).
 *   · `suno-propose`     /api/sound/suno/propose — a canvas lane (axis + value)
 *                        and up to eight of its existing styles in, N Suno
 *                        prompts (title, style, lyrics) out. Prompt:
 *                        pipeline/SUNO-PROPOSE-PROMPT.md; lengths clamped in
 *                        lib/sound/suno/store.ts parseFields. Its own word, not
 *                        `sound-hunt`'s: a hunt drafts a map, this drafts the
 *                        queue that spends Suno credits.
 *   · `suno-riff`        the same route with `riffOf` — one prompt in, N
 *                        variations that keep its identity out. A sibling of
 *                        `suno-propose` so a spend chart can say how often the
 *                        operator riffs on a keeper versus drafts from a lane.
 *   · `mv-treatment`     lib/sound/mv/treatment.ts — a track's title (its
 *                        file prefix and (main)/(instrumental) tag stripped)
 *                        and its analysis summary in, one Leonardo still prompt
 *                        plus the pulsing element's kind/position and particle
 *                        knobs out. Prompt: pipeline/MV-TREATMENT-PROMPT.md. No
 *                        lyrics, by the operator's ruling (2026-10-12).
 *   · `mv-metadata`      lib/sound/mv/metadata.ts — the same title and analysis
 *                        plus the treatment's rationale in, a YouTube title,
 *                        description and tags out, held to
 *                        lib/publish/youtube.ts snippetProblem. Chapters are
 *                        drawn by code from the section pass, never by the
 *                        model. Its own word: a video's words are re-rolled
 *                        alone ("Regenerate · metadata") far more often than
 *                        its image.
 *   · `compose`          /api/script — a notebook, a scope, a template and a
 *                        clock in, up to three candidate renders out. Prompt:
 *                        pipeline/SCRIPT-PROMPT.md. A sibling of `edit-plan`
 *                        rather than a use of it: an edit plan may only touch
 *                        renders that exist, and this turn is the one that
 *                        writes them — a different job, a larger answer, and a
 *                        spend line a team needs to see apart. Validated by
 *                        lib/script/validate.ts::parseDraft and gated per
 *                        candidate before anything is returned.
 *   · `ad-ideas`         /api/ads/ideas — an ad brief in, AD_IDEA_COUNT ideas out,
 *                        one per assigned angle, each with its gate verdicts in
 *                        words and one specific risk. Prompt:
 *                        pipeline/ADS-IDEAS-PROMPT.md; validated in
 *                        lib/ads/validate.ts before anything is kept. The ads
 *                        discipline's heart, and its own word rather than
 *                        `research`'s for this type's reason: an ad concept round
 *                        and a notebook are different spends started by different
 *                        people, and a chart that merged them could not say which.
 *                        A few KB of prompt and one schema-shaped answer.
 *   · `ad-scenarios`     /api/ads/scenarios — the brief plus the ONE picked idea
 *                        in, AD_SCENARIO_COUNT timed shot lists out. Prompt:
 *                        pipeline/ADS-SCENARIOS-PROMPT.md, validated in
 *                        lib/ads/validate.ts (the runtime arithmetic, the motion
 *                        line's shape, the super's hold). A sibling of `ad-ideas`
 *                        and not the same word: a round that invents and a round
 *                        that times are different turns with different prompts.
 *   · `repair`           lib/text/repair.ts — a paid-for answer that failed its
 *                        validator, plus the path-addressed findings that refused
 *                        it, in; the SAME object back with only those paths
 *                        changed. A word of its own because a repair is a second
 *                        bill for the same answer, and a spend chart that folded
 *                        it into `research` or `edit-plan` could not say how much
 *                        a validator costs. Flash-class: it edits a given object,
 *                        it does not author one.
 *   · `voice-fx`         lib/sound/voiceFx/propose.ts — an operator's words for a
 *                        character voice ("a ghost in a stairwell") in, ONE
 *                        effect chain out, held to @gt/domain/audio.fx at the
 *                        door and refused (never clamped) past a bound. Prompt:
 *                        pipeline/VOICE-FX-PROMPT.md. Its own word because it
 *                        is the only turn whose answer is rendered by a local
 *                        DSP rather than read: a spend chart can say what a
 *                        re-voiced line costs apart from what a script does.
 *                        Flash-class: a short brief, a small closed answer.
 *   · `draft`            lib/foundry/scout (the night-fill's `draft` items) — a
 *                        prompt in, a markdown draft out that is never a
 *                        candidate and never on the Board. The one turn the
 *                        local Ollama model answers first (spark scout-vision
 *                        S6): a draft is worth writing only because it is free.
 *   · `suno-listen`      lib/sound/suno/listen.ts — ONE uploaded Suno take
 *                        (the mp3 the person downloaded) in as an inline audio
 *                        part (TextRequest.audio), one StudioListen read out:
 *                        genre, mood, tempo and key estimated independently,
 *                        instruments with role and prominence, timestamped
 *                        sections. Prompt: pipeline/SUNO-LISTEN-PROMPT.md;
 *                        held to @gt/domain/audio.suno.schema at the door. The
 *                        ONLY turn that carries audio, so the only one planned
 *                        to google alone in both postures: the local CLI and
 *                        the daemon cannot hear and refuse it before dispatch.
 *                        Priced per audio second before it runs (a receipt),
 *                        pressed by the person, never by an agent.
 *   · `lyric-times`     lib/music-clip/gemini.ts — when each lyric line of a
 *                        finished track is sung: the mp3 inline, the lines in the
 *                        prompt, a strict-JSON answer held to validateLineTimes.
 *                        Audio, so google alone, on the listener's pinned model.
 *   · `track-listen`    pipeline/track-mirror/listen.mts — an independent read
 *                        of a reference track's sound (genre, instruments, form),
 *                        run several times and trusted where the reads agree.
 *                        Audio, so google alone, on the listener's pinned model.
 *   · `game-live`       lib/games/live.ts — one answer of a role on a game's live
 *                        screen (spark game-mechanics WP-6): the role card, the
 *                        goal, the facts the flags allow, the open choices, the
 *                        history and the player's words in; `{ say, pose?,
 *                        outcome? }` out. Prompt: pipeline/GAME-LIVE-PROMPT.md.
 *                        The seat ALONE in local posture and no engine in cloud:
 *                        studio play only, and never a metered call for it.
 *   · `game-world`      lib/games/world.ts — the next live scene of a game's
 *                        live world (spark dating-sim): world, beats, her card
 *                        and heart, the walk so far in; one live screen with
 *                        its shot card out. Prompt: pipeline/GAME-WORLD-PROMPT.md.
 *                        The seat alone, as game-live.
 *   · `game-bank-match` lib/games/bank.ts — whether a filed picture fits a new
 *                        moment (spark dating-sim): the moment's shot card and up
 *                        to three filed ones in; `{ match: <entry id> | null }`
 *                        out. Prompt: pipeline/GAME-BANK-PROMPT.md. The seat alone.
 *   · `game-trial`      pipeline/game-trial.mts — a trial player's next line in
 *                        a dating game's run (spark dating-sim): a persona (kind,
 *                        clumsy, pushy), her last answer and the suggestions in;
 *                        `{ say }` out. Prompt: pipeline/GAME-TRIAL-PROMPT.md. The
 *                        seat alone; an agent's rehearsal, never the player.
 */
export type TurnClass =
  | "edit-plan"
  | "compose"
  | "scene-direction"
  | "style-synthesis"
  | "research"
  | "sound-hunt"
  | "sound-lesson"
  | "suno-propose"
  | "suno-riff"
  | "mv-treatment"
  | "mv-metadata"
  | "ad-ideas"
  | "ad-scenarios"
  | "repair"
  | "voice-fx"
  | "draft"
  | "suno-listen"
  | "lyric-times"
  | "track-listen"
  | "game-live"
  | "game-world"
  | "game-bank-match"
  | "game-trial"
  | "probe";

/**
 * AUDIO THE MODEL MUST HEAR, sent inline beside the prompt (the `suno-listen`
 * turn). An adapter that cannot hear REFUSES a request carrying it before
 * dispatch (`invalid-request`): a text-only engine answering an audio question
 * from the prompt alone would describe a song it never heard. The bytes ride
 * whole; the adapter that sends them checks its vendor's inline request ceiling
 * (providers/google.ts GOOGLE_INLINE_REQUEST_MAX_BYTES) and refuses past it.
 */
export interface TextAudio {
  /** The file's media type as the vendor wants it named (audio/mp3, audio/wav, ...). */
  mimeType: string;
  bytes: Uint8Array;
}

/**
 * HOW THE ANSWER WAS REACHED. Not cosmetic — see the header, point 1.
 *
 *   · `local-subprocess` a binary on this machine, billed to whoever is logged
 *     into it. The prompt never left the host.
 *   · `cloud-api` a metered HTTP endpoint. The prompt crossed the network to a
 *     vendor, which is a fact a creator working on unpublished material is
 *     entitled to see.
 *   · `local-daemon` an HTTP daemon on this machine (Ollama), billed to nobody.
 *     The prompt crossed a socket, not the host's edge.
 */
export type TextTransport = "local-subprocess" | "cloud-api" | "local-daemon";

/**
 * WHICH RUNG OF THE FALLBACK LADDER SERVED.
 *
 * The registry's fallback-ladder technique calls a deterministic result that
 * renders indistinguishably from a model verdict "the ladder's cardinal sin",
 * and requires the rung label to travel with the result to every surface that
 * shows it. This is that label. It is on `Provenance`, which the routes already
 * return to the client as `engine`, so it reaches the UI by the path the receipt
 * already takes.
 *
 * There is no `floor` member and that is deliberate. Rung 3 of the registry's
 * ladder is a deterministic stand-in, and none of this app's turns has an
 * honest one: there is no heuristic that writes an edit plan or art-directs a
 * script. Per the technique's own rung 4, the answer for those is honest refusal
 * — which is a thrown `TextError`, not a `Provenance` with a lying rung. If a
 * turn is ever added that DOES have a deterministic floor, it gets a member here
 * and the label carries it.
 */
export type LadderRung = "preferred" | "alternate";

/** Where a cost figure came from. Same three values, same meanings, as
 *  lib/imaging/types.ts — a number with no basis is a number nobody can audit. */
export type CostBasis = "vendor-reported" | "estimated" | "unpriced";

/** How a schema the caller asked for was actually honoured. */
export type SchemaEnforcement =
  /** The vendor constrained its own output. Malformed JSON is impossible. */
  | "native"
  /** The schema was appended to the prompt and the answer was validated after
   *  the fact. A refusal to comply is caught, but it costs a whole turn. */
  | "prompted"
  /** No schema was asked for. */
  | "none";

/** Why a candidate dropped out of the chain. Every elimination lands in the
 *  trail — see router.ts's invariant, which is lib/imaging/router.ts's invariant
 *  restated for this engine because it is the same promise. */
export interface RerouteStep {
  provider: TextProviderId;
  why:
    /** The plan named it but the adapter does not implement the capability. */
    | "unsupported"
    /** No credential for it. */
    | "no-key"
    /** The local transport cannot exist here at all (see lib/deployment.ts). */
    | "policy-forbidden"
    | "managed-platform"
    /** The binary is absent or not logged in — the probe said so. */
    | "not-installed"
    | "not-logged-in"
    /** It was called and it failed. */
    | "failed"
    /** Refused before dispatch (a prompt past the adapter's cap): nothing was
     *  sent and nothing was billed, so it must not read as an engine fault. */
    | "invalid-request"
    | "refused"
    | "rate-limited"
    | "timeout"
    | "bad-response"
    /** The caller cancelled while this one was serving. The walk stops here. */
    | "cancelled";
}

/** A caller may steer within the plan; it may never replace it. Identical rules
 *  to lib/imaging/types.ts::ProviderSteer, and enforced in the same place. */
export interface TextSteer {
  /** Try this one first, if it is planned for the turn and usable. A preference
   *  that cannot be honoured is DROPPED, not raised as an error. */
  prefer?: TextProviderId;
  /** Never this one. If that empties the chain the request is refused with
   *  `no-alternative` rather than quietly served by the avoided provider. */
  avoid?: TextProviderId;
}

/** One reasoning call. */
export interface TextRequest extends TextSteer {
  /** The whole prompt, already built by the caller. This engine composes
   *  nothing: every production prompt is assembled from versioned documents
   *  in pipeline/ plus the run's payload, and that assembly is the caller's
   *  domain knowledge, not the transport's. */
  prompt: string;
  /** What kind of turn this is. Required — an unlabelled turn is the exact
   *  defect turn-classification exists to prevent. */
  turn: TurnClass;
  /**
   * The shape the answer must take, as a JSON Schema object.
   *
   * A REQUEST TO THE ENGINE, not to a vendor: a provider that can enforce it
   * does, one that cannot has it appended to the prompt and the answer checked
   * on the way back, and `provenance.schemaEnforcement` says which happened.
   * Either way `result.json` is populated or the call throws — the caller never
   * receives an unvalidated body it has to hand-parse.
   */
  schema?: Record<string, unknown>;
  /** Audio the model must hear with the prompt (see `TextAudio`). Only an
   *  adapter that can hear accepts it; every other one refuses before dispatch. */
  audio?: TextAudio;
  /** Sampling temperature, for an adapter that exposes one (google). A turn
   *  that wants repeatable answers (`lyric-times`: 0) or independent reads
   *  (`track-listen`) says so; the local CLI has no such knob and ignores it. */
  temperature?: number;
  /**
   * The application's ceiling, in milliseconds.
   *
   * ALWAYS the application's — no tool in this class ships a wall-clock flag and
   * a cloud endpoint's own timeout is its business, not ours. A nonsensical
   * value is MISCONFIGURATION and is floored to a sane minimum rather than being
   * read as "immediately": an instant kill on every call fails every transport in
   * milliseconds and routes the whole product to its bottom rung, quietly, with
   * a healthy-looking probe. See router.ts::resolveTimeout.
   */
  timeoutMs?: number;
  /**
   * The caller's cancel, threaded to the transport.
   *
   * The local adapter hands it to `runClaude`, which ends the whole process
   * tree on abort; the router checks it between candidates, so a cancelled turn
   * never walks on to the next rung (that would be a second bill for a turn the
   * caller asked to stop). A cancel surfaces as `TextError` kind `cancelled`.
   *
   * The cloud adapter (providers/google.ts via lib/text/http.ts) aborts its
   * in-flight fetch on it: `cancelled`, dispatched (the vendor may still bill
   * what it had started).
   */
  signal?: AbortSignal;
}

/** The receipt. Travels with the answer, and onward to the client as `engine`. */
export interface TextProvenance {
  provider: TextProviderId;
  /** Exact model id as it went on the wire. `unknown` is not a value here — if
   *  an adapter cannot name the model it served, it says so in the string. */
  model: string;
  transport: TextTransport;
  rung: LadderRung;
  turn: TurnClass;
  schemaEnforcement: SchemaEnforcement;
  /** The serving provider's own elapsed time. The router's total, including any
   *  re-route, is on the log line — they differ and both matter. */
  durationMs: number;
  /** USD for this turn. `undefined` means UNPRICED, never free. */
  costUsd?: number;
  costBasis: CostBasis;
  /** Characters sent. The one input-size figure that is true for every
   *  transport — token counts are per-tokeniser and not comparable across
   *  vendors, and /api/recalibrate already reports this field. */
  promptChars: number;
  /** Token counts, where the serving vendor's envelope reports them (Google
   *  does; `claude-cli` reports only a cost, never a count). Not shown
   *  anywhere token counts would be compared across vendors — `promptChars`
   *  is that figure — but carried through to the settle log for a usage sink
   *  that wants them. `undefined` here means "not reported", same rule as
   *  `costUsd`: never a guessed number standing in for a real one. */
  inputTokens?: number;
  outputTokens?: number;
  /** The CLI's own session id, where there is one. Kept because it is how a
   *  local run is chased afterwards in ~/.claude. */
  sessionId?: string;
  /** Who was tried and lost before this one answered. Present only when the
   *  chain actually walked. */
  reroutedFrom?: readonly RerouteStep[];
}

export interface TextResult {
  /** The answer as the provider gave it, normalised out of its envelope. */
  text: string;
  /** Set iff the request carried a schema — validated, whichever way it was
   *  enforced. */
  json?: unknown;
  provenance: TextProvenance;
  /** Set by a `retrieve` turn only: every page fetched, in the order fetched.
   *  An empty array is a retrieval run that fetched nothing — a different fact
   *  from a `reason` turn, which has no receipts at all. */
  receipts?: readonly SourceReceipt[];
}

/** What a probe found. Zero-token where the transport allows it. */
export interface ProbeResult {
  ok: boolean;
  /** Free-text, already written for a human, naming the remedy where there is
   *  one. Shown by a diagnostics surface; logged by the router on descent. */
  detail: string;
  /** The reason, in the trail's own vocabulary, so a descent record and a probe
   *  report cannot disagree about what went wrong. */
  why?: RerouteStep["why"];
  /** Version string where the transport reports one. */
  version?: string;
  /** Did answering this cost anything? A probe that cannot be free says so
   *  rather than pretending — the registry's availability-probe technique. */
  freeToRun: boolean;
}

/** The contract every adapter implements. Two functions, exactly as the
 *  registry's agent-cli-transport golden path specifies: `probe()` and one
 *  `run`-shaped call, both returning normalised results rather than raw
 *  envelopes. */
export interface TextProvider {
  readonly id: TextProviderId;
  readonly capabilities: readonly TextCapability[];
  readonly transport: TextTransport;
  /**
   * CAN THIS PROVIDER CONSTRAIN ITS OWN OUTPUT TO A SCHEMA?
   *
   * DATED DATA, NOT A BAKED CONSTANT. The registry's dated-capability-matrix
   * technique is emphatic about this and it is right: these are properties of a
   * vendor version on a date, and the tools ship weekly. Each adapter states the
   * date it was verified and how, beside the flag. A flag with no date beside it
   * is folklore.
   */
  readonly enforcesSchema: boolean;
  probe(): Promise<ProbeResult>;
  reason(req: TextRequest, timeoutMs: number): Promise<TextResult>;
  /** A `retrieve` turn. Present only on an adapter whose `capabilities` says
   *  so, and reached only through router.ts::retrieve. */
  retrieve?(req: TextRequest, timeoutMs: number): Promise<TextResult>;
}
