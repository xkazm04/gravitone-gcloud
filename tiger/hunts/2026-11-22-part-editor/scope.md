# Scope - part editor (2026-11-22)

**Thesis:** make the part editor the one studio where you can see exactly what the machine changed and what the film rests on. The op log and the claim links the parts already store become a visible, revertible trail. The research's standing *now* becomes the thing every downstream gate reads.

Order = dependency, then score. Every item: both sides (fixture | real) in parity, DRY only, check:narration at 0, @gt/ui shapes with /kit specimens, no new prose.

## Core

**C1 - Job landings on the trail, comparable and revertible** (P06 lead; P16, P02) - M
- **Outcome:** every write to a part is listed in order: operator ops, agent ops and job landings. Each shows who made it (job id, provider, model, dry or live). Opening a landing shows what it changed in the work's own terms. Two landings of one act can be compared. A landing can be reverted as an ordinary op, and ⌫ puts it back.
- **Mechanism:**
  - Kernel `partHistory` and `recordsAt`, built over the existing `part_ops` before/after values (no migration).
  - A `diffPart` that runs the kind's own view over two record states, with one keyed structural differ.
  - A `revertPart` that applies planUndo's digest check, names the writer when it refuses, and refuses on gate culls.
  - A new @gt/ui trail shape.
- **Verify:** a parity test on both sides.
  - After two dry render-plate acts, the history holds two land lines by their job ids.
  - The u2 diff touches only u2.
  - A revert leaves the record digest equal to its `before`, and ⌫ restores the landing.
  - A revert after a set-subject is refused with the writer named; a revert of a cull is refused.
  - A cx capture of part-frames-assembly passes the legibility lane.

**C2 - A figure's citation carries its card's standing at read time** (P07 lead; P03, P17) - S
- **Outcome:** a figure bound to a card that is descoped, broken or low-graded no longer counts as sourced. The frames verdict names it, the gate does not open on it, and the bind picker greys out cards that are out of scope.
- **Mechanism:**
  - `standingOf(records)` lifted into lib.
  - `framesVerdict` gains codes `figure-descoped` and `figure-weak`.
  - `bind-fact` follows sceneSpec's low-figure rule.
- **Verify:** a parity test.
  - Bind f1 and descope it: the verdict is working with `figure-descoped`, and no packet opens.
  - Restore it: the verdict is ready.
  - Drop it to low: `figure-weak`.
  - Bind to a descoped card: refused.

**C3a - See a script revision before accepting it; waive gate findings by name** (P12 lead; P18 parts 3-4, P01) - S/M
- **Outcome:** the staged block shows, beat by beat, what the revision does: kept, rewritten, retimed, cut or added, with its cards before → after, its chain breaks, the model's refusals and the cost. Accepting over a blocking gate lists each finding it waives. The version records each one, and the rail reads "override · N". It remains a choice, not a hard block (versions.ts:121-131).
- **Verify:**
  - A planted rewrite, a retime, a deletion and an attribution change all appear before accept, and opening the comparison leaves rev unchanged.
  - accept-over-gate with fewer than all the blocking findings is refused; with all of them, the findings are stored on GateOverride.
  - A simulated version shows weights only, never prose.

**C3b - An accepted revision reaches Frames without losing work** (P13 lead; P18 parts 1-2) - M - after C3a
- **Outcome:** after accept, Frames reads the accepted text. A unit whose line changed is marked stale and keeps its plate. A unit whose beat only moved keeps all its work.
- **Mechanism:**
  - `effectiveChain(records)` in lib/script, read by the view, the fixture and the producer.
  - `sourceDigest` replaces the candidate-id comparison.
  - Explainer beats get a stable `beatId` from compose onward; legacy beats match by timecode only when unambiguous.
- **Verify:**
  - Rewrite B2 and retime B4 under the same candidate.
  - B2's unit is stale and its blob is unchanged.
  - B4's plate blob and layer coordinates are digest-equal to before.
  - A second rederive writes nothing.
  - A frames receipt priced before the accept comes back fresh.

## Supporting

**S1 - A claim's footprint across parts, and doors to it** (P09 lead; P21, P17) - M - after C2, C3b
- **Outcome:** each Notebook card shows the beats that speak it, the figures that show it, and the cut seconds that rest on it. Script use and picture use are counted separately. Beat chips and figure citations open the card in Research. Descoping a card that the cut uses produces a cut verdict code naming the seconds.
- **Verify:** on the tariff fixture world, the index counts equal the views' own counts. A live spec: one press goes from a frame citation to the card selected in Research.

**S2 - Agents edit a part through the same op log** (P08) - S - after C1
- **Outcome:**
  - The MCP door gains `part`, `part_op` and `part_undo`.
  - An agent's edits land under its token name and appear on the trail. The operator's ⌫ reverts them.
  - An agent cannot undo a human op, and nothing it does spends.
- **Verify:**
  - mcp-door.test: with token 'athena', a part_op row has `by = athena`.
  - A stale rev returns a conflict.
  - athena's undo of an operator op is refused.
  - The fixture records 'athena' too.

**S3 - Derive a Short from one claim, as its own project, held to the derived-short contract** (P19 lead; P10, P14, P04) - M/L
- **Outcome:**
  - From an accepted explainer script, pick a card, a length and a wpm. The result is a short-form-clip project with no research job ($0 research line on the plan).
  - Its scope is the claim's closure (the card plus what qualifies or contests it), pinned to the parent's accepted version.
  - The contract checks show as findings. Runtime, word budget, hook and attribution inside the closure are computed; the four derived-short rules read *unmeasured* until a person decides them.
  - A lineage chip marks "moved" when the parent changes.
- **Verify:**
  - Derive from why-bitcoin at 45 s: 0 research jobs, research READY, and the land rows are by `derive:why-bitcoin`.
  - A candidate over 112 words is a violation.
  - The verdict is working until four decide-check ops land.
  - A 90 s target is refused.
  - A parent descope sets `moved` to true.

## Leaps

**L1 - Every cut ships with credentials** (P11 lead; P15) - L - after C1, C2
- **Outcome:**
  - The cut export carries a digest-bound credentials document. For each segment it records what made it, which claims it asserts and with what standing, and which human decisions apply (waivers, culls, reverted landings).
  - It derives the YouTube synthetic-content disclosure, the count of sourced figures, and the count of stand-ins.
  - The data is C2PA-shaped JSON (signing comes later). It is drawn as a lane under the Cut monitor and is readable over MCP.
- **Verify:**
  - The number of segments equals picture plus audio.
  - The unsourced count equals the frames tally.
  - Re-exporting the same cut gives byte-identical credentials; one subject edit changes both hashes.
  - `synthetic` is true exactly when a vendor plate is used.

**L2 - Restore one generated plate or layer while keeping later work** (P20) - M - after C1
- **Outcome:** a landing's changes are grouped by plate and by whole layer. Restoring u1's plate leaves later edits to u2 byte-identical. A group that conflicts is refused with the writer named, while independent groups stay restorable.
- **Verify:**
  - Render u1, edit u2, restore u1: u2 is unchanged and ⌫ re-applies the plate.
  - A later u1 subject edit blocks the restore.
  - A Board rejection cannot be reversed this way.

## Left out
- **P05 ripple simulation:** it needs client-side evaluation that the server-only modules refuse. C3b and S1 cover the real gap. Peers rated it 2/10.
- **P01 as a hard block:** it reverses the recorded "not a hard block" decision. Its useful half is in C3a.
- **P03 cue-motif binding:** cues have no claim identity yet.
- **P04 WPM presets:** generic; S3 already measures words against wpm.
