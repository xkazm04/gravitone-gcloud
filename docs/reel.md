# Reel: a stat reel from an idea to its cuts, in code

`/reel <folder>` (spark `reel-skill`, 2026-11-17) makes a narration-free data video from a table of real
observations. Skill: `.claude/skills/reel/SKILL.md`. CLI: `pipeline/reel.mts`. Code: `lib/reel/`. The page
contract: `pipeline/strips/CONTRACT.md`, `pipeline/strips/REEL.md`, `pipeline/reel/CUT.md`. Ideas:
`knowledge/reel/backlog.md`.

It exists to answer one question the income plans left open: can this studio make data videos people watch?
A reel costs no vendor money and no generation, so the answer can be tested many times.

## The rule: controlled content

The only generated thing in a reel is the page's **code**, written by the session's text model. No image
model, no video model, and no model call while it renders. The numbers are held at three places:

| Where | What is held | Code |
|---|---|---|
| The table door | a named source, a licence, one value per real observation, every event with a url | `lib/reel/table.ts` `parseTable` |
| The issue | the author writes an empty data block; the CLI writes the table and plan into it | `pipeline/reel.mts` `inject` |
| The lint | the page's block equals the issued block, value by value | `lib/foundry/strips/lint.ts` `stripDataEquals` |

`/scout`'s data reels (channels D1 and D2) are held to the same lint: `reelLint` in
`lib/producers/scoutReelActs.ts` refuses a seat-written page whose block is not the brief's `data`.

## Pipeline

```
new ──> data ──(STOP 1)──> plan ──> brief <cut> ──> [the page] ──> proof ──(STOP 2)──> cut ──(STOP 3)
idea    table + measured   both     inputs/          strip.html    lint, inject,        full render,
        continuity         clocks                                  12 frames            gates enforced
```

Stages live in `<folder>/reel.json` (`lib/reel/state.ts`): `idea -> data -> planned`, and per cut
`briefed -> proofed -> cut`. A different table forgets the plan and every cut.

## What came from StatReel

| StatReel (`../stat-reel`) | Here |
|---|---|
| `compositions/src/timing/plan.ts` `computeTimingPlan` | `lib/reel/timing.ts` (re-cut for two lengths, orders as entity indices) |
| `makeTimeMap`, `stickyOrders`, the end-on-truth rule | `lib/reel/timeMap.ts`, `lib/reel/order.ts` |
| the case rules (beats inside the timeline, a hook that does not reveal) | `lib/reel/state.ts` `parseIdea`, `lib/reel/table.ts` |
| the board skill's plain-HTML `seek(t)` capture | the strips engine already here (`pipeline/strips/render.mts`) |
| `image-triage/ART-DIRECTION.md` | the registry's `data-video-art-direction` subject, which was forged from it |

Not ported: the Remotion compositions (a reel is a plain page), the DuckDB warehouse and dbt lane (a reel
carries its own table), the OPA publish gate.

## Measured on the first reel (2026-11-17)

`foundry-out/reels/f1-wins`, F1 wins race by race, 1950-2025:

- 1,149 steps, 40 entities, 8 lead changes, 96 overtakes, 12 events: passes the gate.
- The 6% ordering margin StatReel used hid real one-win leads in a running total (Clark's 1968 lead never
  showed; Hamilton took the top row seven months late). A cumulative table now orders with no margin; a
  volume or share table keeps it (`lib/reel/continuity.ts` `viewerOrders`).
- The issued block is about 200 KB, so an author cannot paste it: hence the injection.
- The first full render failed the seek gate at 1.04% of pixels (bar 0.05%) after about twenty minutes: rows
  moved by `transform` under `will-change` are resampled layers, so a frame depended on the frames before it.
  `proof` now draws two frames cold and warm and refuses a page where they differ, in about a minute
  (`pipeline/strips/render.mts` `renderWalk`); with rows laid out by `top` the two are byte-identical.

## The GPU, three.js and a look before the render (2026-11-17)

- Frames are drawn on the GPU: `pipeline/reel/gpu.mts` launches Chromium over ANGLE/Direct3D 11, reads the
  renderer string back, and falls to the strips' CPU launch when it is software (`--cpu` forces it). On this
  box `proof` printed `ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 ...)` and the F1 page's cold and warm frames were
  still byte-identical. `/scout` and the strips harness keep the CPU launch.
- three.js r149 arrives through an empty `<script id="vendor-three">` block that `pipeline/reel/page.mts`
  fills from `pipeline/strips/vendor/`. The frame-purity lint reads the author's code only; the vendor block
  is first proven to be the pinned file.
- `shot` encodes a few seconds from the middle (`pipeline/reel/span.mts`): no gate, no stage. 180 frames of
  the F1 page took 24 s.

## Sound

`track <folder> <cut> --file <audio>` attaches one bed before planning; the cut is then planned to the
track's whole length (`lib/reel/state.ts` `withTrack`, `trackFrames`; `computeTimingPlan`'s `totalFrames`),
and `cut` lays it under the picture as `render/final.mp4` at -14 LUFS. The ten lofi directions for Suno are in
`knowledge/reel/sound-prompts.md`; none has been generated yet.

## The Board and the Calendar (2026-11-17)

Each stop is a Board packet, one per stop because a packet's items are frozen when it opens:
`pkt:reel:<slug>:data`, `pkt:reel:<slug>:<cut>:proof`, `pkt:reel:<slug>:<cut>:cut` (a subject made again opens
`...:2`). Source `reel` in `packages/domain/src/source.ts`; adapter `lib/decision/v1/sources/reel.ts`; folder
store `lib/reel/store.ts` (`REELS_STORE_DIR`, else `foundry-out/reels`).

| Stop | The cell's media | Written by |
|---|---|---|
| data | `data-card.png`: the measured numbers, the leaders, source and licence | `data` (`pipeline/reel/card.mts`) |
| proof | `<cut>/proof/sheet.png`: the twelve frames tiled | `proof` (`pipeline/reel/stops.mts`) |
| cut | `<cut>/render/final.mp4`, else `strip.mp4`; the gate lines as meta | `cut` |

- A reject needs a reason; a keep is the operator's only (an agent's keep is refused at preview and at apply).
- Verdicts land in `<folder>/verdicts.json`, written by the adapter's `apply` alone, each with the sha256 of the
  file judged. `cut` refuses a cut whose proof was rejected; a missing verdict blocks nothing, so the CLI runs
  without the app.
- **A kept cut lands nothing** since spark reel-studio (2026-11-18): the verdict is recorded and that is all.
  Only a film's `release` keep goes on the Calendar (below).

Not exercised in a browser: the Board's rendering of these packets. The headless path (`pipeline/decide.mts`
show, verdict, preview, commit) was run end to end on a temp copy of the F1 reel.

## The film (spark reel-studio)

One timeline, two faces. The desktop film (1920x1080, normal speed, 60-120 s) and the phone film (1080x1920, the
SAME timeline rendered `--step 2`, half as long) come from one page pair over one module: `reel-desktop.html` and
`reel.html`, both exposing `window.REEL.frames` at desktop speed. Types in `lib/reel/types.ts` (`FILM_SPEC`,
`FilmRecord`), the stage machine in `lib/reel/film.ts`, ffmpeg in `lib/reel/encode.ts`, the one verdict writer in
`lib/reel/decide.ts`.

**The folder.** Everything a film owns is under `<slug>/film/`: the pages and their modules, `fonts/`, `data/`,
`film-desktop.mp4` / `film-phone.mp4` (silent masters), `bed.<ext>`, `mix-<face>.mp4` (the bed laid under the
master, picture copied), `release-<face>.mp4` (the publish copies), `thumbs/d-NN.jpg` (320 w) and `p-NN.jpg`
(180 w), `poster.jpg` (desktop at 40%, 1280 w) and `publish.json` (the slots' words: written once from the idea
on the first release keep - title, hook plus the table's source line, tags - then the operator's). Each render
and copy records its sha256 when it lands, in `reel.json` `film`; nothing hashes a master on a read.

**The stages** are derived, never stored (`filmStageOf`): idea -> data (a table, the data stop not kept) ->
authoring (no film record) -> rendering (a face missing, or rendered before `film.authoredAt`) -> review -> redo
(film rejected; `rendering` once the pages are written again) | dropped (final) | sound (film kept; no bed, or a
copy missing or carrying another bed) -> release -> released (release kept; a release reject goes back to sound).
The page pair is checked by its writer, not here: a film record exists only once both pages do.

**The two stops**, `pkt:reel:<slug>:film` and `pkt:reel:<slug>:release`, each a verdict of the PAIR - sha256 of
the desktop and phone shas joined by a newline (`filmSubjectSha`): a re-render of either face is a new round.
The film stop takes keep, reject (reasons and notes pinned to moments, `pins`) or drop; drop and pins are the
film stop's alone. The Board shows one cell, the desktop face with its poster: a matrix cull decides cells
independently and the film is one decision, so the phone face is judged beside it on /reels. Both doors write
through `decideReelStop`, so a stop decided on /reels reads decided on the Board. A **release keep** lands both
copies: exports `reel-<slug>-desktop|phone[-r<n>].mp4` and two youtube slots `sl-reel-<slug>-<face>`, at the
keep's `calendar:` time (else the next day 08:00 UTC). The phone face goes out on youtube too: 1080x1920 and
under three minutes, the platform files it as a Short.

**The sizes.** The copy is 2-pass libx264 slow, yuv420p, high profile, +faststart, aac 192k, aimed at 50 MB
(desktop) and 30 MB (phone): video kbps = floor((bytes*8/s)/1000 - 192) * 0.98. Measured 2026-11-18 on The
Strait (n=1, this box, under load from three other builders): desktop 100 s -> 48.93 MB (-2.1%) in 88 s, VMAF
93.70 mean / 87.13 min; phone 50 s -> 29.29 MB (-2.4%) in 53 s, VMAF 93.84 / 83.56. The bed is one upload for
both faces at its own speed, loudnorm I -14 / TP -1.5, trimmed to the face with a 1.2 s fade on desktop and a 5 s
fade on the phone (atempo 2 was refused by ear on 2026-11-22: the sped-up track did not sound good); a bed
shorter than the desktop film is refused with the length to ask Suno for.

**Headless.** `npx tsx pipeline/reel-act.mts` drives the /reels steps without a browser, through the same calls the
screen makes (`lib/reel/act.ts`): `status <slug>` (stage, bed, copies, jobs, the next act as a command),
`verdict <slug> film|release keep|reject|drop --by operator|agent [--reason r]... [--note "..."]`, `launch <slug>
<kind>` (the receipt, nothing launched) then `--token <t> [--drive]` (launched; `--drive` runs it on this process),
`reject <slug> --by operator [--reason r] [--who id] [--dry]` (the reject, below), and `drive <jobId>`. `--by` is
required on a verdict and a keep that is not the operator's is refused. A release
keep with `--account <yt:id|@handle>` lands the phone copy as a Short and the desktop copy as a Video on that
connected channel (category 27, as `publish.mts draft` does); without it, on the legacy environment account.

**Import.** `npx tsx pipeline/reel-import.mts <folder> --slug <s> --title <t> --hook <q?> --path <why>
[--again] [--dry] [--shared <dir>]` brings a film made outside the pipeline in at `review`: pages, modules,
`fonts/`, `data/`, `NOTES.md`, `still*.png` and the masters are copied, the shared `/data/` dir once to
`<root>/_shared/data/`, the masters measured and hashed, thumbs and poster drawn. No table is invented; `status`
prints the film. The Strait imported in 71 s (1.1 GB of masters).

## The conversation before a reel (/reels/new, WP-C 2026-11-22)

`/reels/new` is a conversation with an outside agent beside a **draft card**: title, hook, path and slug (the old
idea form's fields, still editable by hand), the agent's sourcing plan, its estimate of the continuity gate (steps,
on screen, lead changes, overtakes, events; amber under the REEL-DATA-PROMPT floors), and the newest moodboard with
the person's pick. The engine is a Claude Code session outside the app - the `/reel-agent` skill - answering through
the MCP door, as `/studio-agent` does for /audio and `/canvas-agent` for /scout/canvas. No model is called by the
server.

- **The wire.** `reel-chat.say` (the person's turn, `here.draft` the card as they saw it), `reel-chat.turn` (the
  agent's, or the moodboard job's), `reel-chat.thread`, on lane `reel`, subject `reel-chat-thread`. Pieces: `text`,
  `proposal`, and `image` (the moodboard job's only; an agent's image piece is dropped). Proposal verbs: `draft`
  (fill or replace the card, held to `parseIdea` at accept), `moodboard` (spends), `create` (`createReel` from the
  card, then `/reels/<slug>`). The agent never accepts; the person's press is filed back as their turn.
- **The shared chat.** The canvas's relay was lifted, not copied: the frame and surface table
  `app/(studio)/_chat/wire.ts`, the ledger relay and inbox `lib/chat/` (in lib because the moodboard job files
  through it from the worker, where `server-only` refuses to load), the Server Actions and presence
  `app/_server/chat/`, the thread client `app/(studio)/_chat/useChatThread.ts`. The canvas files the same
  `canvas.*` events as before.
- **The moodboard job** (`reel-moodboard`, seat.text, `lib/producers/reelMoodboard.ts`): receipt first (an unpriced
  seat line: the ChatGPT seat bills no image), then `draw` - three `codex exec` image turns at once through
  `lib/imaging/local/codex.ts` (the lib port of the trailer's `codexImage`), each PNG a kernel blob served at
  `/api/blob/<sha>` - and `post`, one image turn on the thread. One open moodboard per thread. The accept drives it
  in the server process at once (no worker runs today); a worker would take it the same way, and the lane's lease
  keeps it to one drive. `GRAVITONE_DRY_ONLY=1` makes it dry: stand-in pictures, nothing called.
- **The prompts** (`lib/reel/moodboard.ts`): the 2026-11-22 bake-off's three techniques - `t1` a prose brief, `t2`
  a structured spec, `t3` a frame transcript: the frame as text, one line per region, from the draft's
  `transcript` (the agent writes it into a `draft` proposal; refused without one). Every technique is text only: no
  image is attached to a turn (the owner's ruling of 2026-11-22; the bake-off's t3 attached the current frame). A
  request filed earlier may still carry `ref`; it is read and never sent.
  `MOODBOARD_DEFAULT` is `t2` until the owner's bake-off verdict sets it. Three images a request, three variations
  of one technique (early in the race, the turning point, late). **A moodboard is a look reference**: the model
  invents every name and number it draws, and nothing reads one as data.

```bash
node pipeline/token.mts mint --name reel-agent --scope act          # the agent's token (presence: used in the last 90 s)
claude mcp add --transport http gravitone http://localhost:<port>/api/mcp --header "Authorization: Bearer <token>"
npx tsx pipeline/reel-act.mts drive job:reel-moodboard:<thread>:<n>  # drive a queued moodboard by hand
```

- **What waits for the agent** (`lib/chat/inbox.ts`): a person's line no agent turn follows. A turn a job filed
  (actor kind `machine`: the moodboard's image turn) answers nobody, so the line before it still waits.
- **The card's hand edits** are saved on their own, one second after the typing stops, as `reel-chat.draft`
  (`{thread, id, at, draft}`, the card through the turn door's draft schema) on the current thread; the page opens
  on that card when it is newer than the person's last turn, else on the turn's `here.draft`. A draft is not a say:
  nothing waits for the agent because of it.
- **The moodboard receipt** has no ceiling field: the seat takes none (`Receipt` without `onCeiling` draws none).

Tests: `tests/next-server/chat-relay.test.ts` (the relay per surface, surfaces isolated, a job's turn waits, the
saved card),
`reel-chat.test.ts` (door, card, create, `reel_inbox` / `reel_turn`), `reel-moodboard.test.ts` (fake Codex: receipt
first, three blobs, one image turn).

## Not built yet

- **A schedule control on the Board.** The cull desk has none, so a time is typed as a `calendar:` note.
- **Byte-stable WebGL.** Antialiased three.js frames on this GPU differ by a few pixels at one level in 1-3% of
  identical cold draws (measured by two builders). `proof` and the render's seek gate both allow 0.05% of
  pixels more than two levels apart, which these pass; a page that needs exact frames turns antialias off.
- **A stronger motion gate.** The inherited gate asks for motion in 3 seconds of the whole cut, which a 60 s
  reel passes trivially.
- **Scout's continuity record.** `/scout` reels still record no steps, lead changes or event plan (registry
  `data-video-virality`, a recorded deviation on `scout-producers`); their data is not in the reel table shape.

## Retention (spark reel-studio, the owner's rules of 2026-11-18 and 2026-11-22)

Films are heavy (a desktop master is up to 750 MB) and disposable once a person has decided on them; the record is
not. `lib/reel/archive.ts` `sweepReels` runs:

- weekly, Sundays 04:00 local, as a Windows scheduled task the operator installs:
  `powershell -NoProfile -ExecutionPolicy Bypass -File pipeline/reel-archive-task.ps1 [-Install | -Uninstall | -Status | -Run [-Dry]]`
  (bare: prints what it would register). Logs: `foundry-out/reels/_archive-logs/<date-time>.log`.
- hourly while a worker runs (`reel-archive` timer, `lib/producers/reelArchive.ts`).
- by hand: `npx tsx pipeline/reel-archive.mts [--dry] [--slug s] [--now ISO] [--json]`.

A deleting sweep holds `<reels>/.archive.lock`; a second one prints `busy` and touches nothing. The rules are
idempotent, so the timer and the task together do no harm.

| What | When it goes (`lib/reel/retention.ts`) | Rule |
|---|---|---|
| masters `film-desktop.mp4`, `film-phone.mp4` | 14 days after the render, once the film is redone, released or dropped | `master-14d` |
| the same masters of a film still in review | 30 days after the render | `master-30d-idle` |
| mixes `mix-*.mp4` | as soon as that face's copy is encoded | `mix-encoded` |
| `release-<face>.mp4`, its exports-root copy and `.json` sidecar | 3 days after that face's slot really published (a dry publication starts no clock) | `cut-3d-published` |
| the same, for a released face never really published | 30 days after the release keep | `release-30d-unpublished` |
| the same, for a dropped film | at the next sweep | `dropped` |
| the bed | with the last cut, only when its Suno prompt is recorded | `bed-with-cut` |
| `film/stills/`, `film/still*.png`, the reel's `review/`, `_ws/`, and `sound/` (only under a bed with a prompt) | once both masters are gone | `stray-with-masters` |
| exports-root `reel-*.mp4` + `.json` no reel rule took | every slot missed or cancelled, or no slot a day after it landed; published: 3 days after; dry-published only: 30 days after it landed | `export-orphaned` (and the two above) |

Masters are held at idea, data, authoring, rendering, sound and release, and at any stage the table does not name.
A bed without a recorded prompt is never deleted: the sweep prints `refused bed.<ext> ... its Suno prompt is not
recorded` and takes the rest. `sound/` is refused the same way. A reel's own rules see only its current round's
export; older rounds and drafts (`reel-<slug>-<face>-<sha8>`) are the exports pass's.

What stays: `reel.json` (every deletion recorded in `film.archived`: file, bytes, sha, rule, time, `foundMissing`
when it was already gone; `reel:<path>` is under the reel's folder, `exports:<name>` in the exports root),
`recipe.json` (`gravitone.reel-recipe/1`: idea, table, page code by sha, render settings, bed prompt and mux
filters, encode settings, verdicts with their pins, publications, what was archived, and what a rebuild cannot
reproduce) with its readable `RECIPE.md`, the page code and `data/`, the table, the poster and the thumbnails. The
recipe is written before any deletion and again after. A rebuild from the recipe is not built yet: "Render again" /
"Release again" on an archived film fails on the missing master.

Once both masters are archived the reel is in /library: one `video` item `video:reel:<slug>`, format `reel`, origin
`reel` (`lib/library/feeds/reel.ts`), its poster the media and `RECIPE.md` its text.

## Reject (the owner's rule of 2026-11-22)

"If I delete the item from canvas in UI, the deletion itself should be more sophisticated - keep prompts as
rejected path, delete media files to free disk." The canvas had no delete for a reel: a reel lot's sheet
(`/scout/canvas`, `ui/sheet/ReelReject.tsx`) now has **reject reel**, and `/reels/<slug>`'s film-stop **drop** is the
same act. The first press asks for the count (`dry`), the confirm states it ("Deletes N media files (X GB) and
cancels K Calendar slots; keeps the idea, table, pages, verdicts and recipe."), the second press rejects. One act,
`lib/reel/reject.ts` `rejectReel(slug, {by, who?, reason?, reasons?, dry?})`, behind the Server Action
`app/(studio)/reels/_actions/reject.ts` and `reel-act.mts reject`. The rules are `lib/reel/rejectPlan.ts`.

1. Refused for anyone but the operator, while a reel job is open (queued, leased, running), and while a slot of the
   reel is `publishing`. A missing reel is `not-found`.
2. The decision: the film stop's `drop` through `decideReelStop` when the film's stop is open for its current bytes
   (the reasons and the note ride on it); otherwise - no film, an older cut, a film whose stop already holds a keep
   or a redo for these bytes - the reel's own mark, `reel.json` `rejected: {at, by: "operator", who?, reason?}`.
   Either reads as stage `dropped`.
3. `recipe.json` + `RECIPE.md` written before anything is deleted (and again after; a mark prints as `rejected:`).
4. Every `scheduled`, `missed` or `failed` slot naming one of the reel's exports cancelled through the kernel's
   `cancelSlot` (soft: rows stay).
5. Deleted at once: every media file by extension (`.mp4 .webm .mov .mkv .png .jpg .jpeg .webp .gif .avif .wav .m4a
   .mp3 .aac .flac .ogg .opus`) anywhere in the folder, the whole of `film/stills/`, `film/thumbs/`, `review/`,
   `sound/` and `_ws/`, and the reel's exports-root copies (`reel-<slug>-<face>[...]`, `.mp4`, `.json`,
   `.partial.mp4`; the longest slug owns an export, so `sun` never takes `sun-and-wind`'s). Each is a `rejected`
   row with its bytes: in `film.archived`, or in the mark's `archived` when there is no film.
6. Kept: `reel.json`, `verdicts.json` and its log, the recipe, `NOTES.md`, `table.json`, `continuity.json`, plans,
   briefs and every page, module and data file (anything that is not a picture, a film or a sound). A moodboard's
   prompts live in the ledger (`reel.moodboard-requested`) and are not touched.

Idempotent: a second reject answers `already` with nothing deleted and writes nothing. The rejected path stays
visible: `/reels` (stage `dropped`, no poster, `archived X GB` on the page), the canvas (`thrown`), and `/library`
(`video:reel:<slug>`, state `rejected`, meta `rejected · X GB freed`, `RECIPE.md` its text, no media). The fixture
side answers the dry count from its own records and refuses a real reject.

## An older cut plays the cut it has

A reel the older `pipeline/reel.mts` path cut (stage `cut`, "older cut") has no film pair. `/reels/<slug>` plays its
own render with the review's player (`_review/OlderCut.tsx`: `useLinked` with the one face as its clock, the
review's transport without the phone clock): the first of `<cut>/render/final.mp4`, `<cut>/render/strip.mp4`,
`<cut>/shot/shot.mp4` (`short` before `long`), its still `render/poster.jpg` or `shot/still.png`, through the reel
file door (`/api/foundry/file?kind=reel&run=<slug>&path=<cut>/...`). On this machine (2026-11-22) `f1-wins` has
`short/render/strip.mp4`; `orbital-launches`, `us-electricity` and `f1-wins-3d` have only `short/shot/shot.mp4`
(6 s), which is what they play.
