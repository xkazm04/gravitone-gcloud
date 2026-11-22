# Verdict - 2026-11-22-part-editor

Judge: claude-opus-5-5 (the caller; the same family as one seat, so the judge may favour that family). Read `pool.md` blind; premises were checked at their anchors at 242e8621 before value was scored.
Seats: codex gpt-6.1-sol@xhigh, claude opus-5-5@xhigh, agy gemini-3.8-flash@high (the Google seat was downgraded because gemini-4-argon is not installed on this machine). 21 proposals: 15 from round 1, 6 fusions from round 2.

## Premise checks (observed in code)

- **P06/P16/P20:** `effective()` keeps only `act === "op"` rows (packages/kernel/src/parts/core.ts:59-63). `partTrail` is `effective(...)` (driver.ts:81-83), so a job's landing never reaches the view's trail. `fixtureWorld/land.ts:25-27` says the job line exists "so the trail says who made it". The editor draws only `view.ops[0]?.label` as the undo label (E/PartEditor.tsx:148). Premise: **true**.
- **P07/P17/P21:** `bind-fact` checks only that the id is a fact card in the notebook, whatever its scope (K/fixtureFrames.ts:162-164). `framesVerdict`'s only sourcing test is `factId === undefined` (lib/parts/verdict.ts:100). Premise: **true**.
- **P01:** a single "accept over the gate" button waives every blocking finding (E/Document.tsx:197). The premise is true, but P01's remedy turns the waiver into a hard block, which reverses the recorded decision "Not a hard block, deliberately" (lib/script/versions.ts:121-131). Premise: **partly**. P18's form (list every finding; the override stays a choice) keeps that decision.
- **P13/P18:** Frames derives explainer units from `explainerRender(adopted)`, the candidate's own beats, on both sides (K/fixtureFrames.ts:83; lib/producers/frames.ts:155). `sourceMoved` compares candidate ids (K/fixtureFramesView.ts:205). The explainer `Beat` has no id (lib/script/types.ts:21-28), and `unitId` falls back to `at` (lib/frames/picture/unit.ts:101). So an accepted recalibration under the same candidate never reaches Frames, and a retime renames the unit. Premise: **true**.
- **P08:** the MCP door has `part_receipt` and `part_act` only (app/_server/mcp/tools/launch.ts:150,160). Premise: **true**.
- **P10/P14/P19:** `composeInputSchema` has no parent field (packages/domain/src/produce.schema.ts:75-84). short-form-clip is admitted at [15, 60] s (lib/script/validate.ts:80). Premise: **true**.
- **P05:** assumes the client runs every kind's `apply`/`verdict`, but those are server-only modules (K/kinds.ts:1 `import "server-only"`). The cross-part blind spot it names is real and is better addressed by C3b and S1. Premise: **partly**.

## Triage

| id | title (short) | premise | value | conf | effort | score | peers | fate |
|---|---|---|---|---|---|---|---|---|
| P06 | job landings on the trail, diff, revert | true | 5 | 4 | M | 12.5 | 9 | **C1 lead** |
| P16 | fusion: stage + land deltas, revert | true | 5 | 3 | M | 9.4 | - | C1 member |
| P02 | visual before/after diffs | true | 4 | 3 | M | 7.5 | 5.5 | C1 member (colour rules dropped: the shape goes in @gt/ui) |
| P20 | selective per-plate/layer restore | true | 4 | 3 | M | 7.5 | - | **L2 lead** |
| P07 | grade travels at read time | true | 5 | 5 | S | 25 | 9.5 | **C2 lead** |
| P03 | bind plates and cues to claims | partly | 3 | 2 | M | 3.8 | 4 | folded into C2/S1 (cue motifs have no identity yet) |
| P12 | show the revision before accept | true | 5 | 4 | S | 20 | 8 | **C3a lead** |
| P18 | fusion: accept as production-wide | true | 5 | 4 | L | 8 | - | split into C3a + C3b |
| P01 | itemized waivers | partly | 4 | 4 | S | 16 | 5.5 | C3a member (as a list of waivers, not a hard block) |
| P13 | accepted revision reaches Frames | true | 5 | 4 | M | 12.5 | 8 | **C3b lead** |
| P09 | claim footprint and doors | true | 4 | 4 | M | 10 | 8 | **S1 lead** |
| P21 | fusion: script vs cut claim reach | true | 4 | 3 | M | 7.5 | - | S1 member (accepted-script use kept separate from picture use) |
| P17 | fusion: reconcile descopes and rewrites | true | 4 | 3 | M | 7.5 | - | split across C2, C3b, S1 |
| P08 | agents edit via the op log | true | 4 | 4 | S | 16 | 6 | **S2 lead** |
| P19 | fusion: derived Short with its contract | true | 4 | 3 | M | 7.5 | - | **S3 lead** |
| P10 | spin a Short with lineage | true | 4 | 3 | M | 7.5 | 7 | S3 member |
| P14 | Short from one claim | true | 4 | 3 | M | 7.5 | 5.5 | S3 member |
| P04 | format contracts, WPM | true | 3 | 3 | M | 5.6 | 4.5 | S3 member (generic WPM presets dropped) |
| P11 | cut credentials (C2PA-shaped) | true | 5 | 2 | L | 4 | 5 | **L1 lead** |
| P15 | cut with editorial evidence bundle | true | 4 | 2 | L | 3.2 | 5 | L1 member |
| P05 | cross-part ripple simulation | partly | 3 | 1 | L | 1.2 | 2 | dropped |

**Score** is value × confidence divided by the effort weight (S = 1, M = 1.6, L = 2.5).

**Cross-seat agreement, the strongest signal:**
- All three seats independently proposed "see what the model changed" (P02, P06, P12).
- All three proposed "claims follow into the picture" (P03, P07, P09, and the downstream half of P13).
- Two seats proposed the derived Short (P10, P14).
- Two seats proposed the evidence export (P11, P15).

**Overruled peer scores:**
- P11 (peers 5) is kept as a leap. It is the payoff the trail and the claim standing make cheap.
- P01 (peers 5.5) survives only inside C3a.

## Left out

- **P05, ripple simulation:** it is built on client-side evaluation that the server-only kind modules refuse. Peers rated it 2. C3b and S1 cover the real cross-part problem it names.
- **P01 as written:** a hard block reverses versions.ts's recorded "not a hard block" decision.
- **P03's cue-motif binding:** score cues carry no claim identity to bind to. That is a design question for a later hunt.
- **P04's WPM presets:** generic, and S3's contract already measures words against `floor(s × wpm / 60)`.
