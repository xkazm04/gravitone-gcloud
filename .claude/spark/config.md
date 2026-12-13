---
product: "Gravitone Studio"
stack: "Next.js 16 (App Router, Turbopack) + React 19 + TypeScript. packages/{catalog,domain,kernel,producers,ui} (@gt/*); a SQLite kernel store (GRAVITONE_STORE_PATH; never open foundry-out/gravitone.sqlite); screens in app/(studio)/ reading a _port (fixture side: _port/fixture*.ts); governed vendor seams in lib/<domain>/ run as kernel producers."
vault: [".vault"]
vault_subdir: Spark
context_map: context-map.json
base_branch: main
active_runs_ledger: ".vault/active-runs.md"
locale_count: 1
---

# spark overlay - gravitone-gcloud

Scaffolded 2026-08-27 from what this repo declares. The product brief, Class B/C registries and
Repo law are the same ones `.claude/perfect/config.md` carries - read that file's `## Product brief`,
`## Class B`, `## Class C`, `## Context sources` and `## Vetoes` sections as part of this overlay
(one copy, not two).

## Gates

- `always:` `npm run typecheck` (`tsc --noEmit`), `npm run lint` (eslint - ratcheted, see
  `npm run lint:ratchet`), and `npm run check:type` (the readable floor on the Tailwind leftovers:
  landing, root layout, dev inspector, `components/`; the (studio) world's 12px floor is held by
  `tokens:check` and the live probes). Missing from this list until 2026-10-04 - the pre-push hook
  caught a real `text-xs` violation this list would have caught earlier.
- `when lib/notebook/**, lib/script/** or the notebook schema changed:` `npm run check:notebook`,
  `npm run check:trailer-structure`.
- `the whole set:` `npm run verify` - declared once in `pipeline/gates.mts`.
- `when routing/layout/server code changed:` `npm run build` - once per spark, on the spark branch.
- `test:` `npm test` (Playwright golden-path probes; offline, no vendor billed) - run the FULL
  suite before any push, not a single spec. `npm run test:live` starts its own `next dev` on 3187 -
  never port 3000. 2026-10-04: a Director ran only `kit-catalog.probe.spec.ts` at each work package
  and before merge; the pre-push hook's full run caught a chrome-colour-literals failure
  (v1's `app/library/audio/audio-workbench.css` spelling hex/rgba instead of declaring tokens in
  v1's `components/ui/tokens.ts`; the CSS is deleted, and that tokens file now serves only the landing) that a full local run would have caught the same day it was written,
  not at push time two fix-commits later.
- `builder:` `npm run typecheck` AND `npm run lint:ratchet` (repo-wide: errors are held at 0; promoted 2026-10-14 after a `no-empty-object-type` error passed three builders' green reports and surfaced only at the Director's run - the second time a builder-scoped gate list missed a repo-wide check). For anything under `packages/`, also `npm run next-structure`, `npm run typecheck:next`, `npm run test:unit` and `npm run tokens:check`; a builder that changed a rendered surface must also drive it on a
  dev server of its own (`next dev -p 31xx`) and report what it saw. Builders NEVER stage and NEVER stash - only the
  Director touches the index. Smoke via a prod build on 31xx (a second `next dev` is refused while :3000 is held).
  **"Never stash" has now been violated twice** (2026-08-27, 2026-10-04 - the second a `git stash
  push -u` run WHILE a parallel builder was actively writing files in the same shared worktree,
  caught and recovered by the builder itself, no corruption found on Director verification - but
  "recovered cleanly" is not evidence the rule is optional). State it as an absolute in every builder
  brief's Rules section, not just the overlay: "never git stash, for any reason, even to diff against
  a clean baseline - a parallel package may be writing files in this same worktree right now."
  **`tsconfig.json` belongs to the Director during a fan-out (promoted 2026-10-29, the third bite):** builders
  do NOT revert it - with five builders' `next dev` processes and their revert scripts on one worktree it was found
  at 0 bytes twice (suno-advisor). The Director runs `git checkout -- tsconfig.json` before each commit and never
  stages it.
- `on arrival (promoted 2026-10-29, suno-advisor):` typecheck alone does not say the base is green. Also LOAD the
  golden-path suite (`npx playwright test --list` - a missing declared dependency kept the whole suite from loading on
  main and hid an inherited parity failure) and CALL, not import, any Python dependency the design leans on (librosa
  imported fine and died on its first call: numba vs numpy - the vault's October report had said so).
  **Any `next dev`/`next build` run auto-appends `.next-<name>/types/**` entries to `tsconfig.json`
  as a side effect** - a builder claiming it reverted this needs it verified by the Director reading
  the actual committed diff, not trusted from the report (seen twice: 2026-09-05 as a bare lesson,
  2026-10-03 as a real leaked commit the Director caught and amended out).
- `worktree:` Turbopack refuses a worktree whose `node_modules` is a junction to the main checkout
  ("Symlink [project]/node_modules is invalid, it points out of the filesystem root"), for `next dev`
  AND `next build`. Builders run `next dev --webpack`. The Director's build is NOT `next build
  --webpack`: webpack's route-export typecheck is stricter and fails on untouched pre-existing routes
  (measured on v1's `api/foundry/extract` and `api/frames`, both deleted in Phase 6 wave C). Build with Turbopack after a TEMPORARY, never-committed line
  in next.config.ts: `nextConfig.turbopack = { ...nextConfig.turbopack, root: "<main checkout>" }`,
  then `npm run check:bundle`, then restore the file (copy it aside first). Measured 2026-10-05.
  **When the worktree is NOT under the main checkout** (the fleet guard now forces short paths, `git worktree add
  C:/t/<id>`), `root: "<main checkout>"` fails "distDirRoot should not navigate out of the projectPath": set `root` to
  the common ancestor (`"C:/"`), and before `check:bundle` strip the `[project]/t/<id>/` prefix that root puts on every
  key of `.next/server/**/*client-reference-manifest*` (sizes and env-name scans read the chunks, not the keys).
  The build also leaves symlinks in `.next/node_modules/` pointing INTO the main checkout's node_modules: rmdir every
  reparse point in the worktree (`Get-ChildItem -Recurse -Attributes ReparsePoint`) before `git worktree remove --force`.
  Measured 2026-10-24 (audio-postproduction-research).
  2026-10-23: that build now SUCCEEDS but `check:bundle` cannot read the worktree's manifest ("COULD NOT RUN: ... names no
  (studio) layout entry"). Measure on main right after the ff with `NEXT_DIST_DIR=.next-landing npm run build && NEXT_DIST_DIR=.next-landing npm run check:bundle`
  - the operator's dev server keeps `.next` - and land the budget raise as the next commit.
- `exit codes and the shared main (promoted 2026-10-24, scout-storyboards; the chained-exit trap's second bite after 2026-10-14):`
  never pipe a gate into `tail`/`grep` and then chain on it (`check:bundle | tail -2 && git commit` committed a partial budget
  raise because `tail` exited 0 and the truncated list hid ten routes) - run the gate bare or read `$?`/`PIPESTATUS`. And never
  `git commit --amend` (or rebase) on main in the main checkout: parallel sessions commit there every few minutes, and an amend
  meant for your commit rewrote another session's (repaired by `reset --soft <theirs>`). Land a follow-up commit instead.
- `tests/mutants-unit/registry.ts` on a busy main: put a spark's new mutants NEXT TO a related entry, never at the file's tail -
  every rebase onto a sweeping main conflicts on the tail append (two conflicts in one landing, 2026-10-24).
- `before merge:` re-run the landing overlap (`git status --short` of the main checkout against the branch's files) before
  the LAST package, not only at the gate: an unregistered session's uncommitted edit appeared mid-build (2026-10-23) and
  blocked the ff; tell the operator then.

- `the live lane (promoted 2026-11-10, fable-ten):` `npm run test:live` is NOT in `npm run verify`, takes ~30 minutes and
  starts its own servers. A spark that changes a rendered route, a fixture or a status code runs it before landing, and
  runs it on the BASE commit in the same worktree too (`git checkout --detach <base>`, run, switch back): in a bare
  worktree (no `.env.local`, no v1 stores, no ffmpeg on PATH) 42 specs were red on base, and only the diff of the two
  failure lists says what the spark did (3 fixed, 6 new - one of them the spark's only real regression, found by no
  other gate). `LEGIBILITY_UPDATE=1 LEGIBILITY_SEED=1 LEGIBILITY_SCREENS=<ids>` re-records the baseline for named screens.
- `worktree, the recipe that held for 11 builders (2026-11-10):` `git worktree add C:/t/<id>` then a real `npm ci` there
  (~8 minutes): no junctions, `@gt/*` resolves to the worktree's own packages, `next dev`, `next build` and
  `check:bundle` (`NEXT_DIST_DIR=.next-<name>`) all work with no root hack. Before removal: no outward links (count them),
  `git worktree remove --force`, then unlink what is left and delete the folder.

## Rituals

- Phase 0: read `.vault/active-runs.md`, add an entry under `## Active` with declared paths, in the
  same bash invocation (never edit-then-commit across sessions). Always `git status` first.
  **Check BOTH directions of divergence before cutting a worktree**: `rev-list --count
  main..origin/main` AND `rev-list --count origin/main..main`. This repo routinely carries dozens
  of unpushed local commits (measured 2026-10-03: local 53 ahead, origin 3 ahead, both nonzero) -
  checking only the "behind" direction found real work (a whole theme system) sitting on the wrong
  side of a worktree cut, discovered only after two scouts ran against it and one had to
  self-correct mid-report.
- Phase 5: if source files were added/moved/deleted, run the map gate in `docs/context-map.md`; only
  the machine that owns the map scans (else append to `.vault/map-drift.md`).
- Phase 6: move the ledger entry to `## Recently completed` with the SHA and declared/not-touched
  paths.

## Repo law

See `.claude/perfect/config.md` `## Repo law` verbatim, plus:
- **A vendor-billing batch is rendered from an explicit id list, spawned WITHOUT a shell, after one
  dry call proves the arguments arrive whole** (measured 2026-10-24: `spawnSync(..., { shell: true })` split every
  prompt at its first space and ~7,650 ElevenLabs credits bought one-word takes; a title-matching rerun then
  re-rendered kept items). Say "live" in a commit or a report only for a path that made a real vendor call; a
  fake-fetch test is a stand-in and is called one.
- A step surface MUST be scouted against `knowledge/templates/<template>/steps/<step>/PATTERNS.md`
  and `params.json` before it is designed. "Commission the craft research" is a valid answer.
- `WORK_KINDS` and `RECIPES` in `packages/catalog/src/recipes.ts` are append-only registries
  (v1's `PHASES`/`TEMPLATES` in `lib/projects.ts` survive only for `lib/` readers).
- **Tree-wide probes judge files a builder never opens — name them in every brief.** An API route
  goes through `app/_server/route.ts` (`route()` and its `guard`), or is a reasoned public exemption
  in `imaging-auth.probe.spec.ts`; the probe derives the route list from disk. NO client-reachable module may
  spell a server-only env var NAME, not even in a dev fixture or a label (`check:bundle`; a dynamic
  import behind an inline NODE_ENV test did NOT keep the chunk out). All three surfaced only at the
  Director's verify on 2026-10-05, after six builders reported green.
- **Two more tree-wide probes a builder never opens (promoted 2026-10-23, bitten twice that day):** a new
  exported method on an API route needs its row in `tests/golden-path/deployment-cells.probe.spec.ts` AND, when
  `guard: "public"`, its stated reason in `tests/golden-path/access-only-401.probe.spec.ts`; and every test file
  under `packages/*/test` needs a mutant in `tests/mutants-unit/registry.ts` (its gate matches `find` with line endings NORMALISED, so a find carrying `
` never matches - write single-line finds; and the FILE's own endings follow the checkout - LF in the main checkout, CRLF in a spark worktree - so a scripted insert detects the file's newline before searching for an anchor; promoted 2026-10-25, the CRLF trap's second and third bites) - a changed line a mutant
  `find`s must be re-pointed - verified with `node pipeline/unit-mutants.mts --only <id>` AFTER the commit
  (it runs on HEAD in its own worktree, so an uncommitted edit reads `stale`).
- **A new packet source or ledger source has four homes no builder brief names by default (promoted 2026-10-23,
  scout-decision-graph - the third "tree-wide probe" trap):** its row in `tests/golden-path/runs-live.probe.spec.ts`
  `predicates()` AND `ledger-reconcile.probe.spec.ts` `SOURCES`; real work for it in `pipeline/fixtures/` (ledger-reconcile
  fails a source that tallies nothing); and every sibling pile that could show the same work twice (a scout-launched Suno
  take sat in pkt:suno and the Floor's suno pile). A page that stops being a redirect needs its bundle budget raised with
  the reason.
- **One builder per shared dispatch file.** When two packages add commands to one CLI (`pipeline/scout.mts`), the Director
  pre-wires EVERY block in WP-0 and builders fill modules only; otherwise a per-package commit needs a hand-built blob.
- **A new surface is built in the Watershed from `@gt/ui`** (`packages/ui/src/components/<dir>/`,
  `INVENTORY.md`; specimens at `/kit`), inside `app/(studio)/<route>/` with its `_port`. Dropdowns are
  `@gt/ui`'s `field/Field.tsx` `Select`, never a native `<select>`. (History: v1's Almanac
  `components/kit`, briefed as a reuse target on 2026-10-05, drew "like looking at wireframes"; it
  was deleted in Phase 6.)
- **Every new golden-path probe needs a probe mutant (promoted 2026-10-24, the second time - 5f45006c articles-medium, then
  mcp-conformance):** `tests/golden-path/mutant-registry.probe.spec.ts` holds UNGUARDED_PROBE_BUDGET (159) and fails the full
  `npm test` when a new `*.probe.spec.ts` has no entry in `tests/mutants/registry.ts` (probe mutants, not tests/mutants-unit).
  Name it Director-owned in every brief that adds a probe; verify with `npx tsx pipeline/probe-mutants.mts --only <id>`.
- **A lib/ consumer of a produce receipt imports the Floor's lane doors from `lib/produce/laneDoors.ts`** (moved out of app/
  2026-10-24); a design that puts a Board adapter or worker over a server function must check, at scout time, that the
  function is importable from lib/ (no-app-imports) - liveness rule 5 applies to adapters, not only to screens.
- **New wire identifiers are grepped for collisions before the brief names them** (event types, packet/ledger source ids,
  env vars): `spend.*` and the ledger source `spend` were both taken (2026-10-24).
- **Three more tree-wide probes, and two of them only see TRACKED files (promoted 2026-11-10, fable-ten: hook-coverage
  bit twice in one spark and was already in the 2026-10-29 log):** a new `app/**/use*.ts(x)` hook needs a driver or a
  reasoned row in `tests/golden-path/hook-coverage.probe.spec.ts` `EXEMPT`; nothing under `lib/`, `components/` or
  `pipeline/` may import `app/` (`no-app-imports`, no allowlist - an instrument that calls the app's loaders lives under
  `tests/`, as `tests/measure/read-cost.mts` does); and `open(..., "wx")` anywhere under `lib/` reads as a second lock
  loop to `foundry-catalogue-tx` case 6 (write a temp file with `writeFile(tmp, bytes, { flag: "wx" })`). A new file is
  invisible to the walkers until it is committed: run `npm test` AFTER the commit that adds it, not only before.
- **The Board answers from the real side whatever `GRAVITONE_PRODUCE_SIDE` says** (`board/_port/port.ts` `SIDE = "real"`):
  a brief never says "drive a Board packet on the fixture side". To drive one, generate the scout or mesh fixtures into a
  scratch dir and point `SCOUT_STORE_DIR` / `MESH_STORE_DIR` at it (fable-ten package D did; the fourth time this cost a
  builder its first hour - 2026-10-24 scout-storyboards was the first).
- **No `loading.tsx` above a page that calls `notFound()`** (measured 2026-11-10): the frame starts the stream, the status
  is 200 before the page runs, and anything that finds a record by asking for a 200 - the live lane's `seeded()` does -
  takes the first id it tries. And with `prefetch={false}` (the header's links) a `loading.tsx` never shows on a click at
  all: the navigation blocks until the route is ready. Feedback for a click lives on the link (`_shell/NavLink.tsx`).
- Prompts live in `pipeline/*-PROMPT.md` and are read by the code (`lib/<domain>/`, run by
  `lib/producers/`); a prompt change is a code change and its regression control
  (`pipeline/*-regression.mts`) runs.

- **A new MCP family is wired by the Director in WP-0, all of it (promoted 2026-12-13, audio-control - the third bite after
  2026-11-17 and 2026-11-21):** append it to `MCP_FAMILIES` (`packages/domain/src/mcp.ts`, a closed set), give it its
  `FAMILY_WORDS` lead (`app/_server/mcp/projection.ts`), and add its tool to the expected lists in
  `tests/next-server/mcp-door.test.ts` and `tests/golden-path/mcp-conformance.probe.spec.ts`. A builder handed only the family
  name stops at the closed set (audio-control's WP3 did).
- **A value a client component imports from `@gt/domain` comes from a zod-free module (promoted 2026-12-13, client-closure's
  second bite after 2026-11-17):** a new wire's closed sets and bounds go in `<name>.machine.ts` in WP-0, re-exported by the zod
  file; screens take only `import type` from the zod file. audio-control put MIX_PRESETS beside its schemas and the lane dragged
  zod into /scout/productions' client chunk.
- **A file several parallel packages append to (`tests/mutants-unit/registry.ts`, an MCP registry) is never staged by hunks
  (promoted 2026-12-13, the second bite after device-metadata-sync 2026-11-20):** `git apply --cached --unidiff-zero` of a
  filtered -U0 diff landed three ElevenLabs mutants with each other's `file`/`find` lines (791f5fec, repaired c41060ba). Stage the
  whole working file at the last package commit that touches it, or write the blob as the working file minus the other packages'
  entries (`git hash-object -w` + `update-index --cacheinfo`) and read every staged entry's id+file pair back before committing.
- **Every builder brief states the swallowed-catch form verbatim (promoted 2026-12-13, its second bite after robot-repertory):**
  `check-errors` counts `.catch(() => undefined)` and a trailing `// drop:`; only `.catch(() => { /* drop: why */ })` passes.
- **A new client surface mounted on an existing route ships behind `next/dynamic` unless it renders on first paint**
  (audio-control 2026-12-13: the mix lane was +11 KB gzip on /scout/productions, 5.5% over budget, found at the end by
  `check:bundle`; `LazyCover.tsx` is the precedent). Decide it in the brief, not at the bundle gate.

## Wave defaults

One AskUserQuestion call of up to 4 questions per wave.

## Question taste

- 2026-11-23 (rubric-song-trees): asked for "3 design variants against fixtures" first, the operator picked in one look for "clarity and space efficiency" (the dense outline over the lanes and the map) and took every other recommendation; a multiSelect box left unticked contradicted wave 1 and one synthesis question resolved it (keep). For a 100-200 item surface, offer a dense folded table as a first-class direction beside the spatial ones.
- 2026-11-23 (audio-compose-unify S3): one override, toward the simpler LAYOUT - Song lab's conversation as a bottom drawer (composer at the bottom, transcript collapsible above, the bracket keeps full width) over the recommended right column; every other pick Recommended (one UI shell with relays unchanged, all four surfaces, build now in the canvas look). For a dense work surface, offer "drawer under the work" beside a side column.
- 2026-11-22 (audio-compose-unify S2): two overrides of the conservative pick, both toward ambition: a Master stage NOW (S1) and, at the prototype, the Strip (one waveform + one A|B switch) over the Console look closest to S1. Otherwise every recommendation taken (Misu fallback, kernel job, labeled A/B) and 'all three' on a multiSelect of entry points. For a judgement surface (an A/B by ear), offer the most focused, least-chrome look as a first-class direction.
- 2026-11-22 (audio-compose-unify): 11 of 12 recommendations taken; the one override was SCOPE-forward (add a Master stage now, against 'wait for the stem-rebalance proof'). At the prototype pick the operator chose the look closest to the shipped desk (Console) once the new CONTENT (outcome line + live state) was in it - for a refresh of an existing surface, offer the conservative look with the new content as a first-class direction.
- 2026-11-21 (canvas-agent): 7 of 8 recommendations taken; the operator overrode a per-night thread for ONE rolling thread ("new thread" as an act) - for conversation lifetime offer the rolling thread first. Layout questions with visible stakes (where the legend and ladder go) were answered fast and worth asking.

- 2026-11-07 (track-mirror, the correction): for a creative reference, the operator's ear on genre is wave 1's first question, whatever a listener model said. Three Gemini reads and every figure agreed on the wrong genre, 30 renders went on it, and the operator heard it in one listen. A rank's number on a page reads as a verdict; say what it cannot see.
- 2026-11-07 (track-mirror): on a feasibility test the operator picks the strongest route over the safer recommended one and defers the rights question until something works ("if we succeed we will resolve licence"). Offer "strongest route, local only, settle rights on success" first-class. Name the vendor model in a Suno question: "latest" drew a mid-run correction to v6.
- 2026-10-29 (suno-advisor): for a NEW surface the operator adds "prototype 3 variants of composition" even when the
  pieces are settled - offer a staged S1 (contract + variants on scripted data, backend in parallel) as a first option.
  A conditional risk written INTO the option text ("if CI lacks numpy it goes red and you decide then") turned a later
  reversal into one evidence-backed question; keep doing it. Facts only the owner knows (their vendor plan) are worth a
  question; they changed the model list.
- 2026-08-27: operator picks the fuller surface over the minimal seam when the types already exist (overrode "persist + minimal read" → full trailer Script; "no cue" → fixture cue). Offer the full option first when the vocabulary is already in the repo.
- Decide by convention, do not ask: untagged records = visible everywhere (honest-absence law); verdict panels follow GatePanel.
- 2026-08-30 (dojo): operator prefers keeping cross-machine workflows INSIDE the product (a second gravitone checkout on the GPU box) over external glue (file sync, upload routes), and prefers the measured option over the pre-decided one (ship both judges, let cycle data pick). Offer "the app travels to the data" and "measure it in v1" options explicitly.
- 2026-08-30 (card-decision-engine): on visual/motion ambition the operator picks the BOLDER option — framer-motion physics over the CSS-only recommendation, and “prototype all three art variants behind a switcher, we pick or fuse” over choosing one. Offer the ambitious option as a first-class choice, not a warning-wrapped afterthought; a real dependency cost stated in the option text is an acceptable price, not a veto.
- 2026-08-30 (card-decision-engine, round 2): showcase card art is for CURATED choices (few, fixed, art-worthy); GENERATED content gets the dense reading face — scannable title in the body font, icon watermark instead of an art zone, metadata behind an expand, front limited to the decision state + the honest downside. “The title carries the idea; the user expands if not certain.” Long generated titles are a data-contract defect to fix at the prompt (claim = headline ≤ 90 chars), with a UI splitter only as the reader for old data.

- 2026-10-24 (audio-postproduction-research): operator keeps ONE spark over a recommended 4-way split when the parts
  share a seam (6 WPs shipped fine); picks the LLM-driven creative path (chain written from a description) over a preset
  library; picks the smaller infra option (catalog default voice) when the creative part is elsewhere; keeps risky options
  (static analysis of trial binaries) as a named contingency rather than dropping them. Mid-build scope additions that
  close a dead end ("add WP5") are welcome as one targeted question.
- 2026-10-23 (scout-decision-graph): the operator stages generated media as a LADDER judged per rung (track -> visualizer -> full video -> Short; a Short never from the cheap rung) - offer the staged option first. Reasons are mandatory even on cheap words, with an optional note; offer `required + note` rather than `optional`.
- 2026-10-23 (scout-muse): on a new generative lane the operator defers what research can decide ("decide based on the research" for reject reasons), stops at concept until the end goal is known (3D = Leonardo concept stills, no mesh), and prefers a cheap direction check over quality (50 stills at studio quality Low). Offer `research first, then decide` and `concept only` as options, and size a first batch as a direction check.

- 2026-10-24 (athena-control-mcp): on INFRASTRUCTURE the operator picks the simplest mechanism over the recommended richer one - hand-rolled over an SDK dependency, poll over subscribe, fewer gate cards for speed, and no spend authority for an agent (dry + a confirm packet) - while on SCOPE picking everything (all four families) and accepting a staged split. Offer the no-dependency / simplest option as a first-class choice; scout a pricing field's real shape (priced vs unpriced lines) BEFORE asking a '$0' question.

- 2026-10-24 (scout-storyboards): every pick Recommended except the header, where the operator kept spend GLOBAL while moving NEXT into the Scout header - a
  number the operator watches everywhere stays everywhere; offer "move X, keep Y global" when a spark relocates shell chrome.
- 2026-10-30: for creative pipelines the operator judges at the frame, and wants options shown as rendered artefacts (boards), not described; ask 'which of these' over 'which approach'.

- 2026-10-29 (audio-agent-studio, from hackathon audio-steer-1028): on an agent-driven product the operator keeps the BRAIN OUTSIDE the app (an MCP-driven Claude Code skill over an in-app LLM turn), trusts the LLM over hardcoded libraries and configuration forms ("composable UI"), fuses variants by axis (one variant's LAYOUT with another's COMPONENT STYLE), and chose one build over the recommended staged split once the design was clear. Offer "outside agent via MCP" and "fuse layout x style" as first-class options; recommend staging, but expect "all at once".
- 2026-11-04 (yue2-song-lab): for a standalone lab the operator moved the whole spark INTO the existing product ("migrate into gravitone ... its audio page") at wave 1 - offer "migrate into <existing product>" as a first-class targeting option, beside a new app. Contest picks went against the recommendation twice (Knockout over Night shift; rights warn-only over refuse): recommend, but expect the bolder, simpler artefact. When resources block a verification, the operator ships on the evidence and moves the verification to another machine ("ship to main").

- 2026-11-17 (studio-to-release): asked to pick between two built layouts, the owner picked one AND rejected the visual quality of the whole surface ("miserable": too much text, no motion, inconsistent components, weak backgrounds) - every gate had been green. For a NEW surface, prototype the visual direction (the /prototype skill, directions behind a switcher) before the build fans out, not after; recommend it at wave 1. Also: he kept a tab the recommendation wanted retired (the release catalog), and was right.
- 2026-11-16 (audio-distribution): RIGHTS WARN, NEVER BLOCK is now convention, not a question - the second spark in a row the operator picked warn-only over the recommended refuse (yue2-song-lab, then this). On mastering the operator rejected every parameterised option for "one click, one universal recipe" (DistroKid-like) and tunes by ear on real tracks - offer the zero-control option first when the reference product is near-zero. For an unreachable channel (Spotify/Apple without a distributor) the operator chose "research a partner API later" over the recommended manual handoff package. Facts only the owner knows (which accounts exist, where the real tracks are) were worth asking; the tracks question came back as a folder path via Other.
- 2026-11-09 (fable-ten): asked for "N ideas, I triage, then build", the operator kept all ten, the risk-carrying half of a split idea included. Ask the triage as multi-selects per axis (functionality / visual / performance), split an idea whose halves carry different risk into two options with the condition written in, and expect every box ticked. A spark text that names the steps after triage ("you will create implementation plan and dispatch") is the go-gate: do not ask it again. (The Director's reading; the operator did not comment on the format.)

- 2026-11-18 (reel-studio): picks went against the recommendation where the operator sees a learning loop or a simpler artefact - phone sound as the SAME bed sped 2x (over trim+fade), a manual Suno upload whose prompt is recorded "so we can learn through time and automate one day" (over an app-side create), all three overview variants prototyped (over one), and everything in one build (over two phases). Offer "manual now, recorded for automation later" as a first-class option on any vendor step. An unticked box that leaves a dead end (author without render) was one synthesis question, answered Recommended.

- 2026-11-21 (suno-backfill follow-ups): twice the operator answered "Other" with a doctrine - the surface is the CANVAS (a nested level + right-click detail modal, not a Library row or a new list), and a prompt study's goal is a ONE-SHOT HIT (genre-native recipes, not a technique ablation). Offer the canvas as an option for any per-item edit, and ask "what does success sound like" before offering ablation axes.
- 2026-12-13 (audio-control): licence is not one stance across media. For reels the operator takes the risk (2026-11-24); for RELEASED music masters they chose the licence-clean vendor output (Suno's own stems, credits) over locally separated stems, while keeping local separation for diagnosis. Ask licence per medium; do not carry a ruling from one to another. Every other pick was the recommendation, including a mid-build kernel semantic (remix supersedes the Board cut) - ask such a semantic once, at the gate wave, with the condition in the option text.

## Skill improvement log

- 2026-11-28 (h3-forged-path, 24 h unattended lab, 158 takes) · A research track that is meant to steer experiments gets a deadline and writes an interim file: the reference-video agent reported at hour 22, six hours after the path it pointed to was found by hand. · A tool that assembles media prints the MEASURED length of its output, not the planned one: two trims past a take's end shortened the film by 1 s unnoticed until ffprobe. · A metric is not evidence of a fault until a control shares the fault's absence: 'cropped starts are soft' came from a sharpness number that tracked framing.
- 2026-11-23 (rubric-song-trees, 3 prototype builders + 2 build builders, 8 commits) · A design whose list is DERIVED (suggestions under songs) must have its size computed on the REAL store before the waves: the scout had the facts (0 linked takes, 20 title-only matches) but the brief still pointed suggestions at songs, so real data would open with 157 loose tracks and zero suggestions - caught by the WP1 builder, fixed mid-build with loose-peer suggestions. A prototype WP0 that names acts states what each RETURNS and REFUSES (all three directions reported the same four gaps). Run lint after the Director's own fix-ups, not only after builders' (the only verify red was the Director's unused binding).
- 2026-11-23 (audio-compose-unify S3, 5 builders + Director WP0, 7 commits) · Commit the shared SHELL first and hand the parallel adopters a props report (SHELL.md) instead of the component files: two adopters built on it with zero shell edits. Measure a "reconnect" before fixing it where the brief points - it was the shell-wide FailedSlot effect deps (server-action identity per router.refresh, 41 reopens/min), not the surface named. Moving a shared bar changes the DOM path of every disabled Send, so budget a legibility re-baseline of every screen that mounts it (8 here) into the brief. Running the live lane on spark AND base in one chain and ff-ing while main was still at base removed the S2 rebase-after-gates loop.
- 2026-11-22 (audio-compose-unify S2, 3 builders: 2 parallel + a prototype builder against a committed view contract) · A WP0 that names an id/wire FORMAT greps that id's schema first: WP0 guessed `cover-*`, real ids are `cov-`+12 hex, and every coverId was silently dropped until a builder read coverIdSchema. Committing the new surface's VIEW CONTRACT (types only) before the fan-out let the look prototype and the engine build in parallel with zero drift. One real end-to-end run per new job (temp store, real sidecar) found the defect no fixture could (a master with no length is unreleasable).
- 2026-11-22 (audio-compose-unify, 3 builders + prototype, 6 commits) · Liveness rule on the ACTION path, not just the surface: two of three builder discoveries were a route/check refusing what the new seam sends (take route refuses session=""; the studio flags any non-studio takeId as "not on this server"). For every new seam that sends an existing route/act a value, the scout names the validator that will read it. Main moved twice during the final gates: run the hour-long live lane, THEN rebase and re-run only the fast gates + the spark's tests, and ff immediately after.
- 2026-11-22 (youtube-channel-fleet, 3 builders + 2 scouts, 5 commits) · A brief that names a SURFACE must name its mount point from a fresh grep in the same wave: the Calendar had become the Floor's month and the brief still said "Channels tab". Before generating vendor media for a pipeline (Suno beds), read the state machine that will accept it (length rules, per-face playback): a 60 s batch was the wrong length for a one-bed/atempo-2 film. A live test before the second package paid for itself (category, missing publish.json, brand-channel picker).
- 2026-11-10 (fable-ten, 11 Opus builders in 3 waves, one worktree, 16 commits) · A ten-idea spark held together because the WAVES were cut so no file had two owners at once (shared-file collisions: zero) and every Director-owned file was named in one RULES.md beside the briefs. Two bounces, same cause: the Director cut a scope by SURFACE and the fix lived one layer down (gate ids in the kernel's plan read; Firebase held by `_shell/session.ts`) - when a brief says "X is a door", list the file that computes X, not only the file that draws it. Resuming a finished builder with a wider scope cost a fraction of a new brief, twice. The populated fixture (package E) was the highest-leverage package: it exposed two real product bugs within the hour (the Cut monitor could not draw a non-blob plate; a false "needs a plate"), and every later capture depended on it - do the demo-data package FIRST in any visual spark. A builder that follows a registry standard over the brief (`?` -> Ctrl+/) is right; say in RULES.md that the standard wins. Scout numbers quoted in a brief as fact were wrong three times (97 literal durations was 34; 13 video sites was 14; 39 KB of Firebase was 33): label them "scout's count, verify". The live lane ran only at the end; it should have run at the first wave that touched a route.

- 2026-08-27 · Next 16 refuses a second `next dev` while :3000 is held — builders must smoke via `NEXT_PUBLIC_LOCAL_MODE=1 npm run build && npx next start -p 31xx`; say so in every builder brief. Builder briefs must forbid `git stash` explicitly (one ran it). Bridge auth = header `x-personas-local-token`.
- 2026-08-30 · A UI builder's smoke server outlived its "killed" report and held next-swc, blocking worktree deletion — before `git worktree remove`, check the builder's port is dead (`Get-NetTCPConnection -LocalPort 31xx`). Also: the harness shell cwd persists across calls — a merge run while cwd is inside the worktree merges the branch into itself ("Already up to date" is the tell); cd to the main checkout explicitly. `.ai/manifest.yaml` skills-list additions can ride a concurrent session's WIP commit when that session is already appending to the same list — say so in both ledgers.
- 2026-08-30 · Parallel builders running tree-wide gates cross-attribute failures (WP2's ratchet run caught WP3's committed lint rise; WP4 was transiently blamed) — keep requiring every builder report to split “my files” vs “the tree”, it made attribution instant. Pre-committing shared-file types (stepStore) as a Director commit before the parallel fan-out prevented the only write collision. Scout rule worth asking: “what does the consumer write on MERE hydration?” — useVersions saves an empty record on open, which killed a brief's record-existence default. The active-runs `## Active` entry can be dropped by a concurrent session's rewrite — re-read it at wrap and restate completion under Recently completed rather than assuming the entry survived.
- 2026-10-05 (platform-consolidation, 6 parallel builders) · WP0 Director commit of wire types + an explicit HTTP contract (shapes, status codes, error body) let engine, UI and a third consumer build in parallel with zero contract drift; SendMessage to running builders delivered a mid-flight decision (access header) without a rework round. Every wave answer was the Recommended option — the operator delegates shape when options are scouted. A literal reading of "keep ported, delete Live" would have shipped a static iframe; the scout's naming check (which variant is the real implementation?) was the highest-value question of the run. Promoted to Gates/Repo law this run: Turbopack-in-worktree build recipe; tree-wide probes list.
- 2026-10-05 (platform-consolidation round 3) · Giving each parallel builder its OWN scratch subdir in the brief (round 2 shared one: a builder overwrote another's capture script and rm -rf'd a mangled path) produced zero collisions across three builders. A Director audit diffing the old surface (`git show <sha>^:file`) against the chosen variant turned "it seems we don't display data anymore" into an exact restore list in one scout pass — use it whenever an operator reports lost information after a redesign.
- 2026-10-06 (ads-project-type, 4 builders, base moved 21 commits mid-spark) · Re-run the FULL suite after every rebase onto a moving base: each rebase surfaced a tree-wide probe no package could have seen (bell-doors hand-lists JobKinds; a new step-verdicts probe pinned "cut has no reporter"; gate-registry wants every regression as an npm script), and one parallel merge added a SIXTH studio step with no discipline routing — a mid-build design fork the operator had to answer. A builder's "I looked at the extracted frame" missed a 43px off-centre CTA the Director saw at a glance: a visual acceptance criterion must name the MEASUREMENT (content bbox centre within N px), not the act of looking. The operator-approved live smoke earned its cost on its first call: one of three vendor model ids copied from a reference script was invalid at the vendor, invisible to every fake-backed probe.
- 2026-10-14 (watershed-code-quality, 3 builders in the main checkout) · A design brief's own rules can contradict each other: "@gt/ui sees @gt/domain type-only" plus "JSON.parse only in the domain door" left the token pipeline no legal door - the new structure gate caught it on its first real-tree run. Check a brief's invariants against each other before dispatch. Also: a one-line `cmd /c a & echo %ERRORLEVEL%` chain prints 0 after a failure (expansion happens at parse time) - read the runner's summary line, never a chained exit code. The overlay's `vault:` still names the other machine; this run used the repo's `.vault/Spark`.
- 2026-10-22 (game-3d-assets WP1, worktree) · A node_modules JUNCTION to the main checkout makes @gt/* resolve to MAIN's packages/, so tsc/vitest in a worktree never see the worktree's package edits (typecheck:next failed on a lane the worktree added). The builder rebuilt node_modules as per-entry junctions with @gt/{catalog,domain,kernel,producers,ui} pointing at the worktree's packages. Do that at worktree creation. Also: when the main checkout is on another session's branch, land a fast-forward with `git fetch . <branch>:main` - no checkout touched.
- 2026-10-24 (audio-postproduction-research, 5 builders in one short-path worktree) · Scout traced the CONSUMERS of a
  new record but not the DELIVERABLE's entry: the explainer export died at `cutView` counting frames ("no picture to
  cut"), found by a builder, added as WP5 mid-build - apply liveness rule 1 to the output path (user action -> artefact),
  not only to surfaces. A Director WP0 contract shipped a ledger key the event door refuses (`audio.accept:`); a WP0 that
  names a key/id format needs one test through the door it will pass. A "live arming" wave must list every act whose
  purpose needs a live call (fx-line shipped dry until review). Mutant entries returned as scratch `mutants.ts` and merged
  by the Director: zero registry collisions across 5 builders. Resuming a finished builder with SendMessage for a test
  rework cost a fraction of a new brief.
- 2026-10-24 (explainer-real-article-strips) · A gate shipped green in the previous spark was red on main: its builder
  wrote the prompt LF in the worktree, a checkout gives CRLF, the parser matched only 
. **After every ff-merge, re-run
  the spark's new check:* gates in the MAIN checkout** (fresh files from git), and prove any text-parsing gate on a CRLF
  copy. Also: a fan-out of a priced act must state in the brief how the confirmed ceiling divides (a builder copied it
  to every job); one real unit at the go-gate ($2.67) surfaced a gate near-miss no fake could (rounds 1 -> 2); inline
  nested quoting mangled paths three times in one session - write scripts to files.
- 2026-10-24 (audio session, end) · The repo-specific lesson seen twice - nested shell quoting corrupting a path or an argument
  (junction targets, a .cmd, a Python regex, then a spawn that split prompts) - is promoted to Repo law above. A plan
  document is worth a verified / not-verified ledger: this session's "live" TTS, LLM chains and voice FX were all
  exercised only by fakes or fixtures, which commit messages alone did not show. When the operator redirects the whole
  session's scope, stop building, write the plan, and end - do not widen the next spark.
- 2026-10-23 (registry-feedback-loop, 3 builders, one in a sibling repo) · The brief hung an event on a function that does not exist (`planExtractCommit().promotions`); the builder stubbed it as a hook rather than invent it - liveness rule 6 should name the function for every EVENT, not just every field. Two builders hand-rolled a second reader of the sibling repo's location; name the existing reader (`lib/articles/registryRead` `manifestRegistryLocal`) in the brief. An agent shell's `npm run verify` lacks the winget ffmpeg: put the `.env.local` FFMPEG folder on PATH first (3 false reds otherwise).
- 2026-10-23 (stats-reels, 2 builders in a worktree) · Before removing a worktree, count junctions whose target lies outside it in a SEPARATE step and read the count first; build the root with `Resolve-Path` (backslashes) - a `pwd -W` root (forward slashes) never prefixes a junction's target, so every junction reads as outward and the check is noise. Also: an active-runs `BUILDING` entry went stale within the hour (its spark had landed) - check `git log main` for a sibling's WP commits before designing beside it.
- 2026-10-23 (scout-idea-artboards WP-I4) · Read a gate run's FULL failure list - a head -20 of the log hid access-only-401 behind deployment-cells and I reported the rest green. The operator's purpose doctrine (YouTube video only; notes as direction confirmations) arrived after a triage: for a generative loop, wave 1 should ask what the output is FOR.
- 2026-10-23 (night-load-band, 3 parallel builders) · `tests/mutants-unit/registry.ts` is a shared file every package's new test needs an entry in - all three builders found it red and proposed an entry they could not write. Name it Director-owned in every brief that adds a package test, and ask each builder to return its entry (find/replace/why, verified by hand) in the report.
- 2026-10-23 (scout-decision-graph, 3 builders, 4 waves) · Promoted to Repo law: a new packet/ledger source's probe rows, fixture work and sibling piles; one builder per shared CLI dispatch file. Promoted to Gates: check:bundle on main via NEXT_DIST_DIR after the ff; the landing overlap re-checked before the last package. A wave-1 contradiction (a scope pick against a firmness pick) was settled by one synthesis question; the operator's two 'Other' answers were doctrines (mandatory reason + note; a media LADDER judged per rung) and the second split the spark.
- 2026-10-23 (scout-muse, 3 builders in a worktree) · A vendor UI driver's VALUES are a liveness item: the brief chose a 4:5 poster from the project's Aspect type, and the studio page has no 4:5 radio - found on the first live still (no spend: the driver refuses before Generate). Scout the control values the driver can click (its recon comments, or a CDP read of the page) before a brief names one. A Board source binds at most 11 reason keys (packages/domain source.test) and `scout` uses all 11 - a design that adds reasons must check that first. A long-lived worker (Gravitone worker task) keeps pre-merge producer code: restart it after a merge that changes a producer's request schema, and kill the node child by pid (Stop-ScheduledTask leaves it). The registry map had no row for the scout contexts, so the subjects were read late and rewrote the brief's prompt order; search the bundle index by keyword before wave 1 when the map is silent.
- 2026-10-24 (athena-control-mcp, 3 builders + 2 Director packages, worktree) · `pipeline/unit-mutants.mts` has NO help flag: any unrecognised argument runs the WHOLE unit registry (~1h, CPU that flakes worker-lanes/publish-timers in a parallel gate run); always pass `--only <id>...`. Killing it mid-run leaves a mutated file in its scratch tree - restore it and remove the tree (junctions first) before the next run, which otherwise fails 'already exists'. Measured: `git worktree remove --force` on a tree whose node_modules entries junction to main's unlinked them without following (main 418 -> 418), but count first anyway. Briefs as scratch files paid off again: WP2 took post-WP1 amendments as an appended section. The kernel refuses non-operator actors for retry / requeueing reroute / ackLane (job.ts:316,359, job-queue.ts:112) - a design that hands an agent those verbs must widen the kernel, not just the door.
- 2026-10-24 (scout-storyboards, 5 builders) · The scout reported a policy (idea door names rule) from a COMMENT; liveness rule 6 (a policy exists only if something computes it) caught it at review, not at scout time - ask the scout to name the function. Briefs said "drive a fixture packet" but the Board reads the real side only: scout the route's port SIDE before writing a drive step. Promoted to Gates this run: exit codes through pipes + no amend on main; mutant entries not at the tail.
- 2026-10-25 (scout-vision S1, 2 builders, worktree) · This repo mixes CRLF and LF: a Director's scripted replace that did not ASSERT its match count silently missed on CRLF (types.ts) and a field shipped under the old name; every scripted edit asserts count==1 and normalizes line endings. Git Bash heredocs failed twice on prose with quotes - write edit scripts with the Write tool and run them. A compound spark (operator picked every scope item) staged as gated stages in one spark kept wave 3 focused on S1 only; asking at each stage's gate defers questions until the earlier stage has taught something.
- 2026-10-25 (scout-vision S2, 4 builders + Director packages, worktree) · `node pipeline/unit-mutants.mts` run from INSIDE a spark worktree creates a nested `.claude/worktrees/mutants-unit` worktree there; after removing the spark worktree, `git worktree prune --dry-run -v` then `prune` (it only drops entries whose directory is gone). WP0 stubs that export no ModuleMigrations kept kernel.test green while the kernel builder ran in parallel (a stub migration would have failed the DECLARED-set check). Holding a UI package's commit until the lib package whose stub it calls has landed avoided a committed state where the real Library feed throws.
- 2026-10-25 (scout-vision S3, 3 parallel builders) · Worktree hygiene, both traps hit in one cut: `git worktree remove --force` LEFT the directory behind (the nested `.claude/worktrees/mutants-unit` that unit-mutants creates inside a spark worktree survived), and a failed `git worktree add -b` still CREATED the branch; the junction script then wrote 416 junctions into a plain directory. Fix used and to repeat: guard the junction script on `<wt>/.git` being a file; before `remove`, unlink EVERY reparse point under the worktree (deepest first), then remove, then `test -e` the path; re-add on an existing branch without `-b`. Three packages that import each other (doors <-> cast door <-> readers) landed as ONE commit naming them, rather than a split whose middle states do not build.
- 2026-10-29 (audio-agent-studio, S1 + S2, 9 builders in one reused worktree) · A spark composed from a hackathon fusion must scout the MECHANISM behind each fused claim first: "e1's LLM takes vague directions" was a 150-row keyword table, and saying so in wave 1 changed the architecture. A new outside CALLER is a liveness item: trace route guard -> principal resolution under every posture the operator runs (DEV_AUTH resolved the dev fixture before any bearer, so /api/mcp refused the studio agent's token; fixed bd04de78). Run the full `npm test` probes at the FIRST package commit, not only test:unit: gate liveness (check:score orphaned since a merge) and hook-coverage (a new hook) surfaced only at the end. Never `source` a hackathon seat's `.hackathon/env.sh` for gates: it built foundry store paths from an unexpanded `$(...)` and failed 16 probes; use the overlay env. A local-band render with `.hackathon/instruments.local.json` missing used to fall back to scipy synths silently (refused by default since 5ecd39b4) - copy that file into any worktree that renders.
- 2026-10-29 (suno-advisor, 6 builders + Director packages, worktree; research spark that became a build) · A research
  question ("can we hear a Suno track?") answered by one web agent + one code scout in parallel BEFORE wave 1 shaped
  the whole design; the vault's own prior experiment (20 Gemini reads) was the strongest evidence and was found by
  reading the vault, not the web. A WP0 that pre-wired every shared seam (host capability type, stub server actions,
  stub lib modules with final signatures, the variants table, the one derivation fold) let 3 backend + 3 variant
  builders run with zero file collisions. Promoted to Gates this run: tsconfig ownership; the arrival check (load the
  suite, call the dependency). A new text turn class has six homes (types, router PLAN, kernel router table, provider
  refusals, ledger turns MEDIA, .ai/use-cases.json) and a new regression gate three (gates.mts, verify:serial,
  gates.yml) - name them in the brief. Junction-safe worktree removal: unlink every link first (509 here), count main's
  node_modules before and after.
- 2026-10-29 (suno-advisor follow-up, owner test on a real take) · A door on a VENDOR ANSWER was written from the schema
  and never met a real answer before ship: the first full-length Suno take showed the listener's timeline 2-9% long and a
  2 s door refused three BILLED reads. Tune such a door on recorded real answers, keep the raw answer of every refusal, and
  make the live smoke use a full-length real input, not a 17 s clip. Owner verdict: analysis parked for a rethink.
- 2026-10-30 music-clip: landing overlap must include the BASE's lag - local main 100 behind origin with operator WIP in files that gap touches blocked the ff although every brief file was new; check `git diff --name-only main origin/main` against `git status --short` at the go-gate. Also: a docs builder briefed to report contract inconsistencies caught 3 wire gaps while the code builders were still running.
- 2026-10-30 music-clip (2): a creative-output spark must research the QUALITY BAR before wave 1, not only feasibility - the dialog accepted 'pure web tech' with no reference for what good looks like and Board B shipped a slideshow; after three research passes + rendered treatments the operator picked within one board. Also: check the render HARDWARE path at scout time (headless Chromium could reach the GPU all along; the reused strips flags turned it off).
- 2026-11-07 (track-mirror-studio, 3 builders in one worktree) · A brief that lists owned files must also say where a builder's UNNAMED new files go: two builders each created `_cover/upload.ts` and one overwrote the other; a per-package folder (`_cover/desk/`) ended it. A WP0 contract returning `Result` from Server Actions is wrong in this repo: React drops an AppError at the action boundary, the acts return `ActionResult` (app/_server/actionCore.ts). `import "server-only"` in a store a producer imports fails producer-registry-loads. The Director committed WP0 with lint red by reading the gate after the commit: run the gate, read its code, then commit, never in one breath.
- 2026-11-05 (yue2-song-lab, S1 4 + S2 5 builders, contests x2) · WSL seam, measured: `wsl.exe -d <d> -- cmd` hands the line to the login shell (use `--exec`); wsl.exe drops backslashes in unquoted args; killing the Windows relay does NOT end the Linux tree - only a launcher that dies on stdin EOF (Node holds the pipe) does. A process count read off `pgrep -f <argv>` is not evidence: list pid/ppid/pgid/comm (setsid parents and pre-exec forks carry the same argv) - a Director diagnosis built on it was wrong and a measure-first brief caught it. Claude Code's memory reaper kills long live loops when WSL holds page cache (no .wslconfig: vmmemWSL 25 GB, 19 GB cache); cap WSL before a GPU spark, and after a reap list by command line - the reaper kills the parent shell, the script keeps running. A live check must drive the DEFAULT path (WP1's ab-window check passed --start and skipped the onset code that crashed later). Contest `refine` yields one variant per seat; for "3 variants of the winner" a new contest staging the winner under data/current/ worked.
- 2026-11-10 (suno-covers): a new producer has a closed-enum home no brief named - `packages/domain/src/run.ts` `PRODUCERS` (`Bound.name` is a `ProducerName`); WP0 owns it with the lane. And a vendor route is found free by a body the vendor must refuse BEFORE spending (an out-of-range field -> 400 names the field; 404 = no route) - no spend, no guessing.
- 2026-11-20 (character-cores): Phase 0 step 4 was skipped in practice - the lint ratchet (red from an agent commit an hour earlier) and tokens:check (red from the canvas port) surfaced at WP0/WP2. Run `npm run lint:ratchet` and `npm run tokens:check` at Phase 0 and name a red one in the gate question.
- 2026-11-20 (device-metadata-sync): two parallel builders editing the same file (lib/production/ops.ts, state.ts) leaked hunks into each other's commits twice, leaving intermediate commits that do not typecheck. When two packages touch one file, sequence them or have the Director pre-wire the shared hunks; per-file staging does not separate hunks.

- 2026-11-16 (audio-distribution, 4 builders in one worktree, 9 commits) · A wave question offered a data source ("kept Suno takes in the sound store") that held zero rows - liveness rule 2 covers data a QUESTION offers, not only fields a design reads: count it before writing the option. The Director guessed fixture loudness in the wrong direction (assumed hot Suno masters; measured -14.9..-16.3 LUFS) - leave a number null until the trial that measures it lands. New cx-screen ids need `LEGIBILITY_UPDATE=1 LEGIBILITY_SEED=1 LEGIBILITY_SCREENS=<ids>`, and a dashed border must hold 3:1 - say both in any brief that adds a screen. On arrival, typecheck missed an inherited red golden-path probe (runs-live suno) that only the full `npm test` showed; diff head against base before calling a red probe your own.

- 2026-11-17 (studio-to-release, 6 builders in one worktree, 16 commits) · Four seams no brief named, each found by a builder or a gate: (1) a client island must not import a Server Action file by value (it drags the action's zod door into the client chunk - client-closure); pass the actions as props from a server parent, or import() on press; (2) a new studio node kind also needs a `ctx.slot(kind)` call in `_view/Card.tsx`, or it never draws; (3) a new MCP op needs a family whose description stays under 240 (read and launch are full - songlab and release have their own); (4) every `localStorage.setItem` is walked by identity-and-writes and must be on the owner's evicted or exempt list. And: the studio view and the wizard break by WINDOW width, so a layout that sets them side by side needs container queries. The unit-mutant runner's `--only` takes space-separated ids after ONE flag.

- 2026-11-18 (reel-studio, 4 Opus builders in one worktree, 5 commits) · WP-0 as CODE (types + throwing stubs + a filter that kept the Board green) held four parallel builders with zero contract drift. Driving the REAL side end to end on temp stores (import -> verdict -> upload -> receipt/confirm -> `workers/runner.mts --lanes box.render --once` -> slots) found what no gate saw: blank players, and that a queued job needs a worker on its lane in any walk. Text the UI shows about existing media (titles, hooks) comes from that media's own notes, never the Director's memory (the first manifest named Senna an all-time leader). A running `next dev` writes `.next-*/types` into tsconfig and tsc then errors: stop dev servers and revert tsconfig BEFORE the commit-gating typecheck, and read its exit code (a chained `&&` with output piped committed past an error).

- 2026-11-21 (canvas-agent, 2 builders + Director WP-0/WP-3, 10 commits) · (1) An MCP family tool's description is its lead plus every op name verbatim under the 240 cap: new ops for a NEW surface get their own family in WP-0 (gt_canvas), never a seat in read/launch - the scout had even reported the release/songlab precedent and WP-0 still missed it. (2) Builders reported a UI green that the live lane then failed twice: text hidden with font-size:0 reads as 0px text to the 12px type floor (drop the word from the DOM, keep it as aria-label/title), and a dashed --hair-3 border on an absence tile is under the 3:1 mark floor. A builder that changes a rendered surface runs `studio-routes.live -g <route>` and the legibility screens it added, not only cx captures. (3) A disabled @gt/ui Button always misses the floors: record it under the 2026-10-15 ruling (`route:<url>` + screen keys, [aria-disabled=true] only), never restyle the kit Button per screen. (4) A proposal an agent files must parse through the SAME zod door as the screen's Server Action: move the schemas out of the "use server" module first (it may export only async functions).
- 2026-11-21 (suno-backfill follow-ups: 3 ideas, 3 builders + Director WP-0/B1, 6 commits) · The target landed on main MID-DIALOG: the lanes prototype the wave-1 split was designed around (a foreign worktree with uncommitted canvas files) merged as ccf8131a between wave 1 and wave 2, and its worktree vanished. Re-run `git log --oneline -5 -- <target paths>` and `git worktree list` before EVERY wave that asks about a collision, not only in Phase 0 - the collision answer was moot by wave 2. Also: a compound invocation (three ideas) ran cleanly as three idea notes sharing waves of mixed questions (A/B/C headers), one gate question per idea.
- 2026-12-06 (robot-repertory): a builder rules file said a trailing `// drop:` comment satisfies `check-errors`; the checker counts the catch unless the marker is INSIDE the handler (`.catch(() => { /* drop: why */ })`). Two of four builders tripped. State the inside-the-handler form in every builder brief.
- 2026-12-06 (robot-repertory): two packages specified apart contradicted each other (a freeze gate at 0.4 s and a stage whose held pose moves 3.6 px); every package was green alone and only the end-to-end run on a temp root showed it. For a new lane, the Director runs the whole chain on the fixture BEFORE the last package commit, and a brief that defines a detector names the motion it must see in the sibling package.
- 2026-12-13 (audio-control, 4 builders + Director WP-0, 9 commits) · (1) The deep scout of the TARGET's real path changed the design: the production cut runs only dialogueMix (narrationMix was a near-miss), line x/direction were never filled, SFX never reached the video - scout the consumer's actual call chain before wave 2, not the module names. (2) A SQL CHECK that enumerates a domain enum (production_cuts.state) means a table rebuild migration for one new state; grep the schema for the enum's literal list in WP-0 and brief the rebuild. (3) `calendar.live.spec.ts:64` is date-dependent: it failed on the base too on 2026-12-13 (two gridcells for one day); a live-lane diff must rerun a "new" failure on the base before blaming the spark. (4) Repo-wide gates were deferred to the end because four builders' half-written files were in the tree; the bundle gate was the only red and the dynamic-import rule above would have prevented it.
