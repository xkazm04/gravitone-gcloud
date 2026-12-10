---
name: rep
memory: none
version: 0.1.0
category: Content
description: Repertory - Robot World sketches played by a standing kit (robot pose cards, sets, a shelf of real sounds) and judged by the owner in motion. A sketch is data (sketch.json); the stage page draws it, code mixes its sound (tone speech, recorded hits, a bed), seven gates read the encoded file, and the owner's verdicts are exchanged on one desk page with number keys. Stage 1 only - shoot, sound proof, gates, cards, desk; the pitch round, the night lane and the upload door are not built. Wraps pipeline/rep.mts. Invoke with /rep status | desk | sketch <id> | card <cast> <pose>.
argument-hint: "status | desk | sketch <id> | card <cast> <pose>"
allowed-tools: Read, Write, Edit, Bash, PowerShell, Glob, Grep, Agent
---

# Rep - a standing company, a joke judged moving

Operator doc: `docs/rep.md` (read it first: the sketch record, the stage's motion grammar, the gates table,
the card rule, the desk contract). Design: spark `robot-repertory`; strategy: contest `robot-world-strategy` A/2.

## The seats (read before every run)

- **The concept seat is the owner's.** He brings the references, strikes engines, and every keep is his. A
  model drafts under procedure, translates a kept pitch into beats, builds, and criticises. No "why it's
  funny" field, ever: it made model-written ideas worse (seven rounds, `docs/rep.md`).
- **He judges on motion, on the desk page, with the verdict keys at the top of the card.** He does not read
  Markdown or JSON. Never write a verdict, never pre-select one, never act on a verdict you did not read from
  the page's store or from JSON he pasted.
- **Nothing here spends, uploads or publishes.** `draw` uses the flat-rate image seat and is counted; at the
  cap it refuses, and the cap is the owner's to raise.

## /rep status

`npx tsx pipeline/rep.mts status` - the kit's counts and image turns against the cap. Then the desk's verdicts:
with the Artifact page, read collection `rep` (doc id `<item>--<stage>`); otherwise ask for Copy verdicts.

## /rep sketch <id>

1. `rep lint <id>` - a line is a refusal; fix the sketch, never the kit, unless the owner asked for a new card.
2. `rep shoot <id>` then `rep shoot <id> --stills <three frames>` and OPEN the stills: cast on marks, caption in
   its box, the cut-in's framing. A figure or caption outside the frame is fixed before anything else.
3. `rep mix <id>` (or `rep takes <id>` for the sound proof).
4. `rep gate <id>` - a red gate goes back to its cause once; still red, the sketch is listed under Held back on
   the desk with the gate's own line. Never tune a threshold to pass.
5. Put it on the desk (`desk/desk.json`, clips copied beside the page under 15 MB each) and `rep desk`.

## /rep card <cast> <pose>

`rep draw <cast> <pose> --state "<one sentence: what the figure is doing>"`. The identity lives in the cast
member's `chart.md` and `not-have.txt` and is never restated in `--state`. Open the card over a dark ground
before it is used: a hole where a green part was means the cast member needs `key.txt` = `#ff00ff`.

## Builders

One builder per sketch (or per style, for a style test), from a brief written to `dispatch/<name>.md` first:
the sketch, the kit ids it may use, the image-turn cap, the gates it must pass, and "never stash, never stage".
A builder returns the sketch folder and a report; the Director shoots, gates and files it.

## What NOT to do

- Do not write, change or infer a verdict. Do not publish, draft an upload or order a paid call.
- Do not draw a card for an idea the owner has not kept.
- Do not open `foundry-out/gravitone.sqlite`; set `REP_ROOT` to a temp folder for any rehearsal.
- Do not widen a gate to pass a sketch.

## Lessons

Append to `.claude/skills/rep/LESSONS.md` only what would change the next run.
