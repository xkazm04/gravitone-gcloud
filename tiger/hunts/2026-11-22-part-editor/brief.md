# Territory dossier - app/(studio)/projects, packages/ui/src/components/part

Commit: 242e8621 - written 2026-11-22

P = `app/(studio)/projects`, E = `P/[id]/[part]/_edit`, K = `P/[id]/_part`.

## Why this area

The README sells Gravitone as "one production walked through five steps: Research, Script,
Frames, Score, Cut" (README.md:16-22); since the Phase 4 rebuild those steps are **parts** of a
project's plan, edited at `/projects/<id>/<part>` (docs/next/migration-plan.md:103, "six studio
steps become Parts"). It is the place a production is actually made rather than scheduled.
Hunt evidence (`tiger.mjs hunt`, 180 days): `app/(studio)/projects` heat 48, 393 commits, 114
files; 148 commits in the last 90 days on P + the part components (`git log --since=90.days`).
The operator picked this area over Scout and Audio when asked on 2026-11-22.

## Who uses it, for what

uat Characters (`uat/characters/*.md`): solo explainers (Dani, Nadia, Kwame), a Shorts
deriver (Lena: one claim, one hook, one payoff, <=45 s, from a longer argument), a kids' STEM
pair with a reviewer (Hana), a brand launch marketer with a junior (Amara), an indie game
trailer (Marco: chooses each beat from his own capture), a true-crime podcaster (Owen: order and
the reveal), a standards editor (Priya: "says nothing the research does not support"), and an
evaluating channel owner (Ben: abandons AI tools "at the point he could not tell what the model
had changed"). The recurring job: get from a topic to a finished cut **while being able to see
and trust every change a model made**, and know what it will cost before it runs. No uat run
covers the rebuilt screens: the only runs are `uat/runs/2026-08-12-rebalance/` and
`2026-09-05-compose/`, both before the 2026-10-16 rebuild.

## What it does today

**Flow.** `/projects/[id]` is the Plan (Server Component, P/[id]/page.tsx:31-53): composition
list left; title, totals, plan per resource and Launch (receipt then confirm) right
(P/_plan/Plan.tsx:3-15). Each plan row's door opens `/projects/<id>/<key>` when its kind has an
editor; a gate's door is its Board packet once it exists (P/_plan/doors.ts:1-18). The part page
calls `serverPart().loadPart`; an unplanned key or kind without editor is a 404, never a fixture
fallback (P/[id]/[part]/page.tsx:1-6,33-38).

**Parts.** A part is one line of the plan; a work part stores `option` and `units`, its state is
derived, never stored; gates (`matrix-cull | pick | packet-review`) and the slot are parts too
(packages/domain/src/part.ts:7-20,27,38-49). 11 editor kinds: research, script, frames, motion,
score, cut, words, render, article, strips, voice (packages/domain/src/partView.ts:41-49). Faces
by discipline: research = notebook | beats | ads; script = document | trailer | ads
(partView.ts:57-71). Routing: E/PartEditor.tsx:170-176 -> E/Research.tsx:16-20,
E/Script.tsx:14-19, or `LaterEditor`, one lazily fetched chunk per kind via `use()` with no
Suspense boundary (E/editors.tsx:7-28). Server registry: `LATER`, one pure `KindModule` per kind
(seed, apply, label, verdict, acts, units, land, data, fromRecords, toRecords) (K/kinds.ts:56-103).

**Editors.**
| Editor | What the user does | Producer |
|---|---|---|
| Research | Notebook: keep/descope, deepen cards, follow-ups, confirm scope (E/Notebook.tsx:3-10). Beats: one variant per slot, compose the spine (E/Beats.tsx:3-7). AdsBrief: seven fields + idea well (E/AdsBrief.tsx:3-9) | text turn (lib/producers/research.ts:48-55) |
| Script | Document: adopt candidate, restore versions, accept a recalibration, incl. over the gate (E/Document.tsx:3-10). Trailer: beat cut, connectors, structure check (E/Trailer.tsx:3-10). Scenarios (E/Scenarios.tsx:3-7) | compose / recalibrate turns (lib/producers/script.ts:33-42) |
| Frames | canvas drag/resize, layers, a direction pass as a proposal to accept/discard (E/Frames.tsx:3-8); ads face = take grid (E/Takes.tsx:3-7) | imaging router (lib/producers/frames.ts:37-49) |
| Motion | per-unit direct / render clip receipts, accept; movers drawn over the plate (E/Motion.tsx:3-9) | Leonardo i2v; Wan dry only (lib/producers/motion.ts:27-34) |
| Score | drag/trim cue spans snapped to scene marks; cue takes (E/Score.tsx:3-9, E/CutClock.tsx:10-11) | ElevenLabs (lib/producers/score.ts:28-45) |
| Cut | monitor + lanes, nudge +-50 ms, seven-check finish line, mp4 export (E/Cut.tsx:3-9,123-127) | ffmpeg (lib/producers/cut.ts:36-53) |
| Voice | lines x takes, record a line (live-armable), voice FX (E/Voice.tsx:3-13) | ElevenLabs TTS (lib/producers/voice.ts:32-49) |
| Words, Render, Article, Strips | album words / poster render / explainer article and strips | **no producer bound** (K/real.ts:53-85) |

**Data path.** One switch, `GRAVITONE_PRODUCE_SIDE` (real default; fixture moves Plan and
editors together) (P/_port/port.ts:52,106-108; K/port.ts:28,46-48). Fixture = in-memory on
`globalThis`, every act dry (K/fixture.ts:32-47). `ProducePort` 19 verbs (P/_port/contract.ts:93-113);
`PartPort` = loadPart, opPart, undoPart, actReceipt, act (K/contract.ts:1-29). Real part side:
reads the kernel store via `sceneOf`/`viewOf`, writes through `writePartIn`, an append-only op
log (K/real.ts:102-123); every write opens any gate whose part is now READY (K/real.ts:92-101);
an act drives its job in process up to 2.5 s, longer shows `running` (K/real.ts:49,148-170).
Spend: `LIVE_ACTS` = `voice:record-line`, `voice:fx-line` only; every other part act is dry by
decision (K/actMode.ts:1-8,22-36). Receipt token digests rev, act, option, units and target, so a
stale confirm returns a fresh receipt (K/kinds.ts:162-164; K/real.ts:174-194); a repeated act on
a unit with a live job is that same job (K/real.ts:177-178).

**What it does unusually well** (the strengths to evolve):
- Every edit is an op at a rev; a stale rev returns a conflict with the current view, never a
  silent re-apply (E/PartEditor.tsx:9-13,84-88).
- Undo appends an inverse, refused when a job rewrote the field since (partView.ts:13-16;
  packages/kernel/src/parts/core.ts:82).
- Verdicts are computed server-side, one way on both sides (K/kinds.ts:56-60, lib/parts/verdict);
  READY alone opens the gate packet (partView.ts:17-18,75-79); unknown state draws as blocked
  (packages/ui/src/components/part/part.ts:8-12); `unmeasured` never shows as pass (E/Findings.tsx:3-7).
- Provenance chips carry model, vendor and cost (E/FramesInspector.tsx:111; E/AdsBrief.tsx:143).
- One receipt flow for Plan and parts, ceiling field, stale re-price (P/_plan/receipt.tsx:3-12).
- Acts that cannot run yet draw as needs, not buttons (E/PartEditor.tsx:140-144).
- Polling only while a job runs, never overwriting a field being typed (E/walk/useReread.ts:3-14).
- A drag is local until pointer-up, then one op (packages/ui/src/components/part/FrameCanvas.tsx:7-11).
- A part loads only the editor it draws (`5f08f729`, E/editors.tsx:7-12; bundle budget in
  pipeline/bundle-budget.json).

## Measured state

All re-run 2026-11-22 at 242e8621 unless marked.
- Unit tests: 32 files, 433/433 pass, 31.5 s - `GRAVITONE_STORE_PATH=<tmp> GRAVITONE_PRODUCE_SIDE=fixture
  GRAVITONE_DRY_ONLY=1 npx vitest run <32 files under tests/next-server/ + packages/ui/test/components/{part,frame-canvas}.test.ts>`.
  Live specs exist but were not run: tests/live/{part-editors,part-finish,part-frames-motion,produce,produce-real,proof-frames,legibility,studio-routes}.live.spec.ts.
- Size: E 31 files / 5009 lines; K 32 files / 5098 lines; part components 8 / 644 (`wc -l`).
  Over 300 lines: K/fixture.ts 395 (cap 400), K/fixtureFrames.ts 385, K/fixtureCut.ts 345,
  E/CutClock.tsx 323. Architecture review: 3,273 of K's lines are in 13 `fixture*.ts` files and
  `lib/`, `pipeline/` may not import `app/`, so no CLI or worker can call these modules
  (docs/next/architecture-review-2026-11-08.md:205-232, measured 2026-11-08).
- Narration gate: `node pipeline/check-narration.mjs` -> 0 long title=, 0 Hint over 12 words.
- Real readers: all 11 kinds have one; producers bound for 8 of 11 (render, article, strips unbound).
- Screens: pipeline/cx-screens.mjs has 16 part-* screens; none for words, render or article.
- Registry map (.ai/registry-map.json, read via node): 13 recorded deviations across the 7
  contexts, among them: quality-gates - one "accept over the gate" click waives every violation
  (E/Document.tsx:198); platform-format-adaptation - the four derived-short checks are not shown
  (E/Document.tsx:260); review-iteration-loops - a section revision sends only an index and free
  text (E/ScoreTakes.tsx:75); video-assembly - Render's poster preview uses fixed seed 7, default
  params, no look, unlike the export (E/Render.tsx:52 vs lib/sound/mv/render.ts:223-227);
  video-assembly - the turn mark derived twice (K/fixtureScore.ts:65 vs K/fixtureCut.ts:143);
  evidence-bound-visuals - the bind edit reaches only texts (packages/domain/src/partView.frames.ts:212);
  test-harness - 7 of 19 ProducePort verbs never driven (tests/next-server/produce-fixture-parity.test.ts:1).
  Conformant: production-pipeline-phasing at E/Cut.tsx:98 and P/_port/fixtureRead.ts:115.
- Usage, latency, cost per part: not measured. Fixture prices are "a placeholder nobody
  measured" (P/_port/fixtureData.ts:22).

## Recent history

(`git log --since=90.days -- P packages/ui/src/components/part`, 148 commits)
- 2026-10-15..18 Phase 4 rebuild: Plan/Compose/Runs/receipt (`990454a5`); part workspace +
  research/script on the real kernel (`99a23228`); part records, server-side undo, verdicts, gate
  packets (`e54e14fe`); frames, motion, score, cut, album and explainer parts (`87ded901`); v1
  shelf/wizard/studio retired behind redirects (`6d24d9b8`). Part editors "rebuilt in the kit
  (owner ruling 2026-10-16) on one workspace frame" (migration-plan.md:~517).
- 2026-10-24 voice + MCP agent door (`d27b75b5`, `6c7d00a7`). 2026-10-24..25 ~100-commit fix sweep:
  controls pressable mid-write, fixture/real parity, canvas pointer fixes, per-frame re-render (`bebbd01f`).
- 2026-11-08 Flux 2 removed (`48e66d4c`). 2026-11-09..17: cut finish rule written once (`d260b419`);
  part screen gains gates, slots, next, work in flight or failed (`079ad61b`); one editor per load
  (`5f08f729`); loading frames and 404s (`cfe93df3`); photograph pass (`85976806`); Empty states
  and one left column (`d5ba2f51`).

**Rejected / retired - do not re-propose:**
- Explainer article + strips features reverted (`921cc7db`, 2026-10-24): "off the session's goal
  and the strip quality was not acceptable." The spark idea
  `.vault/Spark/ideas/explainer-real-article-strips.md` is `status: dropped`; within it the
  operator rejected a motion-picture segment for the explainer and chose the foundry strip over an
  imaging still.
- The v1 studio stepper, `/studio/[projectId]`, the v1 shelf and wizard, and the Pipeline canvas
  are retired (migration-plan.md:69,490,523,649); do not bring back a step rail as rows
  (docs/next/design-baseline/PLAN.md).
- Explanatory prose on screen (CLAUDE.md "The app does not explain itself"): no paragraphs, no
  explanatory slots on shared components, Hints <= 12 words.
- Making every part act live: dry-by-default except voice is a decision (K/actMode.ts:1-8).

## Known limits and open questions

- Render, article, strips: no producer bound (K/real.ts:53-85); article/strips can only be made at
  run level on the Floor.
- Voice and Wan clips are dry-only; the receipt has no field for a part held by preflight; the
  project ceiling is copied per job, not pooled; imported v1 asset ids resolve nowhere
  (migration-plan.md:537-541).
- Script recalibrate walks v1's three fixture renders; a composed candidate's chain "is not yet
  recalibrated" (lib/producers/script.ts:43-45). The ReceiptSubject is "Asked of the Director"
  (E/PartEditor.tsx:49-50).
- Words producer: the album has "no track link of its own until projects import" (lib/producers/words.ts:19-21).
- "Button pending reached one more act only (the rest share one busy flag across several
  buttons)" (`85976806` body).
- The fixture modules carry the domain logic (verdicts, seeds, apply) in `app/`, so nothing
  headless reuses them (architecture review P3).
- Open: does a part show *what changed between two runs of a producer* (Ben's question)? Is there a
  path from a gate verdict back to the claim/beat it rests on across parts (Priya's)? Neither is
  measured.

## Constraints

- Next.js 16 App Router, React 19.3, erasable strict TypeScript, zod at one door (`@gt/domain/door`),
  `AppError`/`Result`, state machines as data; packages `@gt/catalog < domain < kernel < producers`,
  `@gt/ui` over `@gt/domain`; 400 lines per file, hard.
- Every surface uses the `@gt/ui` vocabulary (packages/ui/src/components/INVENTORY.md); a missing
  shape is added once to `@gt/ui` with a `/kit` specimen. Rendered prose rules above; a11y text is
  never removed.
- Spend: every vendor job is priced through a receipt first; DRY is default and
  `GRAVITONE_DRY_ONLY=1` forces it; an agent never spends (docs/mcp.md). No proposal may need live
  spend to verify.
- The operator's store `foundry-out/gravitone.sqlite` is never opened by tests or dev servers.
- Both sides (fixture | real) must keep parity; tests in tests/next-server/*parity*.
- Out of scope: Scout, Audio/song lab, Board, Floor, Ledger internals except where a part hands to them.
