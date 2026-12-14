# The agent door: `POST /api/mcp`

Gravitone runs an MCP server inside the Next server, at `POST /api/mcp`. An agent (Athena first) reads
the studio and launches work through it with its own CLI token. The tools call the same server ports
the studio's screens call (`serverProduce()`, `serverPart()`, `serverBoard()`, `serverLibrary()`, the
Ledger's `readPage`). Every write records the agent in the ledger as `{kind: "agent", id: <token name>}`.

- Route: `app/api/mcp/route.ts`, wrapped by `app/_server/route.ts` `route({guard: "access"})`.
- Envelope and dispatch: `app/_server/mcp/rpc.ts`. Who may call: `app/_server/mcp/principal.ts`.
- The one tool registry: `app/_server/mcp/registry.ts`. Its rows are in `app/_server/mcp/tools/{read,steer,launch,job,spend}.ts`,
  the audio studio's in `app/_server/mcp/tools/{audioStudio,audio}.ts` (see "The audio studio" below), and the
  games' in `app/_server/mcp/tools/{games,gamesWrite,gamesStage,gamesLook,gamesCheck,gamesRuns,gamesItems}.ts` (see "Games" below).
- How the registry is published: `app/_server/mcp/projection.ts`.

## The rule it holds

An agent never spends. A run or a plan launches dry. It launches live only when the receipt, recomputed
at the call, is free: `isFreeReceipt` in `@gt/domain/mcp` (no dollar, no range above $0, every unpriced
line the Claude seat). Any other live launch is filed as a spend request (`@gt/kernel/spend-requests/store`
`fileSpendRequest`). The request has its own `spend-request.requested` ledger event, written in the same
transaction, and nothing launches. The operator confirms or refuses it on the Board packet
`/board/pkt:spend:<day>`. The agent reads the verdict with `gt_spend`.

Part acts run dry for every caller (`app/(studio)/projects/[id]/_part/real.ts` arms no live act). Retrying
or re-routing a job that carries a live arm belongs to the operator. The door refuses both by name:
`retry of a live job is the operator's (Runs)`.

## Token scope

An agent reaches `/api/mcp` with its own CLI token, scope `act`, minted by the operator:

```bash
node pipeline/token.mts mint --name athena --scope act [--ttl 30d]
```

The token prints once, on stdout, after its row and its `token.mint` event commit. Put it in the agent's
`GRAVITONE_CLI_TOKEN` and send it as `Authorization: Bearer $GRAVITONE_CLI_TOKEN`. It lives 30 days by
default and 90 at most. When it runs out, mint a new one.

| scope   | read doors | act doors (non-spending writes) | money doors |
|---------|------------|---------------------------------|-------------|
| `money` | admitted   | admitted                        | admitted    |
| `act`   | admitted   | admitted                        | 403 `token-scope` |
| `read`  | admitted   | refused                         | 403 `token-scope` |

Every write behind route()'s `access` guard (a cover upload, a take save, `/api/import`) is an act door,
and a sign-in there must verify against a key set the server could confirm (no stale-JWKS grace).
`act` admits reads, dry runs, live runs whose recomputed receipt is free and spend requests. Every money
door refuses it. On `/api/mcp`, a `money` token gets the same `act` limits: the surface holds the rule,
not the scope. A `read` token can read here. Its write calls are refused in-band
(`gt_job cancel writes, and token <name> has scope read ...`, reason `token-scope`).

To see tokens, run `node pipeline/token.mts list`. To withdraw one, run
`node pipeline/token.mts revoke <id> --reason "<why>"`. A revocation is final and takes effect on the next
request. Tokens are never deleted, so the list stays an inventory.

## Who may call

| request | answer |
|---|---|
| no credential, or an expired or unknown token | 401 `unauthenticated` (route()'s guard) |
| an `Origin` header whose host is not `localhost`, `127.0.0.1` or `[::1]` | 403 `refused`, `mcp: origin <o> is not this machine` |
| a session cookie, the legacy shared secret, the dev fixture, the local owner | 403 `refused`, detail `mcp-needs-token` |
| a CLI token (`gt_...`) | admitted |

## Protocol

The server is stateless, Streamable HTTP, and hand-rolled (no SDK at runtime). Each POST carries one
JSON-RPC 2.0 message and gets an `application/json` answer. There are no sessions and no SSE. A `GET` gets
Next's 405, which an MCP client reads as "no stream offered".

| method | answer |
|---|---|
| `initialize` | `protocolVersion`: the client's if it is `2025-11-25`, `2025-06-18` or `2025-03-26`, else `2025-11-25`; `capabilities: {tools: {listChanged: false}}`; `serverInfo: {name: "gravitone", version}`; `instructions` |
| `notifications/*`, or any message with no `id` | 202, no body |
| `ping` | `{}` |
| `tools/list` | every tool of the projection, in one page |
| `tools/call` | the tool result |

Errors come back on two channels:

- **The message is wrong:** JSON-RPC errors. `-32700`: the body is not JSON. `-32600`: not a request, or a
  batch (`batch requests are not supported`). `-32601`: unknown method. `-32602`: params the envelope
  refuses, an unknown tool, or an unknown op (the error names the known ones).
- **The work is wrong:** a tool result with `isError: true` and
  `structuredContent: {code, detail, reason?, fresh?}`. This covers args an op's own zod door refuses
  (`invalid`), a stale receipt (`stale`, with `fresh`), a conflict, a refusal and a missing thing.

A successful result is `{content: [{type: "text", text: <JSON>}], structuredContent: <the value>}`. Where a
screen shows the thing, the value carries `view`, a deep-link path: `/projects/<id>`,
`/projects/<id>/<part>`, `/projects/runs?job=<id>`, `/board/<packet>`, `/library?sel=<id>` or
`/ledger?ev=<seq>`. A cut listing says `truncated: true` and gives `next` (an `offset`, a ledger
`cursor`, or an `after` seq).

## Projections

`GRAVITONE_MCP_PROJECTION` is read once when the server starts. It is server-only.

- `family` (default): eleven tools, `gt_read`, `gt_launch`, `gt_job`, `gt_spend`, `gt_songlab`, `gt_release`, `gt_canvas`, `gt_games`, `gt_trees`, `gt_mix` and `gt_edit`. Each takes
  `{op, ...args}`. Its `inputSchema` is a JSON-Schema `oneOf` over its ops, discriminated by `op`. Its
  annotations are the most severe of its ops'.
- `operation`: one tool per op, `gt_<family>_<op>`.

A family tool's description is its lead plus its op names, and it must stay within 240 characters. The read
and launch leads were cut short for the audio ops: a new op in either family needs a shorter lead or a
shorter name.

Both projections resolve to the same registry row and run the same handler with the same args. The
results and the ledger events are identical.

## Ops

| family | op | args | writes |
|---|---|---|---|
| read | `projects` | - | |
| read | `plan` | `id` | |
| read | `jobs` | `project?`, `state?`, `offset?`, `limit<=100` | |
| read | `holds` | - | |
| read | `packets` | `state?` (open, committed, returned), `limit<=100` | |
| read | `packet` | `id` | |
| read | `library` | `kind?`, `q?`, `sort?`, `offset?`, `limit<=50` | |
| read | `library_item` | `id` | |
| read | `ledger` | `q?`, `actor?` (operator, agent, machine), `type?`, `project?`, `from?`, `to?` (YYYY-MM-DD), `cursor?`, `limit<=200` | |
| read | `events_after` | `after` (seq), `limit<=200` | |
| read | `composer_choices`, `compose_choices` | - | |
| read | `steer` | `sentence`, `shape?`, `length_s?` | |
| read | `audio_inbox` | `session?`, `after?` (seq), `waitS?` (0..25): a long-poll | |
| read | `audio_guide` | - | |
| read | `audio_palette` | `mood?`, `use?`, `energy?`, `limit?` | |
| read | `audio_compile` | `intent` | |
| read | `intent_steer` | `intent`, `complaints` (1..6) | |
| launch | `composer_receipt` | `input` (composer estimate), `mode?` | |
| launch | `composer_run` | `input`, `mode?`, `token?`, `ceilingUsd?` | yes |
| launch | `compose` | the Compose input (`recipe`, `title?`, `styleId?`, `takeId?`, `topic?`, `units?`) | yes |
| launch | `set_part` | `id`, `rev`, `partId`, `patch` | yes |
| launch | `rename` | `id`, `rev`, `title` | yes |
| launch | `plan_receipt` | `id`, `mode?` | |
| launch | `plan_launch` | `id`, `rev`, `mode?`, `token?`, `ceilingUsd?` | yes |
| launch | `discard` | `id`, `rev` | yes |
| launch | `part_receipt` | `projectId`, `key`, `act`, `target?` | |
| launch | `part_act` | `projectId`, `key`, `act`, `target?`, `token` | yes |
| launch | `audio_turn` | `session`, `turn`, `check?` | yes |
| launch | `audio_render` | `spec` (a ScoreSpec), `allowFallback?` | yes |
| launch | `audio_mix` | `takeId`, `tracks` (by track id: `gainDb?`, `pan?`, `muted?`, `solo?`, `enters?`) | yes |
| launch | `audio_rewrite` | `takeId`, `track`, `notes?` or `pattern?` | yes |
| launch | `audio_audition` | `instrumentId` | yes |
| job | `status`, `reroute_options` | `jobId` | |
| job | `pause`, `resume`, `retry`, `cancel` | `jobId` | yes |
| job | `move` | `jobId`, `dir` (earlier, later) | yes |
| job | `reroute` | `jobId`, `option`, `token?` | yes |
| job | `ack_lane` | `lane` | yes |
| job | `release_read` | `id?` (`rel-` + 12 hex) or `session?` | |
| job | `release_propose` | `id`, `version`, `proposals` (1..40 `{path, value, source}`), `turnId?` | yes |
| spend | `list` | `state?`, `day?`, `limit<=100` (this token's own requests) | |
| spend | `get` | `id` (`sr_` + 12 hex; any state, with reasons, note, jobIds, failure) | |
| edit | `part` | `projectId`, `key` (the part's view: rev, verdict, data, `ops`, `history`) | |
| edit | `part_op` | `projectId`, `key`, `baseRev`, `edit` (one editor op, the Server Actions' `PartOp` door) | yes |
| edit | `part_undo` | `projectId`, `key`, `baseRev` | yes |
| edit | `credentials` | `projectId`, `key` (a cut: `digest`, `credentials` per segment, each export's digest) | |

How the `edit` family writes (tiger S2): an op lands on the part's log at `baseRev` under the token's name
(`by` = the token's name, the ledger's actor `agent`), and shows on the part's trail beside the operator's
ops and the jobs' landings. A stale `baseRev` answers `{kind: "conflict", rev, part}` and writes nothing.
`part_undo` reverts the newest op still in effect only when this token made it; a person's op is refused
in the kernel's words (`<label> is operator's; athena undoes only its own op`). The operator's ⌫ reverts
an agent's op like any other. No edit op launches or spends; a part's acts stay `part_receipt` and `part_act`.
The arg is `edit`, not `op`, because a family tool's `op` names the door's op.

`credentials` (tiger L1) is the cut's credentials as the lane under the Cut monitor draws them: per
segment what made it (provider, model, dry or live, usd, job), which cards its figures cite with their
standing now, and the decisions behind it (ops by operator and agent, Board culls, accepts over the gate
with their waivers by name); then `synthetic`, figures sourced n/m and stand-ins. The export stores the
same document as a JSON blob beside its mp4 (`cut.exports[].credentials {blob, digest}`). An unmeasured
check is `unmeasured`, never a pass. It lives in `edit` because `gt_read`'s description is at its cap.

How `composer_run` and `plan_launch` decide:

- The receipt is recomputed for the requested `mode`. A `token` is optional. If the agent sends one that
  no longer matches, the call answers `stale` with the fresh receipt.
- `plan_launch` also answers `stale` when the plan's revision has moved past `rev`.
- `mode: "dry"`: the run or plan launches dry, as the agent.
- `mode: "live"` with a free receipt: it launches live, as the agent, on that receipt's token.
- `mode: "live"` otherwise: `{kind: "spend-requested", requestId, day, receipt, view: "/board/pkt:spend:<day>"}`,
  and nothing launches.
- In a process started with `GRAVITONE_DRY_ONLY=1`, a live receipt cannot be read at all, so the call is
  refused in-band.

What the kernel refuses an agent, in the kernel's own words: a retry of a failed or interrupted job
(`only an operator retries ...`), a re-route that requeues a failed or interrupted job, and the
acknowledgement of a held lane.

## The audio studio

The studio at `/audio?s=studio` is a conversation between a person and an outside agent: Claude Code's
`/studio-agent` skill (`.claude/skills/studio-agent/SKILL.md`). The person's dock message is an `audio.say`
ledger event. The agent's answer is an `audio.turn` event. Both name the subject `{kind: "studio-session",
id: <session>}` on lane `audio`, and both are read through the one studio event door
(`@gt/domain/audio.studio.events` `parseStudioEvent`).

- `audio_inbox` is a long-poll. It holds the call up to `waitS` seconds (at most 25) and checks the ledger every
  500 ms until a message newer than `after` exists. With no `after`, it answers the messages no agent turn has
  followed yet. Its answer holds `messages` (`{session, seq, at, turn, pressed?}`, where `pressed` is the agent
  action the person pressed), `sessions` (`{id, title, lastSeq, waiting}`), one conversation's `state`
  (`latestAgentTurn`, `takeId`, `score`, `stems`, `nextSeq`, and the Suno advisor's `takes` and `taste`, below)
  and `next`, the `after` for the next call. It writes nothing.
- Presence is the token's `lastUsedAt`, which every call stamps (at most once a minute). The dock says
  "listening" while the act token named `studio-agent` (`GRAVITONE_STUDIO_AGENT_TOKEN_NAME`) was used within 90 s.
- `audio_guide` is the vocabulary a turn may use. It is derived from the registry that the turn door and the
  score engine read: every piece kind and action kind with its JSON Schema, the roles and caps, the door's
  cross-piece rules, the ScoreSpec schema and a worked example, and the instrument catalog with the roles each
  instrument fits (`audio.roles.json`). Nothing in it is written beside the registry.
- `audio_turn` holds an agent turn to the door and appends it once under its id. It fills `v`, `from`, `at`,
  `seq` and `id` when the agent leaves them out; a retry under the same id is filled from the held turn, so it
  appends nothing twice. Other content under a used id is a `conflict`. A user turn is refused. A conversation
  with no message yet is `not-found`. The answer is `{seq, turnId, dropped, shown, proposed, appended}`:
  `dropped` names each piece the door could not show and why. `check: true` judges the turn and appends nothing.
- `audio_render`, `audio_mix`, `audio_rewrite` and `audio_audition` run the local band on this machine for $0
  (`lib/sound/localScore.ts`, `lib/sound/localScoreVerbs.ts`). Each files a new take; a mix or a rewrite is the
  parent take's child. The first three answer `{takeId, title, mixHref, bpm, key, sections, stems, lufs,
  durationS, triageFlagged, reusedIds, renderedIds}`. Each stem is `{id, role, href, instrument, source,
  fallback, levelDb, pan, enters?, reused}`. `audio_audition` answers `{href, source, fallback}`.
- Stems are pre-fader. A stem file is the track before its level and pan, so a turn's stems row carries the
  `levelDb` and `pan` the verb answered, and the page then plays what the mix holds.
- A missing sample folder or plugin is refused by name unless `allowFallback: true`. A take made with stand-ins
  passes that consent to its remixes. A stand-in stem says `fallback: true`, and the answer says so in words.
- `audio_mix` clamps nothing. A level outside -24..12 dB or a pan outside -1..1 is refused in words, and
  nothing is remixed.
- `audio_palette`, `audio_compile` and `intent_steer` were ported from hackathon entry e4. `intent_steer` is e4's
  `audio_steer`, renamed because `read.steer` is the composer's sentence compile. A palette instrument's
  `previewFile` is a file under `GRAVITONE_SAMPLE_ROOTS` for the operator's own player. It is not an href.

A presented CLI token is judged before the dev fixture (`lib/apiAuth.ts` `resolvePrincipal`), so an agent can
drive the studio on a `NEXT_PUBLIC_DEV_AUTH=1` dev server too: the browser is the dev owner, the agent is its token.

### The Suno advisor (spark suno-advisor)

The agent can also write prompts the person generates on suno.com by hand. The studio never drives
suno.com and never fetches audio from Suno: the person pastes the prompt and, when they choose, uploads the
mp3 they downloaded. The skill's "Suno advisor mode" is the agent's side.

- Two piece kinds (schemas in `audio_guide`, `@gt/domain/audio.studio`). `suno_prompt` is a prompt card:
  `promptId`, `parent?`, `name?`, `style` (1..1000), `lyrics?` (..5000, line breaks kept), `exclude?` (..1000),
  `instrumental`, `model` (`v6`, `v6-wild` or `v6-mini`), `settings` (`weirdness`, `styleInfluence`, `variety`,
  integers 0..100), `changes?` (`{field, was?, now, why}`, at most 8) and `because?`. A field past its cap is
  refused, not cut. The door refuses a card whose `parent` is its own `promptId` and a card with `changes`
  but no `parent`. `taste` proposes 1..8 rows `{id, line (..120), lean: "like" | "dislike"}` with unique lines.
  A `track` may carry `answers: {promptId, as: "sketch" | "suno", clip?: "a" | "b"}`.
- Two user-turn fields, dropped (and named in `dropped`) from an agent turn. `verdict` is
  `{promptId, clip: "a" | "b" | "both", keep?, off?}`, where `off` lists any of `tempo`, `energy`, `vocals`,
  `instruments`, `structure`, `mix`, `mood` or `lyrics`. `takeId` is a take the person uploaded through
  `POST /audio/studio/take`.
- `audio_inbox` `state.takes` maps each `takeId` the conversation's user turns name to its facts:
  `{takeId, name, durationS, href, promptId?, clip?, measured: {bpm?, bpmAlt?, key?, keyStrength?, lufs?,
  truePeakDb?, lra?}, listened?, listenUsd?}`. `measured` comes from this server, for $0. `listened` is a
  Gemini audio model's read (`{model, at, standIn?, genre, mood, bpm?, key?, vocals, instruments, sections}`).
  It exists only when the person pressed Listen, and the page marks it unconfirmed. `standIn: true` marks a
  dry run that heard nothing. `listenUsd` is the quoted price of a listen; with no price row it is omitted and
  Listen refuses. `state.taste` holds the confirmed taste lines `{line, lean, since}`, folded from
  `audio.taste` events (subject `{kind: "studio-taste", id: "owner"}`, lane `audio`; the last keep or drop
  of a line wins). `takesNote` and `tasteNote` say what could not be read.
- The agent writes no taste and runs no listen. Keep, drop and Listen are the person's Server Actions
  (`app/(studio)/audio/studio/_live/sunoActs.ts`). A listen is a priced `suno-listen` text turn
  (`lib/sound/suno/listen.ts`) with a kernel receipt, and `GRAVITONE_DRY_ONLY=1` makes it a stand-in.

### Releases (spark studio-to-release)

The studio has three stages: make, package and release (`stage=` and `r=` in the studio URL). The operator's
"Release this" on a studio track keeps the take and creates a release in one act. The agent cannot keep, release
or schedule. It reads the release and PROPOSES field values, and each proposal waits on the field until the
operator accepts or dismisses it. The ops live in `app/_server/mcp/tools/release.ts` and go through the one
release store (`lib/release/store.ts`), which writes the kernel's `releases` table.

- **The `release` family.** The `read` and `launch` family descriptions are at 238 and 240 of the 240-character
  cap, so the release ops have their own family, as the song lab does: `gt_release {op: "release_read", ...}`, or
  `gt_release_release_read` in the operation projection.
- `release_read` takes `id` (one release) or `session` (that conversation's releases). With neither, it
  answers the newest 10. Each release comes back as `{id, version, sessionId, kind, release, problems, blocks,
  warns, pending, empty, draftFrom, card, view}`:
  - `problems` are the release's live problems (`releaseProblems`). Each carries its `rule` in the store's
    words (`PROBLEM_TEXT`).
  - `pending` is the proposals nobody has decided yet.
  - `empty` lists the proposal paths whose field is null, blank or an empty list.
  - `draftFrom` is what the conversation knows: its Suno prompt cards (`prompts`, the newest 8, each with the
    `turnId` that showed it), the prompts the person kept (`keptPrompts`, from verdicts with `keep: true`), and
    the facts of the release's takes and of the takes the person uploaded (`takes`, with `takesNote` when they
    could not be read).
  - `card` is the `release` piece for the pre-flight review. `view` is the release's package stage.
  - `next` says what the agent may do next. With no release, `said` says the operator makes one.
- `release_propose` sends `{id, version, proposals: [{path, value, source}], turnId?}` against the version
  `release_read` gave. A `path` is a release field (`title`, `version`, `artist`, `label`, `releaseDate`,
  `language`, `genre.primary`, `genre.secondary`, `upc`, `sleevePrompt`) or a track's field,
  `track:<n>.<field>` with n counted from 1 (`title`, `version`, `isrc`, `explicit`, `lyrics`,
  `songwriters`, `credits`, `ai`, `rights`). Any other path is refused at the op's door. `source` says
  where the value came from.
  - Each value is applied to the release and the whole release is re-read through the release door
    (`applyProposal`). A value the door refuses refuses the whole call with the door's sentence, and nothing is
    written.
  - A stale `version` writes nothing and is answered in-band: `{stale: true, written: 0, version}` and a
    sentence that says to read again.
  - Otherwise the answer is `{stale: false, written, version, pending}`. The proposals wait on the operator's
    accept or dismiss. It needs the `act` scope, and it spends nothing.
- **The `release` piece** is the pre-flight review card: `{id, kind: "release", releaseId, title, releaseKind
  ("single" | "ep" | "album"), blocks, warns, status ("draft" | "ready" | "scheduled" | "published"), pending}`,
  with whole counts. It belongs to its own answer and does not carry into later cards. The card shows the
  title, the kind, the status and the counts, and opens the release's package stage in the same conversation.
  The agent posts it with `audio_turn`; there is no review op.

## Tests

- `tests/next-server/mcp-audio.test.ts`: every audio op through the JSON-RPC layer over an in-memory kernel, with
  the engine faked at its module seam. It covers the long-poll (a message filed during the wait, `waitS: 0` at
  once), `audio_turn` (a user turn refused, dropped pieces reported, a retry appended once) and a guide that
  lists every kind in the registry. `tests/next-server/audio-preview.test.ts` covers the palette's previews.
  `tests/next-server/suno-listen.test.ts` covers the listener (quote, unpriced refusal, dry stand-in, a valid and
  an invalid read from a fake provider, the receipt, the inline audio part, the CRLF prompt), and
  `tests/next-server/studio-taste.test.ts` covers the taste writes.
- `tests/next-server/mcp-release.test.ts`: both release ops through the JSON-RPC layer, with the release store
  faked at its module seam (compare-and-swap and the real release door). It covers the read (problems with their
  rule, empty fields, prompts and kept prompts from the conversation, a card the studio door shows as is), a read
  token refused, a stale version answered in-band, a door-refused value refused with the door's sentence, and a
  path no proposal may set.
- `tests/next-server/mcp-registry.test.ts`: the registry's rules and both projections.
- `tests/next-server/mcp-door.test.ts`: the envelope, who may call, scope, the live rule (with seeded
  receipts at the handler seam), the job refusals, cancel's ledger actor, and byte-identical results
  across projections.
- `tests/golden-path/mcp-conformance.probe.spec.ts`: the official SDK client (`@modelcontextprotocol/sdk`
  1.32.2, a devDependency imported only there) completes initialize, lists the tools and calls
  `gt_read projects`. It reaches the route's own `POST` through a fetch shim that answers any other
  method 405.

## A production's mix (spark audio-control)

A /scout production's sound on the agent door: `gt_mix`, or `gt_mix_<op>` in the operation projection. The ops are the
lib functions the mix lane's Server Actions call (`lib/producers/productionMix.ts`: `resolveMixPlan`, `sfxCandidates`,
`writeMix`, `placeSfx`, `requestRemix`) with the token's actor, so an agent's write is one `production.mix` event, held to
the bounds of `MIX_LIMITS` (`@gt/domain/production.mix`), exactly as the operator's is. Nothing here spends: a remix is
local ffmpeg, $0, and it lands as a cut waiting for the operator's Board verdict, superseding the cut that waited there.
The CLI twin is `node pipeline/production-mix.mts` (`read`, `set --json`, `place`, `remix [--confirm]`, as the operator
`cli`; the store from `--store` or `GRAVITONE_STORE_PATH`).

| Family | Op | Args | Writes |
| --- | --- | --- | --- |
| mix | `read` | `productionId` | |
| mix | `set` | `productionId`, `clips?`, `reset?`, `remove?`, `bus?`, `resetBus?` (the `MixPatch`) | yes |
| mix | `place` | `productionId`, `takeId`, `startS`, `gainDb?`, `pan?`, `preset?` | yes |
| mix | `remix` | `productionId`, `token?`, `mode?` (default `live`) | yes |

- `read` answers `{ plan, sfx }`: every line and placed effect with its start on the cut clock (measured onset plus
  `offsetMs`), length, automatic level beside its own `gainDb`, pan, mute and preset; the bus resolved (duck, bed dB,
  loudness as LUFS and dBTP); the picture a remix re-lays, or `remixRefusal`; and the newest 40 sound-store effects.
- An omitted key is automatic (today's sound); `set` returns a key to automatic only through `reset` / `resetBus`.
- `remix` without `token` answers the receipt (`totals.usd` 0); with its token, `{ jobId, cutId, receipt }`. A stale
  token answers the fresh receipt with `stale: true`. A refusal (the stage, an assembling cut, a dry base, the live
  rule for this actor) is the door's sentence.
- Tests: `tests/next-server/mcp-mix.test.ts` (each op through the JSON-RPC layer on a temp kernel and sound store; the
  door's bounds; a remix receipt over a landed cut's picture, and a remix refused with nothing to re-lay).

## The scout canvas (spark canvas-agent)

/scout/canvas has a conversation column on the right and a composer in the bottom row. An outside agent
(`/canvas-agent`, `.claude/skills/canvas-agent/SKILL.md`) answers it over `gt_canvas`, the /audio relay
shape on the canvas's own wire (`app/(studio)/scout/canvas/_agent/kinds.ts`, zod-free):

| op | kind | what it does |
| --- | --- | --- |
| `inbox` | read, long-poll | the person's unanswered `canvas.say` turns after `after` (each with `here`, and `answer` when it is a press on a proposal), the thread, the head seq; `waitS` 0..25 |
| `view` | read | the scene projected small (`app/_server/mcp/tools/canvasView.ts`): basins, provinces, rivers with their counts, blockers, open packets, notes, goal, split, caps and refusals, productions; one place's items when `place` is given, paged |
| `guide` | read | the vocabulary and the door's JSON Schemas, derived from the wire and `_port/inputs.ts`, nothing hand-written |
| `turn` | write | one agent turn onto the current thread through the canvas turn door (`_agent/door.ts`); `check: true` files nothing |

The rule it holds:

- **The agent never writes a store.** A turn carries view ops (camera, lens, sheet, surface, street; applied once
  by the browser when the turn first arrives) and proposals. A proposal is `{id, verb, input, why}`, where `verb`
  is a CanvasPort write and `input` parses through the SAME zod door the screen's Server Action uses
  (`_port/inputs.ts` `PORT_INPUTS`). Accepting it runs the screen's own act, and the press is relayed back as a
  user turn with `answer`. Nothing lets an agent accept its own proposal.
- **Every id resolves against the live scene** before a turn is filed: places (`_agent/place.ts`), node ids, pause
  refs (a river's group), slots, productions, note and core ids (`_agent/resolve.ts`). A miss is cut and named in
  `dropped`; a turn left with no pieces is refused (registry prompt-safety/model-output-as-untrusted).
- **Tally rows are the server's**, counted from the scene (`_agent/tally.ts`); rows an agent sends are replaced and
  named in `dropped`.
- **Spend stays the person's press**: `audio {verb:"run"}` is filed like any proposal and launches nothing.

Ledger: `canvas.say` / `canvas.turn` / `canvas.thread` on lane `scout`, subject `{kind: "canvas-thread", id}`,
keyed `canvas-say:<turn id>` and so on, appended once. One rolling thread: the newest `canvas.thread` names the
current one, and a new thread is the person's act. Presence is the act token named `canvas-agent`
(`GRAVITONE_CANVAS_AGENT_TOKEN_NAME`), used in the last 90 s.

Parity: `CANVAS_UI_OPS` names, for every canvas keymap binding and every keyless control, its view op, proposal
verb, read op or the reason it has none. `tests/next-server/canvas-parity.test.ts` fails when a binding, a port
write or a view op is added without its row. Tests: `tests/next-server/canvas-door.test.ts` (the door over the
fixture scene), `tests/next-server/mcp-canvas.test.ts` (both projections, the long-poll, dropped ids, a spend
proposal that launches nothing).

## The song lab (spark yue2-song-lab)

The song lab runs YuE2-3B (open weights) on this machine's card in WSL, for $0. Its six ops are their own
family, `gt_songlab`, because the read and launch tools' descriptions are at the 240-character limit. In the
operation projection they are `gt_songlab_launch`, `gt_songlab_takes`, `gt_songlab_queue_pairs`,
`gt_songlab_post`, `gt_songlab_draw`, `gt_songlab_inbox` and `gt_songlab_turn`. The family projection therefore publishes five
tools. The `gt_songlab` description is 163 of 240 characters.

| family | op | args | writes |
|---|---|---|---|
| songlab | `launch` | `style`, `lyrics`, `seeds?` (1..16), `cot?`, `cfg?`, `adapter?`, `adapterStrength?` | yes |
| songlab | `takes` | `limit?` (1..200, default 50) | |
| songlab | `queue_pairs` | `source` (`post-variant`, `best-of-n`, `across-conditions`), `limit?` (1..20, default 4) | yes |
| songlab | `post` | `takeId`, `stages` (in order: `stems`, `debuzz`, `master`), `referenceTakeId?` | yes |
| songlab | `draw` | `field?` (`main` or `post:<takeId>`), `rules?` (`only`, `exclude`, `seed-by`, `size`) | yes |
| songlab | `inbox` | `session?`, `after?` (the last answer's `next`), `waitS?` (0..25) | |
| songlab | `turn` | `session`, `turnId?`, `answers?`, `line`, `ran?`, `learned?`, `proposals?` (0..3), `check?` | yes |

- `launch` enqueues one `yue2-render` job on `gpu.local` and answers `{jobId, receipt, view}`. The receipt is
  $0. An absent `cot`, `cfg` or `seeds` is the measured recipe (`YUE2_RECIPE`: cot `off`, cfg 1.5, seeds 1..8).
  The worker renders one take per seed and then hands every take the batch filed to one `yue2-score` job.
  Each take is filed with `origin: "agent"`.
- `takes` lists the newest YuE2 takes, newest first. Each row is `{takeId, title, href, createdAt, parentId?,
  facts, scores?, gated?}`. `facts` holds the condition, style, lyrics digest, length, rights and lineage; the
  lyrics themselves are left out. `scores` is the newest scorer's row (`wer`, `werSd`, `per`, `songEval`,
  `aesthetics`, `buzzIdx`, `transcript`); a metric that was not computed is absent, and an unscored take has
  no `scores`. `gated` is `wer <= gate.max`. The answer also carries `rights`, the CC BY-NC 4.0 line that
  every YuE2 take carries. The rights policy is warn-only: it is shown, and nothing is blocked.
- `queue_pairs` queues blind pairs of one source for the owner (`lib/yue2/ab.ts`). It then enqueues one
  `yue2-post` ab-window job per arm, which cuts a 25 s loudness-matched window from the first vocal onset into
  `<sound store>/yue2-ab/<pairId>-<arm>.flac`. The answer is `{pairs: [{pairId, jobIds}]}`. It never says which
  take plays as A.
- `post` enqueues one `yue2-post` chain job. The chain files a new take whose parent is the source, with the
  source's facts and a lineage of `{sourceTakeId, postStages, referenceTakeId?}`, and then hands it to scoring.
  `master` with a `referenceTakeId` matches that reference (Matchering), then limits to -14 LUFS / -1 dBTP. A
  reference is uploaded by the person through `POST /audio/songlab/reference`.
- There is no vote op. A blind pair's verdict is the owner's, recorded through the song lab's Server Action
  (`app/(studio)/audio/_songlab/acts.ts` `voteAb`).
- A WSL that is down, a missing venv or a script's own refusal fails the job's step with the engine's
  sentence verbatim (`gt_job status`). No take is filed for a render that did not happen.
- Tests: `tests/next-server/yue2-mcp.test.ts` (the family, no vote, keep or drop tool, each op through the
  JSON-RPC layer), `tests/next-server/yue2-producers.test.ts` (the three producers over a faked WSL door),
  `tests/next-server/yue2-lab-relay.test.ts` (say, turn, inbox long-poll, the compose read isolated) and
  `tests/next-server/yue2-proposals.test.ts` (keep and drop over faked acts).

### The lab's agent relay (S2)

The song lab tab has its own conversation with the outside agent (`/studio-agent`, song-lab mode), built on
the compose studio's relay but on its OWN event types, so a lab message never appears in the compose
conversation list (the compose page reads `audio.say`/`audio.turn` by type with no subject filter). Code:
`lib/yue2/labRelay.ts` and `lib/yue2/proposals.ts`; doors: `@gt/domain/audio.yue2.lab.schema`.

- The owner's one-line direction is an `audio.lab.say` event (subject `songlab-session`, lane `audio`, key
  `audio-lab-say:<turnId>`), filed by the Server Action `labSay`. A turn id is `u-<time36>-<4>`; a direction
  without a session opens one (`lab-<4>-<yyyymmdd>`).
- `inbox` long-polls like `audio_inbox`: up to `waitS` seconds, every 500 ms, for directions newer than
  `after`; with no `after`, the unanswered ones. A turn whose `answers` names a direction answers it and
  every earlier direction of its session; a turn without `answers` (opened after background work) answers
  nothing. The answer is `{says, next, session?, proposals, draws | drawsNote, view}`: `proposals` are the
  session's newest three turns' proposals with `state` `kept` or `dropped` once the owner decided, and
  `draws` are the knockout draws' newest versions (`drawId`, `version`, `field`, `size`, `entrants`,
  `rules`), which a `rule` proposal names. Pass `next` back as `after`.
- `turn` files one `audio.lab.turn` (key `audio-lab-turn:<turnId>`): `line` (one line), `ran` and
  `learned` (up to 6 each), and up to 3 proposals from the closed set `rule` (`{drawId, rules}`), `launch`
  (`{style, lyrics, seeds, cot, cfg?, adapter?, adapterStrength?}`) or `post` (`{takeIds, stages,
  referenceTakeId?}`), each with `id`, `label` and `why`. The door fills `turnId` and `at` when they are left
  out. A bad envelope refuses the whole turn; a bad proposal (or one whose `id` another turn already holds)
  is dropped and named in `dropped`. A session with no direction refuses the turn. A retry under the same
  `turnId` appends nothing twice; other content under it is a conflict. `check: true` appends nothing.
- There is no keep, drop or vote op. The owner keeps or removes a proposal through the Server Actions
  `keepLabProposal` / `dropLabProposal`. A keep runs the act first (`launch` -> one `yue2-render` job,
  `post` -> one `yue2-post` chain per take, `rule` -> a new draw version) and then files `audio.lab.keep`
  (key `audio-lab-keep:<proposalId>`) with `started`: the job id, the post jobs as a range
  (`job:yue2-post:lab-<id>-1..<n>`) or `draw:<drawId>:v<version>`. A refused act files nothing and its
  refusal is returned verbatim. A second keep is a conflict; a kept proposal cannot be removed, and a removed
  one cannot be kept. A keep's jobs have ids derived from the proposal, so a keep retried after a failure
  part-way does not enqueue a job twice.

## Games (spark games)

A decision-story game is a folder, `<GAMES_STORE_DIR or foundry-out/games>/<slug>/game.json`: a directed graph of
screens with declared flags (`@gt/domain/game`, the door `@gt/domain/game.schema`, the store `lib/games/store.ts`).
An outside agent sets it up and drives it: Claude Code's `/game-agent` skill (`.claude/skills/game-agent/SKILL.md`)
over the `games` family, its own because the read and launch descriptions are full. In the operation projection
the ops are `gt_games_<op>`.

| family | op | args | writes |
|---|---|---|---|
| games | `inbox` | `slug?`, `after?` (the last answer's `next`), `waitS?` (0..25) | |
| games | `turn` | `slug`, `text`, `replyTo?`, `turnId?`, `screens?`, `proposalId?`, `receiptId?`, `check?` | yes |
| games | `list` | `limit?` (1..200, default 50) | |
| games | `read` | `slug`, `screens?` (ids, at most 50), `offset?`, `limit?` (1..500), `shell?` (`guide`, or a held shell's id) | |
| games | `create` | `slug`, `title`, `template?` (`detective`, `relationships`, `dating`, `classic`) | yes |
| games | `nominate` | `slug`, `conceptId`, `why` (..600), `replyTo?` | yes |
| games | `write_concepts` | `slug`, `concepts` (exactly 3) | yes |
| games | `write` | `slug`, `screens?` (1..200, by id), `flags?`, `roles?`, `locations?` (each a whole list), `tests?` (1..64, by id), `start?`, `mechanics?` (whole; `null`: none), `world?` (`{tone, limits}`; `null`: none) | yes |
| games | `remove_screens` | `slug`, `ids` (1..50) | yes (destructive) |
| games | `propose_branches` | `slug`, `from`, `options` (3 lists of 1..12 screens) | yes |
| games | `ask_art` | `slug`, `scope` (`cast`, `locations`, `screens` with `screenIds?`, or `portraits` with `roleIds?`, `poses?`) | yes |
| games | `ask_lines` | `slug`, `scope` (`uncovered` with `screenIds?`, or `line` with `screenId`, `lineId`) | yes |
| games | `voice_search` | `search?`, `gender?`, `age?`, `accent?`, `useCase?`, `descriptive?`, `language?`, `limit?`, `page?` | yes (what it answered) |
| games | `cast_propose` | `slug`, `roleId` (or `narrator`), `brief`, `lines?` (3..5), `candidates` (4..10 with the kept ones), `replying?` | yes |
| games | `cast_read` | `slug`, `roleId`, `slateId?` | |
| games | `look_propose` | `slug`, `kind` (`hud`, `art` or `shell`), `items` (exactly 3), `replying?` (a say's turnId), `expectUpdatedAt?` | yes |
| games | `check` | `slug`, `maxStates?` (1..2,000,000, default 1,000,000), `endingPicks?` (each ending with the picks that reach it) | |
| games | `stage` | `slug`, `screens?` (1..200: `id`, `enter?`, `motion?`, `mood?`, `weather?`, `music?`, `sfx?`, `lines?` of `id`, `pose?`, `beat?`, `sfx?`), `locations?` (`id`, `music?`, `weather?`) | yes |
| games | `joins` | `slug`, `from?`, `limit?` (1..25, default 10), `screenIds?`: screens differently worded choices enter whose lines never vary, with the notes standing on each way | |
| games | `note` | `slug`, `screenId`, `way` (`s-21/lie`; `:fail` for a check's fail), `verdict` (`fits`, `misses`), `quote` (the game's own words), `reason` (<= 140) | yes |
| games | `runs` | `slug`, `trials?` (`true`: the trial reports instead), `limit?` (1..100; default 20 runs, 10 trials) | |

- **The relay** (`lib/games/relay.ts`, after the song lab's). The owner's words are a `games.say` (key
  `games-say:<turnId>`), the agent's answer a `games.turn` (key `games-turn:<turnId>`), both on the subject
  `{kind: "game", id: <slug>}` and lane `image`: the event lane is the Floor's closed media vocabulary (image,
  article, audio, video), and a game's pictures are most of its work. A say is filed once under its turn id (a
  retry appends nothing; other words under the id are a conflict). `inbox` long-polls like the song lab's: with
  no `after`, the says no turn answered; a turn whose `replyTo` names a say answers it and every earlier say of
  its game. `turn` reads the envelope whole through `parseGameTurn` (a bad one files nothing), fills `turnId`
  and `at`, refuses a `replyTo` the game never heard, and refuses a game that does not exist.
- **Every write answers the validator's findings** (`@gt/domain/gameValidate`): `{slug, stage, findings, view}`
  plus what it wrote. A graph that parses but cannot be played is written and named, never refused.
- **`read` is compact by default.** A 300-screen game is large, so it answers an `outline` (per screen: `act`, `locationId`, `to`,
  `ending`, the flags it `reads` and `writes`, `lines`, `staging`, `picture`: picked, drawn or none), paged by
  `offset`/`limit` (`truncated` and `next` past the page), and no full screens. With `screens` (ids) it answers
  those alone, as `write` takes them back: no prompts and no takes, but `pictures` (the picked one's address, for a GET with
  the same token) and `recorded` (`<screen>/<line>` with a take).
  The compact answer also names the `tracks` staging may play, the saved walks (`tests`) and the `retired` screen ids. A shell in
  `look` comes without its `css`. With `shell`, `read` answers that alone: `{slug, guide}`, or `{slug, shell, picked}`.
- **The owner's acts are not ops.** Picking a concept, keeping a branch proposal, picking a picture and
  confirming a receipt have no op in either projection (`tests/next-server/games-mcp.test.ts`).
  - The pick: `write_concepts` refuses a concept with `picked`, and refuses to rewrite the concepts once one is
    picked; `write` (every key of it, mechanics and world too) and `propose_branches` refuse until one is, and say so
    ("every write but write_concepts waits on the pick"). The pick is a button on the concepts step
    (`pickConceptAction`, `lib/games/acts.ts` `pickConcept`).
  - **`nominate`** (spark crossfire WP6) is the agent's half: one `games.turn` naming the concept it would build and
    why (`I nominate concept <id>, "<title>", for your pick: ...`), which the concepts step shows in its thread beside
    the pick buttons. It writes nothing on the game, refuses a concept the game lacks (`not-found`) and a game already
    picked (`refused`), and answers `{slug, turnId, nominated, picked: false, view}`. Why not a pick op: picking is one
    of the owner's decisions the door never takes (as keeping a branch, picking a picture, a voice or a look), held by
    the test above. A headless authoring run (a fixture, a CI build) has no owner: there the operator is the owner, and
    the pick belongs on an operator CLI under the operator's own actor, not on an agent token (not built yet).
- **`create`'s `template`** switches a `MECHANIC_TEMPLATES` preset's mechanics on as the game is made, through the
  same `setMechanics` the New-game form calls (kept as the agent's `create` on the history row). Mechanics wait on no
  concept, so this is the one way to set them before the pick; it answers `template` and the `mechanics` switched on.
- **The item shapes are published.** `write`'s `screens`, `flags`, `roles`, `locations`, `tests`, `mechanics`, `world`
  and `write_concepts`' `concepts` carry their JSON Schema in tools/list (`app/_server/mcp/tools/gamesItems.ts`),
  derived from the game door with zod's `toJSONSchema` (input side) and attached as metadata: the parse is still the
  door's. A condition is one described node (no `$ref`: a family tool's `oneOf` would resolve it against the wrong
  root), and the studio's fields (`./gamesFields.ts` `studio`) are left out. `gt_games` in the family projection is
  ~24.5 KB with them (11.7 KB without); `tests/next-server/games-mcp-authoring.test.ts` holds it under 26 KB.
  - Proposals are stored in `game.json` `proposals` without `kept`; the answer carries each option's findings as
    if it were kept. The owner keeps one or more on the page (S2).
- **What the agent may not touch.** A screen may not carry `image`; a line may not carry `takes` or `active`; a
  role may not carry `characterId`, `voiceId`, `voice` or `sheetSha`; a location may not carry `plateSha`. A write
  carries the held ones over by id. Changing the words, speaker or direction of a line that has takes, dropping
  such a line, dropping a cast role or a location with a plate, and removing the start screen or a screen with
  pictures or takes are refused by name.
- **A write is one `mutateGame`** (`lib/games/store.ts`): read, judged, merged and written under the game's lock, so
  an owner's edit or a job's landing is never written over.
- **A removed screen's id is never used again.** The store adds it to the game's `retired` in whatever write drops
  the screen, because a player's save may still name it; a screen that reuses one is refused (`invalid`), in a
  `write` and in a `propose_branches`. `retired` and `tracks` are not arguments: the store keeps the one, the owner
  adds the other.
- **`stage` sets staging alone, field by field** (`app/_server/mcp/tools/gamesStage.ts`). A field named is set, `null`
  clears it, and all else stands; `write` replaces a screen's words and graph whole. An unknown screen, line or
  location refuses the whole call. Answers `{slug, stage, moved, findings, keptForOwner?, view}`.
- **The owner's staging stands.** A field the owner set or cleared in the room is marked in `<slug>/owned.json`
  (`lib/games/owned.ts`, `@gt/domain/gameOwned`), and `lib/games/store.ts` puts it back in every write but the owner's own
  act: `write`, `stage`, a kept branch, a landing. The write is not refused; `keptForOwner` names the fields left as
  they were, and `read` lists them all as `owned`: `screen/<id>/<field>`, `line/<screen>/<line>/<field>`,
  `location/<id>/<field>`. Handing a field back is the owner's, in the room.
- **`check` searches what the validator cannot** (`app/_server/mcp/tools/gamesCheck.ts`, `@gt/domain/gameExplore`):
  every (screen, flags, spent `once` choices) a player can be in, then the saved walks. On request, never on a
  save; read-only; it yields to the event loop while it runs. Answers `{slug, search, tests, counts, readings, findings,
  cleared, updatedAt, view}`.
  - `readings` (tiger C3, `@gt/domain/gameReadings`): `redone` (`{screenId, choiceId, positions, open, picks}`: open where
    all it sets holds, at `positions` of the `open` positions it is offered), `echoes` (`{screenId, choiceId, sibling,
    positions, picks}`: the same remembered state wherever both are open), and while the search is complete `decides`
    (`<screen>/<choice>` that changes which endings stay reachable) with `weighed` (choices ever open beside another).
    Lists cut like `stuck`. Re-done and echo are also `findings` of the warning kinds `re-done` and `echo`, but for
    the ones the owner settled as written (`<slug>/settled.json`, `lib/games/settled.ts`), which carry `settled: true`.
  - `promises` (tiger L1, `@gt/domain/gamePromiseSearch`; present when the game holds any): `{id, says, kept?, state,
    met, otherwise?, picks?, at?, fails?, gap?}`, `state` one of `holds`, `broken` (with the walk that breaks it),
    `never-exercised`, `unknown`. A kept promise broken is also a `promise-broken` finding.
- **`propose_promise`** `{slug, says, holds, from: {picks, fails?}, id?}` drafts what the story promises for the owner
  (`lib/games/promises.ts`), written without `kept`. Refused unless the `from` walk breaks it on the game as written,
  and when it names a screen, choice or line the game lacks. Keeping and dropping are the owner's
  (`_actions/promises.ts`). Every agent write answers the kept promises as `promises: [{id, says}]`.
  - `counts` are the engine's levers the game pulls (spark game-mechanics; `lib/games/mechanics.ts`, the room's Checks
    department counts the same): `{locked, timed, once, checks, live, conditionalLines}` - choices shown locked with a
    `closedNote`, screens with a `timer`, `once` choices, choices with a `check`, `live` screens, lines with a `when`.
  - `search` is `{complete, states, stuck, endings, unreached, neverOffered}`. `stuck` (a player can be left there
    with no way on) and `endings` carry `{screenId, picks}`: the choice ids from the start, routes followed between
    and after them. `neverOffered` names `<screen>/<choice>`. At most 50 witnesses and 200 ids are listed; a cut
    list has its full count beside it (`stuckCount`).
  - `complete: false` means the search stopped at `maxStates`, or the game has no start. What it found is true;
    `unreached` and `neverOffered` are left out, and an empty `stuck` is not "safe".
  - `findings` are the validator's, less each `may-strand` (every way out is conditional) that a complete search
    found no stuck state for; `cleared` names those screens.
  - `tests` is one row per saved walk: `{id, name, pass, screenId, faults}`, a fault being `pick-closed` (which pick,
    its index), `screen` (the one expected) or `flags` (the comparisons that failed). A walk is written as
    `{id, name, picks, expect: {screen?, flags?}}`, `picks` being choice ids. After the last pick, routes are followed
    only until `expect.screen`. `write` replaces or adds walks by id and removes none: the owner keeps walks too.
- **Mechanics are per game, and the owner's to switch** (spark game-mechanics; the registry `@gt/domain/gameMechanics`
  `MECHANICS`, the presets `MECHANIC_TEMPLATES`, the contract in `docs/games-engine.md` "Mechanics (stage 2)"). The data
  a mechanic plays is the agent's words and graph, written with `write` like any other: `Flag.min`/`max`/`show`/`about`
  in `flags`, `Choice.check` and `Screen.live` in `screens`. Which mechanics play is `Game.mechanics`: `write` takes it
  whole as `mechanics` (`null`, or `{}`, switches every one off; left out, it stands), so the agent may propose them;
  the owner sets them on the room's Rules desk (`setMechanics`, `app/(studio)/games/[slug]/_actions/rules.ts`, owner
  session only), and the later write is what holds. A mechanic off is its key absent; its data stays and plays plainly
  (a check succeeds, a live screen shows its choices), and the validator says `mechanic-off`. `read` answers
  `mechanics`, and marks an outline row `check: true` (a choice rolls; its fail's screen is in `to`, its stat in
  `reads`, its fail's writes in `writes`) and `live: true`.
- **A dating game** (spark dating-sim; the Dating template switches `live`, `heart`, `world` and `flowchart` on; the
  contract in `docs/games-engine.md` "Dating sim (heart + live world)"). Its data is the agent's like any other and goes
  through `write`: `Role.heart` (wants, values, dislikes, secrets) in `roles`, the hidden-value flags
  (`heart-<roleId>-<valueId>`, int, `about` + `heart`, never `show`) in `flags`, `Screen.landmark` and `Screen.ask` in
  `screens`, `Game.world` as `world` (whole; `null` clears it; `read` answers it). The owner edits the same keys on the
  room's Heart desk (`app/(studio)/games/[slug]/_actions/heart.ts`), and the later write holds. `runs` reads (no write):
  each live run as a row newest first (`lib/games/runSummary.ts`: scenes, highest beat, ending, pictures reused and
  drawn, kept), or with `trials: true` the trial reports `pipeline/game-trial.mts` left (`lib/games/reports.ts`, with
  `unread` counting files that did not pass the door). One op and not two: the family's description, which lists its
  ops, is at the 240-character limit. Keeping a run is the owner's (`keepRunAction`), and a trial runs from the CLI on
  the operator's seat: neither is an op.
- **The asks price and stop.** `ask_art` and `ask_lines` answer `lib/games/jobs.ts`'s result verbatim:
  `{ask: {receiptId, producer, units, usd, what}, view}`, or its refusal. `confirmAsk` is the owner's and is not
  reachable from the door. `game-art` runs on the Codex seat for $0; `game-lines` is ElevenLabs, priced per
  character, each line on the engine its voice was cast on (v4 for a new cast, v3 for one made before slates).
- **The agent proposes voices** (spark game-engine WP-V; `app/_server/mcp/tools/gamesCast.ts`, the one domain function
  `@gt/domain/voiceSlate` `composeSlate`). `voice_search` reads the public Voice Library, which costs nothing, and records the
  rows it answered; voices with a custom rate, live moderation or an end date are left out and counted. A slate may name
  only voices a search answered in the last 24 hours.
  - A slate is `{brief, lines, candidates}`. Lines are `{register, text}` from the role's own script, one register each, at
    least one with no audio tag, the same for every candidate. A candidate is a library `{voiceId, why, axis}` or a designed
    `{description, why, axis}`. Refused by name: all candidates one kind by `axis`, a voice twice, a line not in the script,
    a description that names a person.
  - `cast_read` answers the round with the owner's marks (`keep`, `no`, words). The next `cast_propose` leaves `lines` out: the
    kept voices come along with their clips, which are not bought again, and only new candidates are sent.
  - The agent spends nothing and picks nothing. Confirming the recording, marking and picking are the owner's and refuse an
    agent (`lib/games/cast.ts`; `tests/next-server/voice-slate.test.ts`).
- **The agent proposes looks** (`look_propose`, S3 WP-L2; `app/_server/mcp/tools/gamesLook.ts`, the pure act
  `@gt/domain/gameLookPropose`). Exactly three `HudStyle`s, `ArtStyle`s or `ShellStyle`s, without `origin`, `round`, a
  HUD's `parent` or `ornaments`, or an art style's `sampleSha`/`sampleScreenId` (those are refused by name). The
  door stamps `origin: "agent"` whatever the caller sent, stamps `round` (one past the highest round of that kind
  the look holds, so the first is 1; `@gt/domain/gameLook` `HudStyle.round`, `ArtStyle.round`), mints an id when
  absent (`hud-r2-1`), and reads each item through the look's door: a face outside `HUD_FONTS` is refused as
  `HUD style 2: fonts.display: ...`. The round is appended - re-asking replaces nothing. Past `LOOK_MAX` (24 HUD,
  12 art; 9 shells, `SHELL_MAX.held`) room is made oldest first, stand-ins then the agent's earlier rounds, never the owner's, the picked, a
  tuned HUD's parent or anything drawn; every item dropped is named in the answer, and with no room even so the
  round is refused. The write is the owner's acts' write, `mutateGame`: under the game's lock, a compare-and-swap
  when `expectUpdatedAt` is sent, a read-only game refused in the store's words. It starts from the look as the
  room shows it (`shownLook`), so on a game with no look yet the stand-ins are written down beside the round.
  With `replying`, the say is checked first (an unknown one refuses the act, nothing written), and after the write
  the act files the `games.turn` answering it, naming the three (`Three HUD styles, round 2: A · B · C.`): the
  room's re-read on that turn finds the round, and the desk's ask reads `answered`. Answers `{slug, stage,
  findings, kind, round, ids, dropped: [{id, name, origin, round?}], updatedAt, turnId? | turnRefused?, view}`.
  Picking, arming and drawing a sample stay the owner's.
- **A shell is a stylesheet** (spark game-engine WP-B1): `{name, idea, css}`, the game's menus as the model draws them
  over the elements the player puts on every page (`@gt/domain/gameShell`, whose header is the design). Read
  `shell: "guide"` first: the tree, its states and properties and what the door admits, generated from the code
  (`@gt/domain/gameShell.guide`). The door (`@gt/domain/gameShell.css` `checkShellCss`) is a list of what may be said:
  nothing that fetches, no class or attribute outside the tree, no letter or digit in a string that is drawn, no
  custom property of the engine's set, none read that nobody sets. A refusal names the item and the line:
  ``shell 2: css: line 14: `url()` is not allowed; ...``. The pick (`pickShellAction`, or none for the engine's plain
  shell) is the owner's: it has no op and refuses an agent's token.
- `view` is `/games/<slug>`, the game's Production Room (S2). `/games` lists every game the side holds - title,
  stage on the road (`GAME_STAGES`), screens and how many are pictured, the owning device of a read-only import -
  through `app/(studio)/games/_port` (`GRAVITONE_PRODUCE_SIDE`); the nav's Games section points there, and the scout
  canvas draws each game as a river of its stages (`docs/scout-canvas-port.md`, "Games basin"). cx screens: `games`,
  `games-room`, `games-rules` (the Rules desk).
- Tests: `tests/next-server/games-dating.test.ts` (a dating game's keys through `write` and back through `read`, `runs`
  and `runs {trials: true}`, the Heart desk's owner writes and keeping a run refused to an agent, a game made with the
  Dating template) and `tests/next-server/games-trial.test.ts` (`game-trial --dry` writes its report);
  `tests/next-server/games-relay.test.ts` (say once, inbox and its long-poll, a turn through the door, a
  bad envelope refused whole, a retried turn once) and `tests/next-server/games-mcp.test.ts` (the family within
  the description limit, no owner op in either projection, the round trip create -> concepts -> the owner's pick
  -> a dead end answered as a finding, media kept off the agent's writes, a read token refused, the asks
  verbatim and never confirmed), `tests/next-server/games-look-propose.test.ts` (look_propose: the round appended
  and paired with its say, exactly three, a face outside the set refused with its path, the origin stamped over
  the caller's, a read-only game refused, the LOOK_MAX overflow rule; three shells, their guide and their css by id).

## The song trees (2026-11-23)

The music Rubric's song trees (`/audio?s=rubric`) on the agent door: `gt_trees`, or `gt_trees_<op>` in the
operation projection. The ops are the lib functions the screen's Server Actions call (`lib/sound/songTrees.ts`,
`lib/sound/songTrees/group.ts`) with the token's actor, so an agent's placement is one audit event per act, like a
person's. Nothing scores a track or spends. A key is `take:<id>` or `clip:<id>`; a song is `st-<12 hex>` or
`derived:<root key>`. The CLI twin is `node pipeline/song-trees.mts` (`read`, `group [--write]`, `match`, `new`,
`unmatch`; a write names its store with `SOUND_STORE_DIR` or `--real`).

| Family | Op | Args | Writes |
| --- | --- | --- | --- |
| trees | `read` | `q?` (title words) | |
| trees | `match` | `key`, `song`, `parent`, `how` (`version`, `master`, `cover`, `remake`) | yes |
| trees | `new_tree` | `key`, `title?` | yes |
| trees | `unmatch` | `key` | yes |
| trees | `group_titles` | `apply?` (default false: the plan only) | yes |

`match` moves a placed track with its whole branch; a song's root does not move, and nothing moves under its own
branch. `group_titles` files only loose tracks: under the song rooted at the title, else under a namesake already
placed, else the eldest starts a song and the rest go under it as versions. "Untitled" groups nothing.
