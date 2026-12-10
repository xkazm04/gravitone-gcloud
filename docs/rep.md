# Repertory - a standing company plays every sketch

Robot World is one world: the places of robots and people are swapped. Every video in it is played by the
same kit - a cast of robots as keyed pose cards, a few standing sets, a shelf of real sounds - so a joke costs
an afternoon to see moving, and the owner judges it by watching it. The strategy is the winner of contest
`robot-world-strategy` (A/2, "Repertory", 2026-12-06); the design and its decisions are spark `robot-repertory`.

Stage 1 (built 2026-12-06) is the instrument: the stage, the sound, the gates, cards, and the desk page.
Stage 2 (not built) is the daily loop: the pitch round from the owner's references, the night lane, the upload
door. Nothing in stage 1 spends, uploads or opens a store.

CLI: `npx tsx pipeline/rep.mts <verb>` - `status`, `lint`, `shoot`, `tones`, `takes`, `mix`, `gate`, `key`,
`draw`, `sheet`, `plate`, `shelf`, `desk`. Code: `lib/rep/` (types, paths, kit, tones, mix, shelf, key, draw, gates/),
`pipeline/rep/` (stage/, shoot, takes, desk, shelf-fetch, fixture-kit). Skill: `/rep`.

## Where it lives

`foundry-out/robot-world/` (git-ignored), or `REP_ROOT`. Every test and rehearsal sets `REP_ROOT` to a temp folder.

    kit/kit.json                              every id below; the lint reads only this
    kit/cast/<id>/chart.md  not-have.txt  sheet.png  key.txt?
    kit/cast/<id>/cards/<pose>.png            whole figure, keyed (<pose>.raw.png is the turn as drawn)
    kit/skins/<skin>/...                      a second style, same ids; style.txt holds its look sentence
    kit/sets/<set>/plate-*.png
    kit/shelf/shelf.json  beds/  hits/  sources.json
    sketches/<id>/sketch.json  animatic.mp4  short.mp4  gates.json  takes/  stills/
    ledger/image-turns.jsonl                  one line per image turn, append-only
    dispatch/                                 every builder brief, as a file
    desk/desk.json  reel.html                 the verdict page and what it is drawn from

## A sketch is data

`sketches/<id>/sketch.json`; `id` equals the folder. Types in `lib/rep/types.ts`.

    { "id": "sk-fixture", "format": "sketch", "state": "kept", "engine": "test", "set": "counter", "skin": "house",
      "pitch": { "coldOpen": "...", "button": "..." }, "seconds": 6,
      "beats": [
        { "t": 0,   "who": "r1", "card": "stand", "at": "counter", "cam": "wide", "say": "Next customer, please.", "hit": "servo-short" },
        { "t": 3,   "who": "r1", "card": "point", "cam": "cut-in", "say": "Define robot stuff." },
        { "t": 4.8, "who": "r2", "card": "slump", "say": "He means us.", "button": true } ] }

A beat holds until the next beat of the same `who`. The absent value is an omitted key. `rep lint` lists every
id the kit does not hold, beats out of order or past `seconds`, a first beat with no `at`, and anything but
exactly one `button`. `npx tsx pipeline/rep/fixture-kit.mts <root>` writes a placeholder kit and `sk-fixture`.

## The stage

`pipeline/rep/stage/stage.html` + `stage.js` draw one sketch on a 2D canvas, on the reel film contract
(`pipeline/reel/film-render.mts`): `window.REEL = {width: 1080, height: 1920, fps: 30, frames}`,
`renderFrameAt(i)` a pure function of i, `REEL_READY`. `rep shoot <sketch>` lints, stages a temp site, renders a
silent `animatic.mp4`; `--stills 0,90,179` writes PNGs; `--no-captions` draws none; `--cpu` forces the GPU-off
browser. A page error fails the shoot.

Measured 2026-12-06 on the fixture: 52 ms a frame; frames 0, 90, 179 from two cold GPU runs differ in 0 of
2,073,600 px; GPU against CPU in at most 0.013%.

| Move | Rule |
| --- | --- |
| snap | a card or mark change: one frame squashed, one frame stretched, then settled |
| breath | a held card's height swells 0.4% at 0.4 Hz, feet planted |
| cut-in | zoom 2.2 on the beat's `who`, eased over 6 frames; `wide` returns |
| drift | the camera never stands still: zoom 1.02-1.08 and a 10 px pan a quarter turn apart, period 9 s |
| name | a caption carries its speaker's name on a tag above the plate |

The drift is there because of a measurement: with breath alone, `freezedetect` at -60 dB read 0.4 to 1.2 s of
every held pose as a frozen picture. A push alone stood still at each end of its swing; zoom and pan in
quadrature do not. Captions are 56 px bold on a dark plate, inside a box inset 6% from every edge, up for
max(1.2 s, 0.35 s a word).

The speech light is gone (2026-12-06): at a fixed place on the card it sat on a wrench in one pose and on a
man's forehead in another. The name tag says who speaks.

## Sound

No model makes a sound here. Four layers: the bed (one shelf sound played whole), captions (read, not heard),
tone speech (one pitched tone a syllable, from each beat's `say`, `lib/rep/tones.ts`), hits (recorded real
sounds at a beat's `t`). Deviation, named: the registry's character-voice-design/finishing-effect-layer treats
a clean human-sounding voice with an effect chain; no such voice exists in this studio, so robots speak in
tones until the owner asks for spoken lines.

- Tone speech: about nine tones a second, pitch `voice.baseHz + k * voice.stepHz` with k from a hash of the
  word, held in 200-1400 Hz; the last tone of a caption falls, a question rises. Same text, same bytes.
- The mix (`lib/rep/mix.ts`): hits peak at -6 dBFS, a bed sits 8 dB under the speech, the sum goes to -14 LUFS
  under -1.5 dBTP with one gain (two-pass `loudnorm`, linear: single-pass has a 3 s look-ahead, half of a 6 s
  sketch). Measured: -14.0 at 20 s; -13.9 to -13.6 at 6 s.
- `rep takes <sketch>` writes the proof four ways, `takes/{bed,bed-captions,bed-captions-tones,all}.mp4`, and
  `takes/takes.json`; a sketch with no bed has silent first two takes and the record says so.
  `rep mix <sketch>` writes `short.mp4` from the bed and the hits; `--tones` adds the tone speech. The owner
  dropped tone speech on the sound proof (desk, 2026-12-06: "use ElevenLabs for voice lines", "hits can be
  reused"); spoken lines are a priced vendor call and wait for his order. The ceiling is held by measuring the written file: a sparse hits-only sum that
  the gain would put over -1.5 dBTP is taken down by what it is over, and is then quieter than -14 LUFS (measured:
  -15.9 on a 30 s scene with ten hits), which the sound gate reports until voices fill the track.
- The shelf: `{id, file, kind, source, licence, lufs, peakDb, seconds}`. A sound with no source and no licence
  is not on the shelf. `rep shelf add <id> <file> --kind hit --source <page> --licence "<line>"`, or a list
  through `pipeline/rep/shelf-fetch.mts` (40 s between requests; Wikimedia answers 429 for ten minutes after a
  handful of files). The first shelf is 20 hits cut from 16 public-domain recordings (PDsounds.org on
  Wikimedia Commons); their crop points were chosen from level envelopes and nobody has listened to them yet.
  It has no metallic footstep.

## Gates

`rep gate <sketch> [--file f]` runs seven gates on `short.mp4` (else `animatic.mp4`), writes `gates.json`
(`of` = the file's sha256) and exits 1 when one fails. `unmeasured` is never `pass`. Each gate has a planted
failure in `tests/next-server/rep-gates.test.ts`.

| Gate | Fails on | Planted failure | What it cannot see |
| --- | --- | --- | --- |
| `kit` | any lint line | a seventh robot | whether the card on disk is the right drawing |
| `shape` | not 1080x1920, not 30 fps, length off by 0.1 s, outside 3..180 s | 181 s; 2 fps; 1920x1080 | whether the platform accepts the file |
| `holes` | black for 0.2 s (`blackdetect`) | a second of black | a hole that is not black |
| `holds` | frozen for 0.4 s (`freezedetect=n=-60dB`) outside a declared `hold`; no beat for 3 s | a held last 1.5 s; a 6 s gap | small motion on a still ground |
| `captions` | a caption up under its reading time; over 60 characters | a caption replaced 0.3 s later | the drawn text: legibility is not measured |
| `sound` | not one audio stream; outside -14 +/- 1.0 LUFS; over -1.0 dBTP; a sound with no source or licence | 6 dB hot; an empty licence | whether it sounds good |
| `button` | not exactly one button, or outside the last 3 s | a walk-off | whether it is funny |

## Cards

`rep draw <cast> <pose> --state "<what the figure is doing>"` is one image turn on the flat-rate image seat.
The prompt is assembled, never written (registry image-prompt-composition/identity-split-from-state): the
identity block verbatim from `chart.md`; the not-have line verbatim from `not-have.txt` (measured: a robot
described by its paint and visor drew a man in armor with cloth trousers; wording the cast by what it must not
have is what held); one state sentence; the style sentence; the card rules. Two cards of one cast member differ
only in the state sentence.

Keying (`lib/rep/key.ts`) measures the ground from the picture's border, keys to alpha, removes spill, trims,
and refuses a figure cut off at an edge. Anything on the figure as green as the ground becomes a hole: a cast
member with green eyes or lights carries `#ff00ff` in `key.txt` and is drawn and keyed on magenta
(`rep key in.png out.png --key #ff00ff` by hand).

`rep sheet <cast>` draws the model sheet every later card attaches; `rep plate <set>` draws a set's back plate
from `kit/sets/<set>/chart.md`. A card's pixels are its size on a mark, and a turn fills its frame whatever the
pose, so a raised wrench shrinks the robot under it: the first kit's cards were resized by hand to one body
height per cast member (`<pose>.keyed.png` is the card as keyed). A measured body height is owed.

Every turn - drawn, failed, or refused by the keyer - appends a line to `ledger/image-turns.jsonl`; at
`REP_TURN_CAP` turns in an ISO week (default 300) a draw is refused with the count. Measured, n=1: 47 s a turn.

## The desk

`rep desk` draws `desk/desk.json` as `desk/reel.html`, one self-contained page. A card is, top to bottom: the
verdict buttons, the clip, the title and lines, one note line.

    { "title": "...", "stacks": [ { "id", "title", "stage", "pick"?: "one"|"many", "cap"?: n,
        "verbs": [ { "word", "label", "key": "1"|"2"|"3" } ],
        "items": [ { "id", "title", "lines"?, "fields"?: {name: text}, "editable"?: [name], "video"?, "image"?, "facts"? } ],
        "empty"?: "..." } ] }

Verdict doc: collection `rep`, id `<item id>--<stage>`, `{stage, verdict?, note?, text?: {field: value}, at}`.
With the Artifact page's database the verdicts live there; opened from disk they stay in the browser under
`rep-desk`, and Copy verdicts gives the JSON. Only the owner writes a verdict; the generator pre-selects none.
The database path has not been exercised yet: only the browser fallback was driven (34 checks at 1920 and 390).

| key | verb |
| --- | --- |
| `j` `k` | next, previous |
| `1` `2` `3` | verdict |
| `e` | note |
| `space` | play |

## What stage 2 owes

The pitch round (`/jest` in corpus mode with a two-line pitch brief, the engine deck and its ledger), the night
lane (one builder per kept pitch; today a session's subagents, every brief a file under `dispatch/`), the
sketch draft door (`draftReel` takes a reel slug; `landExport` hardcodes `reel`; `youtubeCategoryFor` files any
Short as Education), the full kit (six robots, six sets), and the video-model bench.
