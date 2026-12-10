---
product: "Gravitone Studio"
stack: "Next.js 16 (App Router, Turbopack) + React 19 + TypeScript. Libraries in packages/{catalog,domain,kernel,producers,ui} (@gt/*); the store is the kernel's SQLite (node:sqlite + Python sqlite3; GRAVITONE_STORE_PATH). Screens in app/(studio)/ over @gt/ui CSS Modules; Tailwind v4 only on the landing. Server-side vendor seams: lib/imaging (Leonardo/OpenAI), lib/music, lib/text (reasoning chokepoint), lib/foundry (Extract engine), run as kernel producers (lib/producers/)."
vault: [".vault"]
vault_subdir: Perfect
base_branch: main
wave_size: 3
lot_caps: {}
pool_target: 10
round_shape: pool
cooldown_rounds: 2
commit_format: "feat(<context>): <title>"
context_map: context-map.json
active_runs_ledger: ".vault/active-runs.md"
locale_count: 1
---

# perfect overlay - gravitone-gcloud

## Product brief

One production walked through six steps (Research - Script - Frames - Motion - Score - Cut) over a Library
that knows every asset's lineage. Part kinds and recipes are `packages/catalog/src/recipes.ts`;
the composition root is the Plan, `app/(studio)/projects/[id]/`, each step a Part with its editor at
`app/(studio)/projects/[id]/[part]/` (`/studio/<id>` redirects there since Phase 4 wave D).

- **Motion is a step again.** Motion was retired on 2026-08-14 and reinstated as the sixth step on 2026-10-06 (`1c90240`); `RETIRED_PHASES` is empty. The whole step set is
  being rebuilt as composition parts (`docs/next/migration-plan.md`); a v1 direction on a step must
  check that plan's phases first.
- **Each (studio) route reads through its `_port`** (`app/(studio)/<route>/_port/`), fixture or real
  by `GRAVITONE_PRODUCE_SIDE`; the fixture side (`_port/fixture*.ts`) is the design seam. v1's
  `app/_studio/` fixtures are gone. **The "no live model" half of the old rule expired.** As of 2026-08-29 three vendor
  domains bill real money behind server-only seams: `lib/imaging` (Leonardo · OpenAI),
  `lib/music` (ElevenLabs, `e427bd1` — the Score step's cues render for real) and `lib/text` (the
  reasoning chokepoint + fallback ladder, `4d446c3`), plus `lib/foundry`'s Extract engine
  (`1e4c8e2`). So: a direction that DEEPENS one of those engines is in season and is the highest-
  value work here; a direction that wires a *new* vendor, adds auth, or introduces a second store
  beside the kernel's SQLite is still out of scope. The seam contract is the law — **no vendor import escapes `lib/<domain>/`**.
- **The craft knowledge lives in `knowledge/`** - per project template, per production step, with
  evidence labels and sample sizes (`knowledge/README.md`). A direction that touches a step's surface
  MUST be scouted against that step's `PATTERNS.md` and `params.json`. Where a step has no entry yet,
  "commission the craft research for step X" is itself a legitimate direction - an ungrounded step is
  the deeper problem.

## Gates

**Refreshed 2026-08-29.** The previous text said "there is no linter and no test suite in this repo"
and told builders not to invent `npm run lint` / `npm test`. That is now FALSE in both directions —
believing it would make a builder skip real gates. Measured against `package.json` at `bd15a19`:

- `always:` `npm run typecheck` (`tsc --noEmit`) — cheap, no shared build output, safe alongside a
  sibling session.
- `always:` `npm run lint:ratchet` — ESLint plus `pipeline/lint-ratchet.mjs`, which compares
  warning counts per rule against `lint-baseline.json`. **It fails in EITHER direction**: a drop is
  as fatal as a rise, because a drop can also mean the matcher broke. So a builder that legitimately
  removes a warning must SAY SO and leave the re-baseline to the Director — never edit
  `lint-baseline.json` itself (it is Class C, see below). Errors are held at zero unconditionally.
- `always:` `npm run check:manifest` — `.ai/manifest.yaml` against `.ai/SPEC.md` and the paths it names.
- `when packages/** or a (studio) surface changed:` `npm run next-structure`, `npm run typecheck:next`,
  `npm run test:unit`, `npm run tokens:check`.
- `when a rendered surface or route changed:` `npm test` (Playwright, `tests/golden-path`, the
  `node` project — NOT a browser matrix, it is fast).
- `when routing/layout/server-rendered code changed:` `npm run build` — **Director only, at
  quiescence, ONCE per wave on the wave branch.** `next build` writes one `.next/` per tree, so two
  concurrent production builds in one checkout fight.
- `when the imaging bundle changed:` `npm run check:bundle` (post-build; reads `.next`).
- `when the notebook/verifier changed:` `npm run check:notebook`.
- `when the trailer structure model changed:` `npm run check:trailer-structure`.
- `when the text engine changed:` `npm run verify:text`.
- `the whole chain` is `npm run verify` — the ordered set declared once in `pipeline/gates.mts`
  (`node pipeline/run-gates.mts --list`). That is the Director's integration gate; a builder runs the
  subset above.
- `builder:` a builder that changed a rendered surface must ALSO drive it —
  `npm run dev -- -p 31<lot number>`, never port 3000 (the user holds it) — and report what it
  actually saw. `NEXT_DIST_DIR=.next-31<lot> NEXT_PUBLIC_DEV_AUTH=1` sidesteps Next 16's
  one-dev-server-per-directory lock without killing anyone's server.
- **Never spend a vendor call to pass a gate.** `lib/{imaging,music,text}` all have offline paths;
  replace `globalThis.fetch` before the engine loads. A live call is a Director decision the user
  authorises, and its cost goes on the record.

## Class B

Append-only registries a builder may edit by anchored insert (re-read immediately before writing):

- the `SECTIONS` list in `app/(studio)/_shell/nav.ts` (v1's `MODULES` in `StudioFrame.tsx` retired in Phase 6)
- `WORK_KINDS` / `RECIPES` in `packages/catalog/src/recipes.ts` (v1's `PHASES` in `lib/projects.ts`
  survives only for `lib/` readers)
- `packages/ui/src/components/INVENTORY.md`
- `README.md`

## Class C

Director-only. Builders REPORT what they need; the Director applies it once.

- `packages/ui/tokens/source.json` and `tokens/ADMISSION.md` - the design system's single source of
  truth. The generated `packages/ui/src/tokens.css` / `tokens.ts` are never hand-edited by anyone
  (`npm run tokens:gen`; `tokens:check` holds them)
- the kernel's schema (`packages/kernel/src/migrate.ts`) and `pipeline/bundle-budget.json`
- `package.json` / `package-lock.json` - dependency changes are a user call
- `context-map.json` - a Personas export, see `## Context sources`
- `lint-baseline.json` — a measurement, not a config. Re-baselining is a human diff whose commit
  message must name the cause. Builders REPORT a warning-count change; they never write this file.
- the git index

## Repo law

- **No design value outside the tokens.** A `*.module.css` consumes token variables only; a raw
  colour or px fails `tokens:check`. Needing a new token is fine - it is a Class C request, not a
  "just this once" hard-code.
- **Reuse `@gt/ui`** (`packages/ui/src/components/<dir>/`, the shell in `app/(studio)/_shell/`). A new
  shared component belongs in `packages/ui/src/components/<dir>/` with its `*.module.css`, not
  inlined in a route.
- **Keep the port seam:** a route reads its `_port` contract (`app/(studio)/<route>/_port/`) and the
  `@gt/domain` types, never an ad-hoc inline shape.
- **The store:** a builder, test or dev server never opens `foundry-out/gravitone.sqlite`; set
  `GRAVITONE_STORE_PATH` to a temp file.
- **Represent absence honestly.** In this product absence is the story (an unpicked scene, a refused
  cue, a cut with gaps). A surface that can only render the happy path is a defect.
- `"use client"` only where interactivity actually needs it.
- Motion is entrance-only and reduced-motion-safe (one curve, the `--ease` token); a JS-driven
  animation must opt out of `prefers-reduced-motion` itself.
- The two font families are `--sans` (Inter) and `--mono` (JetBrains Mono) and nothing else.
- **Out-of-scope wall:** "add auth", "add a second database", "wire a NEW vendor" is never a direction to
  build. The mocked seam is the design. Deepening an EXISTING engine (imaging · music · text ·
  foundry) is not on this wall — see the product brief.

## Context sources

`context-map.json` at the repo root is **generated and owned by the Personas app** (project
`gravitone`; owner = the file's `project.id`, `89d7cc8b` since 2026-10-24): its scan writes the contexts into Personas' own SQLite DB and then
EXPORTS this file, plus the managed `<!-- personas:context-map -->` block in `CLAUDE.md`. It is
**export-only - there is no import path.**

- **Never hand-edit `context-map.json`.** The next scan overwrites it from the DB, silently. To change
  the taxonomy, change it in the app (Dev Tools -> Context Ledger) and rescan, or ask the user to.
- Its shape is the Personas schema: `version: 2`, `generator: "personas-context-scan"`, a flat
  `groups[]` and a flat `contexts[]` whose entries carry `file_paths` (snake_case), `group`,
  `category`, `description`, `keywords`, `entry_points`, `cross_refs`, `tech_stack`, `pinned`,
  `last_written_at`, plus top-level `taxonomy`, `provenance` and `use_cases`.
- Personas' scan enforces a 10-30-files-per-context band, so contexts here are broad on purpose.
- The map's `contexts[].name` values ARE the matching set for the memory outbox: same machine, one
  scan. Confirm through the bridge when it is up rather than trusting a remembered name.
- Repo is Personas-managed (`.personas/` exists). The map belongs to the machine whose project id is
  in `context-map.json`'s `project.id` (`89d7cc8b`, this checkout, since 2026-10-24; `d57f858b` from 2026-10-18; before that
  `91d8170c`, the mkdol checkout, which must no longer scan it - `docs/context-map.md`).
- A wave that added or moved files leaves the map stale by design - say so and ask for a rescan;
  never patch it.

## Smoke

- `npm run build` (a green production build is the floor, and it typechecks), then
  `GRAVITONE_STORE_PATH=<temp file> npx next start -p 3177` and walk /floor (and its calendar),
  /board, /projects and a project's parts, /projects/runs, /library, /audio, /ledger - clicking, not reading.
- **Never port 3000** - the user or a sibling session may hold it. Kill the server you started;
  never kill one you did not start.
- Because everything is fixture-driven, **the diagnostic is the fixture**: when a surface looks
  wrong, read the fixture it renders before touching the component. A wrong number is usually mocked
  data, not a bug.
- Run after every ~2 waves.

## Vetoes

- "Add auth / a second database / a NEW third-party vendor" - a deliberate deferral, not a gap.
  (Superseded by owner decision 1 of `docs/next/migration-plan.md`: the kernel's SQLite store is the
  one database; another is still vetoed.)
  (Superseded 2026-08-29: "a model call" is no longer a veto — imaging, music and text all make
  real ones. Deepening those is in season; a fourth vendor is not.)
  (Superseded 2026-10-04 by the operator, platform-consolidation spark: PUBLISHING vendors are
  authorised — YouTube now, TikTok and Instagram declared — behind `lib/publish/` only, dry-run by
  default, with the schedule file-backed under `foundry-out/publish/` (no database). Every other
  new vendor is still out of scope.)
- Localization - this repo ships English only, and `locale_count: 1` is deliberate.

## User taste

- 2026-12-08 unattended rule (owner, `/perfect run on all contexts`): every direction the Director's challenge passes and that is sized S or M is auto-accepted; L/XL is parked as `proposed` for the owner's triage. Scope: a sweep led by deviations across every context not on cooldown. Commits go on the current branch, and nothing is pushed.

## Skill improvement log

### 2026-12-08 - unattended all-contexts sweep (64 accepted, 55 shipped, 1 reverted, 1 dropped on measurement)

- **Batching 110 contexts into 12 scouts with one shared brief file worked; the scouts' own HOLDS/FIXED verdicts on the registry deviations were the queue.** About 40 contexts came back near-polished, with no manufactured findings. Next sweep: hand scouts the per-context deviation lines again, and ask for "parked items still true?" by name. Three parked items were promoted that way.
- **An unmerged branch is a write-set reservation.** tiger/part-editor (2026-11-22, 126 files) is unmerged, and 6 accepted directions touched its files. Before planning waves, run `git diff --name-only HEAD...<each unmerged hunt/contest branch>` and defer the overlaps.
- **Rolling waves (start the next lot the moment one is reviewed) kept 3 builders busy for 7 waves without a single write collision.** The tree did not stay green mid-wave, though. Sibling builders saw each other's in-flight type errors and red check:errors runs, and test:unit under three-builder load produced timeouts that pass alone. The only trustworthy unit verdict was the Director's quiet-tree run at the end. Budget for it, and for memory: the production build was killed by the OS for low memory after 20 builders.
- **"Exclude the unknown" directions need the measured n before they ship.** calibration-human-only excluded legacy rows, which emptied 87/87 series. The builder measured that honestly, and the Director kept the exclusion of known-auto rows and measured legacy rows again. Ask "what does today's data look like under the new rule?" in the acceptance criteria. Similarly, a UI-derived vocabulary fix needed a new package edge (ui -> catalog) and was reverted: check the layer graph at proposal time.
- 20 builders reporting, 23 friction lines, 6 distinct causes, 6 seen twice or more, 0 fixed (top: patch tooling mangles escapes, 6; lint:ratchet silent 5 min, 6; test:unit over 600 s under load, 5). Fix proposals are in .vault/Perfect/friction.md; this bullet is the durable copy.

### 2026-11-22 - re-init (no vault on this checkout), 11 accepted, 10 shipped in 2 waves

- **The registry-map's non-stale deviations were the best scout this repo has, and two were already fixed.** Director greps of the cited line verified every slate in minutes with no scout spend, and also showed that job-queue's periodic reaper and extract's has_text veto had shipped since the verdicts. "Non-stale" means the standard did not move, not that the code did not: grep the evidence line before scoring a context on it.
- **New probe specs need mutant entries before the wave lands.** Four new `*.probe.spec.ts` pushed the unguarded budget from 152 to 156. Put tests/mutants/registry.ts in every brief that adds a probe. And prove each entry: the worktree runner reports a packages/* mutant "survived" because @gt resolves to the main checkout, so seed those in-tree. One mutant (Google host only) really was toothless against the probe's plants.
- **Photograph every chip row a builder changed.** A one-cell Ghost, whose label is sr-only, passed narration, tokens and 681 tests, and drew a near-invisible sliver. A withheld value is work data, so show it as a Chip.
- **A builder that adds a turn class cannot see every enumerator of the turn set** (ladder probe, .ai/use-cases.json, kernel TURN_CLASSES, ledger MEDIA). Grep the union's mirrors and put them in the write set up front.

### 2026-11-08 - shipping round 2

- **Fetch origin before a wave, not only before a push.** Seven upstream commits had removed the engine three directions were built for; a fetch at Phase B would have dropped them before a builder ran.

### 2026-11-08 - round 2 (10 accepted, 10 shipped)

- **The Director caught what a builder's own honest report named.** A builder listed "starves the tick" as a risk in round 1 and "resumable until named here" in round 2; both were defects worth a redo. Read a builder's open risks as review input before its diff.
- **Scouts who are told what is already settled stop re-finding it.** Passing the shipped and refused lists kept four briefs on new ground.
- **Check a direction against the deaths of its neighbours.** Automatic resume looked safe until the seat scout found no reaper for an orphaned claude; that narrowed an already accepted direction before build.
- 3 builders reporting, 3 friction lines, 3 distinct causes, 1 seen twice or more, 0 fixed.

### 2026-11-08 - re-adoption, Scout engine and desk (14 accepted, 13 shipped, 1 dropped on measurement)

- **Driving the real Board caught what every gate passed, twice.** Esc in a note closed the run because on the Board a sheet layer owns board.cull, and the keymap test had no sheet on its stack. A reel's poster travelled as a reference and drew "REFERENCE, NOT OUTPUT". Run the visual gate on a temp COPY of a real night (SCOUT_STORE_DIR, SCOUT_CHANNELS_DIR, GRAVITONE_STORE_PATH): fixtures would not have shown either.
- **The skill's worktree recipe is wrong here.** A node_modules junction resolves @gt/* to the main checkout, so builders cannot see their own package edits. `npm ci` in C:/t/<id> works (about 8 minutes) and lets next dev run there.
- **Moving code reds the mutant registry.** tests/mutants-unit/registry.ts names source strings, and every new package test file needs an entry. Put it in the brief before the wave, not after the gate. Prove entries after the commit.
- **A packet freezes its cells when first opened.** A direction that adds media to existing nights reaches only unopened packets. Ask that at proposal time.
- **Main's typecheck and build are red on a clean checkout** while comfyLtx.ts stays uncommitted under committed clips.mts. The chain was measured with that one file borrowed and restored; no gate was weakened.
- A scout's premise failed usefully: a reel number guard measured 15 of 15 faithful and was never presented. The brief's first draft of direction 2 would have launched Ollama drafts on a busy GPU until draft.ts's own comment settled the map.

### 2026-08-29 — pass 2, wave 1 (8 directions, 4 lots, all shipped)

- **THE BIG ONE: `.vault/active-runs.md` is not evidence, and I treated it as evidence.** It showed
  `/explorer` and `/architect` as *Recently completed*, so I put the wave in the MAIN checkout and
  told the user the tree was free. It was not. Three other sessions were live and committing there,
  and `git switch -c perfect/2026-08-29` silently rerouted **15 of their commits onto my wave
  branch** (10 `/explorer` on shared-notebook, 3 `foundry-api`, 2 `/conform`). Nothing was lost —
  they reached `main` when I merged — but the wave branch was never purely the wave, and one of
  those commits (`a7be959`) had already done half of an accepted direction before its builder
  started. **Fix for the next round: before choosing the tree, run
  `git log --since="30 minutes ago" --format='%h %ad %an %s'` and check `git worktree list`. A
  ledger entry is a courtesy; commits in the last half hour are the fact.** Consider always using a
  dedicated worktree when ANY other session has run today, since the ledger cannot be trusted to be
  current.
- **A builder that verifies still beats a Director that specifies — three times this wave.** Lot C
  was told `STANDING_EXCLUDES` was invented; it checked and found two of three items are verbatim
  doctrine. Lot B was told there is no CI; `.github/workflows/gates.yml` exists. Lot B was told to
  wire three orphaned gates; one had been wired 40 minutes earlier. **Every wrong premise came from
  the Director's own scouting, and every one was caught by a builder grepping before editing.** Keep
  the "search before building" clause; it is load-bearing.
- **The write-set partition worked, and its one gap was predictable.** Zero collisions across four
  concurrent lots. The single `DECISION NEEDED` was a builder correctly refusing to reach into
  `FramesStep.tsx` to finish its own acceptance criterion. **Lesson: when a direction's criterion
  names a user-visible outcome, walk the render path and include every file between the change and
  the screen in the write set** — the seam was in `useFrames.ts` but the empty ledger was two files
  downstream.
- **Scratch files are a shared resource nobody declared.** A builder's `.tmp-drive-b1.mjs` at the
  repo root carried an error-severity lint finding that **blocked `lint:ratchet` for all four lots**
  for most of the wave. Add to the brief: *temp/drive files go in the scratchpad directory, never the
  repo root, and are deleted before you report.*
- **`lint:ratchet` fails in either direction and that surprised every builder.** Warning it in the
  brief worked — all four reported the fall instead of re-baselining — but two of them spent real
  time proving it was not theirs. **Add to the brief: if a bucket falls, name the file you think
  carried it and move on; the Director will attribute it.** Lot A did exactly that (checked out the
  HEAD copy, reproduced the warning, restored) and it made the re-baseline commit trivially honest.
- **Rejections held, and the one live bug inside a rejected direction was landed separately.** The
  `maxDuration` fix went in as its own commit (`2af21d6`) with the rejection stated in its message,
  rather than folded into an accepted direction. That shape is worth keeping: it lets the Director
  act on a real defect without quietly overturning the user's gate.
- **2026-11-22 (wave 3): a "dedupe" direction must name the identity it dedupes on before it is accepted.** The Ledger cost direction was framed as "measure, then count once"; the builder measured well but could only exclude event families, which trades the double count for an undercount (v1 rows carry no job id). The Director caught the receipt half at review; the v1 half had no fix inside the lot. Next time the scout question is "what field joins the duplicates", asked before the gate.
- **2026-11-22: the unit-mutant runner reads COMMITTED HEAD.** A mutant re-run right after editing its test reports "survived" against the old test. Commit the test, then run `unit-mutants.mts --only <ids>`. Also: a builder's edit that rewords a guarded line breaks an OLD mutant entry (`find occurs 0x`) - grep the registry for every file a lot touched before the integration gate, not after.
- **2026-11-22: check:errors (sibling gate, landed the same morning) caught two wave sites a builder's targeted gates never run.** Builders' gate list should name `npm run check:errors` when they add or remove a catch; the Director reran it only because test:unit carried it.
