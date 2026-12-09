---
name: music-video
memory: none
category: Content
description: Turn a folder of finished tracks (an album) into music videos, unattended, on the render box - one Leonardo still per track (GPT Image 2.5 Sunburst through the studio's credit pool), particles and low-band edge light over it, a 1080p mp4 plus a paste-ready YouTube title/description/tags written BESIDE each source file. Wraps pipeline/music-video.mts (plan / run / collect / status); each track is the same kernel job Runs (/projects/runs) shows and acts on. A new album starts with the cover round - candidate covers drawn by Codex image turns (pipeline/mv-covers.mts), each with one moving element that is not light or sparkles, on an Artifact page for the operator's verdict. Invoke with /music-video <folder> [--versions all|main|instrumental] [--prompt "..."] [--limit N] [--again] [--dry] [--budget-usd X] [--detach], /music-video <folder> covers, or /music-video status | collect <folder>.
argument-hint: "<folder> [covers] [--versions all|main|instrumental] [--prompt \"...\"] [--limit N] [--again] [--dry] [--budget-usd X] [--detach] | status | collect <folder>"
allowed-tools: Read, Write, Edit, Bash, PowerShell, Glob, Grep
---

# Music video: an album in, a video beside every track out

A thin wrapper. Every verb is `npx tsx pipeline/music-video.mts <verb> ... --json`; the engine is
`lib/sound/mv/batch.ts`, and since Phase 4 every track is a **kernel job** on `box.render`
(`lib/producers/mv.ts`): `run` launches the tracks (a receipt, confirmed by `--yes`) and drives
them on this process. The same job ids show on /projects/runs and in the Settled column. The skill
owns no logic and never edits the store by hand.

## What one track costs and takes (measured 2026-10-12, Windows studio box)

- **One studio still:** GPT Image 2.5 Sunburst, quality High, 1376×768, style Dynamic. The
  studio's button read **"Generate 71"**, so a track costs ~71 Leonardo **studio** credits. That
  is the web studio's pool, which is not the API key's pool; the API's answers 402.
- **Two text turns,** treatment and metadata, routed `mv-treatment` / `mv-metadata` (local:
  claude-cli, then google). With `--prompt` there is no treatment turn, only metadata.
- **The render is the long part.** A 5:02 track took 31.5 min with libx264 on a box whose ffmpeg
  has no NVENC. Frame capture in headless Chromium dominates the time, and NVENC only speeds up
  the mux. A 12-track album at ~4 min per track is therefore a several-hour run: start it and
  leave it.

## The one rule: say the spend, get a yes

`run` spends the operator's studio credits and text turns, and the CLI refuses it without
`--yes` (or `--dry`, which spends nothing: every paid call is answered by a stand-in and listed
as a would-call, the free local work - analysis, render - still runs, and nothing is copied beside
the album). Always run `plan` first. Show the operator the plan's table and its last line (new
videos, retries, studio credits, text turns). Pass `--yes` only after they agree, or when their
own message already asked for the run with that scope. Never raise the scope past what they agreed
to; `--again` in particular queues a SECOND video for every finished track.

The studio provider deletes each Leonardo generation once its still is downloaded; never use this skill to Drop, Keep, regenerate or publish. Those are the operator's acts:
Keep / Drop on the Board (`/board/pkt:mv:mv/settled`); Regenerate and Send to Calendar on the
video's job in Runs (`/projects/runs?job=kernel:job:run:mv.<id>.<stamp>`); the slot then lives on
the Floor's calendar (`/floor?slot=<id>`). Never close the operator's Chrome.

## Before the videos: the cover round (a new album)

An album with no cover yet (no `mv-album.json`, no `--still`) gets its cover first: N candidate covers
drawn by Codex image turns on the operator's ChatGPT seat, each built around ONE thing that moves, and a
page where the operator gives the verdict. `pipeline/mv-covers.mts` draws; the session writes the brief
and the page. No studio browser, no studio credits, nothing opens the store.

```bash
npx tsx pipeline/mv-covers.mts list "<folder>" --json
npx tsx pipeline/mv-covers.mts draw "<folder>" [--only id,id] [--again] [--parallel N] --json
```

Measured 2026-11-26 (codex-cli 0.170.0): five turns at once, 1672×941 each, every one back inside
~2 min; ten covers in two waves of five. A seat is a quota, not a meter - say the count, then draw.
Run the draw in a background shell; a picture on disk is a finished cover, so a rerun resumes.

1. **Read the album, not a track's subject.** `style.txt`, the titles, the tempo
   (`music-clip/timeline.json` → `tempo.bpmGlobal` when the track was analysed). A cover is never a
   portrait of a person a track names; the draw welds "no recognisable real person" onto every prompt,
   with the no-text clause (the title is set by hand later) and the read-nothing rule.
2. **Write `<folder>/mv-covers/brief.json`:** `{ "v": 1, "album", "covers": [{ "id", "name", "element",
   "motion", "prompt" }] }`. Ten by default, each a different art language of the album's era AND a
   different element. `element` and `motion` are the record of what moves and which way; only `prompt`
   reaches the image turn.
3. **The element is a thing in the picture, not light on it.** Every look through `ring-lyre` is placed
   light, sparks, dust or rain, and the owner's word on 2026-11-26 is that it is overused. The families
   that round found: **bass** (a surface the kick displaces: speaker cones, a car on its springs),
   **rotation** (a record label, tape reels), **glyph** (marks that travel or are written in time: a
   painted train, a page of handstyles), **print** (the halftone screen and its plates), **line** (strings
   as standing waves), **layer** (cut-outs stepping on the beat), **signal** (the tape's own faults).
   Do not propose glows, sparkles, particles or light streams.
4. **The prompt fixes the geometry the motion needs,** because the compositor moves regions of ONE still:
   a turning thing is a perfect circle seen exactly head-on or from above, with nothing overlapping it
   (the tonearm parked off the record); a travelling band runs edge to edge with nothing in front of it;
   strings run level across the whole width; cut-outs do not overlap. Leave one quiet region for the title.
5. **Look at every picture** (Read the PNG) before it goes on the page; redraw one whose geometry failed
   with `--only <id> --again`.
6. **The verdict page** is an Artifact (the owner does not read md or json): one cover per row, the
   picture large, the motion running over it in CSS at the album's tempo (clipped copies of the picture's
   own regions, transformed - a pumped circle, a turned label, a scrolled band), direction marks and a
   still view as toggles, and per cover `winner | mix | drop` plus a note in the page's db (collection
   `covers`, doc id = the cover's id; doc `overall` for a note on the round). Sources under
   `foundry-out/mv-covers/<album>/`. Read the verdicts with ArtifactData `list` on `covers`; never write
   one.
7. **After the pick** the element is built for real: a primitive on `SceneFx`
   (`lib/sound/mv/compositor.ts`, seek-stable - a function of the frame index and the baked envelope,
   nothing carried between frames), a look in `lib/sound/mv/looks.ts` measured off the picked picture,
   and `<folder>/mv-album.json` `{"still":"mv-covers/<id>.png","look":"<look>"}`. A look that moves
   things sets `intensity: 0` and `dust: 0`: no edge light, no particles.
8. **The proof before the run.** A stretch of the real track through the real compositor, with sound:
   ```bash
   GRAVITONE_STORE_PATH=<temp file> npx tsx pipeline/mv-look-frames.mts "<still>" "<track>" <look> <outDir> clip:<start>:<seconds>
   ffmpeg -framerate 30 -i <outDir>/clip/f%06d.png -ss <start> -t <seconds> -i "<track>" -c:v libx264 -crf 24 -pix_fmt yuv420p -c:a aac -shortest proof.mp4
   ```
   660 frames (22 s) take about 2 min. Show one drummed stretch and one sparse one (the intro), open
   frames at 100% where pieces come close, and put the clips on the verdict page as doc `proof`
   (winner = go, mix = rework, drop). `plan` / `run` as below only after the go; a `--still` album
   spends no studio credits, one text turn a track.

### The first built element: cut-outs (`cut-and-paste`, Music Vol 3, 2026-11-26)

`SceneFx.cutouts` moves pieces of the still itself: each is cut along an outline traced a margin of
paper OUTSIDE it and stepped to a new pose on the track's hits, then held (stop-motion). What that round
measured, for the next layer element:

- **One picture was enough.** The moved piece carries its own paper, which covers the copy of itself
  left in the still - no cut-outs and no clean plate were drawn. It holds while a piece's worst travel
  stays inside the margin (26 px of a 941-high picture, ~30 px on the frame; a test holds it).
- **Outlines are measured:** `python -I pipeline/mv-cutout-outlines.py <cover.png> <spec.json> <outDir>`
  (the spec names each piece's seed and bounding rectangles; keep it beside the cover as
  `mv-covers/<id>.pieces.json`). Read `overlay.jpg` before using the numbers: an outline must take a
  piece's tape with it.
- **Steps come from the envelope's onsets, not a beat grid** - the mv envelope's tempo is three
  candidates and has no phase. A kick is an onset the low band answers, a snare one only the flux marks.
- **Count the steps per section before rendering.** On "Sydney Sweeney" the drums gave the intro 3
  steps in 17 s and the outro none: with the light off, a still picture. Pieces marked `soft` (the
  instruments) now take the quiet onsets where no drum is near, one piece at a time.
- **The owner's verdict on its proof (2026-11-26): "the movement does not look very good"** - on both
  clips, with no word on why. The look stays as `cut-and-paste` for comparison. Stills cannot show
  whether a motion reads well: the frames were clean and the motion was still refused, so a moving
  element is not proven until the owner has watched a clip.

### The second built element: the pulse (`paste-pulse`, same cover, 2026-11-26)

The owner's order after that proof: "make the images stable, creating a pulse visualization from center
of the screen where we would control the movement and add new element compliment the artstyle".
`SceneFx.pulse` leaves the picture alone and prints on it: every hit sends one wave out from a point at
a fixed speed, and where it passes the dots of a halftone screen swell and shrink. What carries over:

- **The new element is taken from the cover's own craft.** A photocopy collage got halftone ink, two
  inks at two screen angles (kick black, snare the cover's one red). Another cover wants its own: ask
  what the picture is made of before drawing anything on it.
- **It is printed, not overlaid:** the dots multiply into the picture (the paper's grain shows through)
  and the pasted pieces are drawn back on top, so a wave runs behind them. That needs each piece's OWN
  edge - the outline tool with `"margin": 2, "simplify": 1.2` (`mv-covers/<id>.edges.json`), not the
  26 px margin the moving cut-outs use.
- **Controlled means one rule:** a wave's radius is speed x age; a dot never leaves its lattice point.
  The tunables are `PulseFx`'s: `x`, `y`, `speed`, `frontPx`, `tailPx`, `lifeS`, `spacingPx`, `dot`,
  `gain`, `inks`.
- **Say how long the picture is completely still.** On "Sydney Sweeney": 10.4 s of 3:25, the longest
  5.2 s as the outro fades.

## Before the first run on a machine (check, then say what is missing)

1. **The repo installed** (`npm install`), and `ffmpeg`/`ffprobe` on PATH (`ffmpeg -encoders |
   grep nvenc` shows whether the GPU encoder is there; libx264 is the fallback).
2. **The Leonardo studio browser.** It is a dedicated Chrome profile with a debugging port, signed
   in once by the operator:
   ```powershell
   & "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="$HOME\.leonardo-chrome" --remote-debugging-port=9333 --no-first-run https://app.leonardo.ai/generate
   ```
   The profile must stay signed in and the window open for the whole run. It is a real window,
   not a headless one: the studio is the operator's signed-in account. `LEONARDO_STUDIO_CDP`
   names the port and defaults to 9333. `status` reports `studio ready` or the reason it is not.
3. **A text engine:** the `claude` CLI logged in, or `GOOGLE_AI_API_KEY` in `.env.local`.
4. **Nothing else driving box.render.** The kernel leases the lane (`foundry-out/gravitone.sqlite`,
   one slot): if the worker or another run is rendering, this run stops short with `busy` and the
   holder's host/pid, and never renders a job twice. Wait for it, or run with `--detach` and let
   the worker drive. (v1's `worker` pid lease in `mv.json` is gone.)

The CLI always uses the REAL store (`foundry-out/`), even when `.env.local` says
`NEXT_PUBLIC_GRAVITONE_DATA=fixtures`. A dev server in that fixture mode shows none of these
videos, which is easy to mistake for "nothing happened".

## Run

```bash
npx tsx pipeline/music-video.mts plan "<folder>" [--versions all|main|instrumental] [--limit N] [--prompt "..."] --json
npx tsx pipeline/music-video.mts run  "<folder>" --yes [same flags] --json      # blocks until the drive ends
npx tsx pipeline/music-video.mts run  "<folder>" --dry [same flags] --json      # a dry run: no credits, nothing collected
npx tsx pipeline/music-video.mts collect "<folder>" --json
npx tsx pipeline/music-video.mts status --json
```

- **`--versions`:** a file named `… (instrumental)` or `… Instrumental` is the instrumental and
  everything else is the main version. An album folder often holds both, so ask which the operator
  wants when the plan shows pairs. Don't default to `all` silently: it doubles the spend.
- **`--prompt` / `--prompt-file`:** one still prompt for every NEW track, used as written. The
  no-text clause is welded on and no treatment turn runs. Without it, the treatment turn writes a
  prompt per track from the title and the measured analysis only, never the lyrics.
- **`--limit N`:** queue at most N tracks this run. Use it for a first trial on a new machine.
- **`--budget-usd X`:** the job ceiling. Studio credits are not dollars and are admitted under it
  (booked unpriced, with their reason); a text turn's reported cost counts against it.
- **`--detach`:** launch the jobs and return; the worker drives them. `status` then shows them.
- **Run it in a background shell.** It prints a progress line to stderr as each job's drive lands
  and one JSON document to stdout at the end (with the `receipt` it confirmed). Wait for it; don't
  poll the store. `status` is a read and starts nothing.

What a run does to each track (`plan` shows it per row):

| plan action | meaning |
|---|---|
| `queue` | a new job: fetch → analyse → treat → still → metadata → video |
| `retry` | its last job failed; it resumes at the failed step, so the still is not bought twice |
| `running` | a job is already queued, running, paused or interrupted; the run drives it (an interrupted one stops the run short: look first) |
| `skip-done` | its video exists (re-run `collect` to copy it again) |
| `skip-version` / `skip-limit` | filtered out by `--versions` / `--limit` |

## Output

Beside each source file `<track>.mp3`, the run writes:
- `<track>.mp4`: 1920×1080 h264 + aac, the track's full length.
- `<track> - youtube.txt`: TITLE, DESCRIPTION (with chapter lines when the track has three or more
  sections) and TAGS.

These two names are the batch's own output and are replaced on a re-run. There is no thumbnail:
the operator takes one from a frame of the video. Keep / Drop is the operator's verdict on the
Board: the settled videos are one pile in the Floor's video lane (`/board/pkt:mv:mv/settled`).
Every job also stays in Runs (`/projects/runs`): select the video's job, and its inspector holds
Regenerate (one part, through a receipt) and Send to Calendar (a channel and a UTC hour). Name that
place in the report; do not act there for the operator.

### When the videos are too big: size-bound copies

A look that prints or moves marks across the whole picture costs bits: the `paste-pulse` album came out
at 72-137 MB a track (crf 26), and the owner's word on 2026-11-26 was "the clips are too huge ... 50-60MB
range without sacrificing music quality".

```bash
npx tsx pipeline/mv-compact.mts "<folder>" [--mb 55] [--out <dir>] [--tune animation|film|grain|none] [--parallel 3] --json
```

It writes `<folder>/compact/<same name>.mp4` and never touches a source: the picture re-encoded in two
passes to a bitrate computed from the track's length (so every track lands at the target whatever its
length), the sound stream copied packet for packet and proved identical by its hash. Nothing is spent and
no store is opened; a copy on disk is finished, so a rerun resumes. Measured on that album (16 tracks,
61.7 min, three at a time): every copy 53.7-54.7 MiB, every sound stream identical.

- **The target is a size, so say the cost in picture, per track.** The longest and busiest track is
  squeezed hardest: "Keep the Window Cracked" (4:47, 137 -> 54.4 MiB) scored VMAF 89.8 against its own
  source over the full length; at 100% the smallest dots and the paper's grain are slightly softer.
- **libx264 veryslow beat HEVC and AV1 on this look** (the table is in `lib/sound/mv/compact.ts`): a held
  picture with marks swelling in place is what many reference frames are for. Do not assume the newer
  codec; measure 40 s of the heaviest track first. `--tune animation` is for a printed or drawn look.
- **It is a second generation.** The copy is made from the crf encode, not from the frames. A look whose
  album must fit a size from the start should get its bound at the render instead.
- Open one copy's frames beside its source before reporting, and name both folders: the originals stay
  as the archive until the operator removes them.

## Report

Show one row per track: the file, its state (done / failed and the engine's sentence, verbatim),
and the video's path. Then give the total wall time and the studio credits spent (71 × stills
actually generated, from the plan's new count less any that failed before `imaging`). If the run
stopped short, quote `paused` verbatim (`the still vendor is not ready: …`, `every box.render slot is
held (host/pid)`, or a track `was interrupted while imaging …` - a still may have been bought; the
operator checks the studio, then presses Start on the Settled column, which retries it) and say
what fixes it. A failed
track is fixed by running the same command again, which retries it from its failed step. Never
rerun with `--again` to "fix" a failure.
