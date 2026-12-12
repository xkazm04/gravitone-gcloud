# Several worlds in one film - plan, builders, joins

A film can change art style between sections: each style is a WORLD with its own builder, its own scene page and
its own folder, and the worlds are composed into each other at the joins. This is the method of "Sydney Sweeney -
Three Dates" (2026-11-26: paper toy theatre, 16-bit game, graffiti wall, hand-drawn sketchbook, anime cel; 204.8 s,
104 shots, three note rounds; the operator on v3: "Video is beautiful"). The skill's "mixed-worlds path" section
says when to use it; this file is what the session and its builders work from.

## 1. Pick the worlds on motion, not on cards

Board A cards show a look. Whether a look HOLDS only shows in motion. After Board A:

- Shortlist with the operator, then build one **motion test per shortlisted style, in parallel, one builder each**:
  the SAME 3 bars and the SAME story beat in every test, 1080p, the track's own audio under it (`cut.mts`),
  written to `music-clip/motion/<id>/` (`scene.html`, `clip.mp4`, `frames/`). Each builder iterates at least
  three rounds against CRAFT.md and reports honest 1-10 scores, what was faked, and what a full film would need.
- Join the tests back to back in one file (`ffmpeg -f concat ... -c copy`) so the operator compares like with like.
- A test is 25-40 minutes of one builder and at most ~10 image turns. It is the cheapest decision in the film:
  on Sydney Sweeney one of five was dropped at this point ("did not hold very well"), two later tests (anime,
  comic) changed the plan, and the worlds' builders were the motion-test agents resumed with their context.
- **Check the map before choosing the bars.** A dry analysis labels sections from energy alone: it put verse 1 at
  0:17, and the generator's own word alignment (Suno: `audio-lyrics-alignment`, free) put the first verse line at
  0:34.6 - five tests had been staged on an instrumental groove. Read line times from the generator when the studio
  grant is not connected, and keep them in the plan (`worlds.json` `lyrics`), not in timeline.json.

## 2. The plan: `worlds.mts plan`

Write `music-clip/film/worlds.json` by hand and run
`npx tsx pipeline/music-clip/worlds.mts plan <folder> <folder>/music-clip/film/worlds.json`:

```json
{
  "title": "Sydney Sweeney - Three Dates",
  "segments": [
    { "id": "s1-paper-meet", "world": "paper", "bars": [1, 13], "in": "black", "out": "join j1: the cabinet screen fills the frame" },
    { "id": "s2-coinop-arcade", "world": "coinop", "bars": [13, 32], "in": "continues join j1", "out": "the table still on; join j2 continues it" },
    { "id": "s7-ending", "world": "paper", "bars": [68, "end"], "in": "white", "out": "black" }
  ],
  "joins": [
    { "id": "j1-paper-coinop", "atSegment": "s2-coinop-arcade", "host": "paper", "guest": "coinop", "fromOffset": -79, "count": 79, "what": "bar 12: the cabinet's screen plays the game's attract frames" }
  ],
  "arcs": [["intro", 1, 7], ["verse 1", 13, 19]],
  "lyrics": [{ "startS": 34.6, "endS": 37.1, "text": "...", "words": { "smile": 34.79 } }]
}
```

It writes `film/plan.json`: every segment's `startS`/`endS`/`frames` snapped to the output frame grid (the segments
of Sydney Sweeney tiled 6,144 frames exactly in four assemblies), each join's global guest frames and handle
folder, arcs with their mean intensity, bar start times, the lyric times. It refuses a plan whose segments do not
tile. Builders read ONLY plan.json for sections and lyrics (timeline.json's `beats` and `bands` stay the grid).

One folder per world: `film/<world>/scene.html` (one page whose `window.render(t)` covers all that world's spans
on the track clock, the gpuShot contract), `shots.json` (the shot list as data, with what carries across each
cut), art, plates with their prompts. Renders land at `film/segments/<segment id>.mp4`, cut over exactly the
plan's span; keep each round's renders in `film/segments/vN/`.

## 3. Characters that are the same people in every world

- One model sheet: the drawing the operator liked best (here the graffiti test's) is copied to `film/refs/` and
  passed as a reference image on EVERY character turn in every world. Write the design in words too, verbatim in
  every brief (hair, glasses, dress, shoes, satchel, manner).
- A track named after a real person gets an ORIGINAL character: no likeness, and never the real name in an image
  prompt; the name appears only as lettering in the world, drawn in code.
- What an image turn can and cannot do (Codex `codexImage`, measured on ~150 turns, none refused):
  - It keeps a character consistent across separate turns when an earlier sheet is passed as a reference.
  - It will NOT redraw a drawing in register: "the same drawing, eyes closed" comes back with every line moved.
    So there are no in-betweens. Animate by whole-pose swaps on the beat (on twos and threes), cuts, camera,
    mesh warps of hair and cloth, and blinks and winks PAINTED IN CODE on the open-eye cel.
  - Pose sheets on a flat key colour that is in neither character (lime props collide with a green key), sliced and
    keyed in code; a sheet with overlapping figures must be split by shape, not by column.
  - Pixel art: generate at full size, then downsample to the pixel grid and quantise to the scene's palette, or it
    sits in the frame as a smooth illustration.
  - Colouring on screen: generate ONE finished coloured drawing and derive the ink layer and the wash layer from
    it in code; flood-filling generated line art leaked and looked digital.
  - It reads its own imagegen skill file despite "do not read any file"; audit each `.log` for anything else.
- Draw text on a CPU 2D canvas: GPU canvas text varied by 1/255 between cold pages and broke purity.

## 4. What the notes taught, per kind of world

- **Flat cut-out figures (paper theatre):** never rig limbs on pins - "Arms buggy across all scenes". One
  WHOLE-FIGURE card per pose, drawn complete; a pose change is the card turning edge-on on its rod in two frames,
  on the beat. 16 cards a lead carried 69 s.
- **A game or any sequence of separately drawn pictures:** hard cuts between unrelated full-screen pictures read
  as "sudden illogical transformation". One continuous playthrough at fixed screen marks; close-ups arrive as
  cut-in bands over the running picture or by a zoom from the small figure; places change through things IN the
  world (a door, a gate, a map) that take time; everything that appears enters and leaves in view. Write one
  "carries across" line per cut in shots.json before rendering.
- **A 3D vehicle in a flat-art world** did not hold ("the 3D train movement does not look good, we should stay on
  the wall"). Keep the camera's 3D to the surface the art lives on.
- **Limited animation (anime, comic, sketchbook):** carried by cuts, close-ups, held poses under a moving camera
  and drawn effects cels; a tableau needs an event on every beat or it is the stillest stretch of the film.

## 5. Joins: compose the worlds into each other

A join through a shared flat colour leaves holes: v1 had 1.1 s and 1.4 s of black and a colour jump on bar lines.
The operator: "compose scenes together so the transition is as seamless as possible between artstyles".

- At each join one world is the GUEST and one the HOST. The guest renders **handle frames** - its own picture, one
  PNG per global frame, through its own post chain - into `film/handles/<join>/` with a `manifest.json`
  (`frames: [{frame, t, file: "f<frame>.png"}]`, t = frame/fps). A pre-roll (frames BEFORE the guest's segment) or a
  post-roll (frames AFTER it) needs the guest's scene to accept t just outside its span, closed-form.
- The host shows those frames inside a prop of its own world, frame for frame: a screen, a backdrop on a roll, a
  sheet pasted on a wall, a hole torn in a page. The prop must be 16:9. While the picture is small it takes the
  host's light and grade like any prop.
- The host's camera EASES into a lock where the prop fills the frame exactly; over the last frames it blends to
  drawing the handle frame straight to the output, bypassing its own grade, grain, vignette, depth of field and
  tone map. The cut then falls between identical pictures: 0 difference before encoding, 2-7 levels a channel
  after H.264 4:2:0 (most on saturated pixel art).
- The guest's own segment starts (or ends) on the continuation of the same picture: no flat-colour frame, and no
  beat event exactly on the cut unless a pop on the bar line is wanted.
- Order of work: guests write their handles FIRST; hosts build against a stand-in sequence of the right count and
  never render the final with it.

## 6. Assemble and measure before anyone watches

`npx tsx pipeline/music-clip/worlds.mts assemble <folder> <folder>/music-clip/film-vN-1080p.mp4`
(refuses a segment whose frame count is not the plan's; pictures stream-copied; ONE audio encode from the master,
found by the timeline's sha1 - an album folder holds many wavs, so `cut.mts` needs `--audio` there).

Then, on the assembled file, before the operator sees it:

```bash
ffmpeg -i film.mp4 -an -vf "blackdetect=d=0.1:pix_th=0.10" -f null -      # holes (lib/cut/blackScan.ts: d=0.2 misses 3 frames)
ffmpeg -i film.mp4 -an -vf "freezedetect=n=0.001:d=0.4" -f null -          # held frames
```

and a sheet of the frames either side of every join (`select='eq(n,A)+eq(n,B)...',tile`), plus a contact sheet.
Builders' own checks passed every segment whose join had a second of black in it; only the assembled file shows it.

## 7. The notes page

The operator does not read md or json. One artifact page (db + user capabilities) per film:

- the cut on the measured song (sections, intensity, sung lines, a lane of which world holds each bar);
- one card for the whole cut and one per segment: a 720p copy of the segment (each binary under 15 MB:
  `-crf 25 -maxrate` from the duration), what happens with timestamps, the builder's own named weak shots, and
  a verdict slip (Keep | Rework | Redo) with a note field, stored one doc per card;
- your own measured defects listed on the whole-cut card. The operator then writes "resolve your findings" and
  spends his words on what only he can see.

Read the verdicts from the page before any work; never write one. Send each builder the operator's note VERBATIM
plus the builder's own findings. A segment marked Keep is not restaged. When the operator asks for proposals,
put them on the page and build nothing; when he says execution matters more than scenario, build the options in
parallel and let him pick the winner.

## 8. What is kept when a film is done

The operator's wrap of Sydney Sweeney: "remove outputs and artifacts which we won't need for any other videos as
lessons. Keep final cut of full video only". Kept: the final 1080p render, and a 3 MB kit of source (every
world's scene code, shot lists, image-prompt scripts, the plan, the builder brief, the Short's reframe list) on
the render box at `foundry-out/music-clip/sydney-sweeney/kit/` (its README says what each file shows). Deleted,
after asking about each irreversible group: the art, handle frames, segment renders, earlier cuts, motion tests,
rejected endings, the Short and the upload copies - 6.4 GB. The kit does not render; it is for reading.
Copy the kit BEFORE deleting, check the clip folder for links first, and confirm the final cut's frame count
before and after.

## 9. Briefing a builder

A resumed motion-test agent knows its engine; a fresh one knows nothing. Either way the brief carries: what was
decided and the operator's words; plan.json and what in timeline.json is wrong; the two characters verbatim; the
segment's bars and exact times with the lyric word times that events must hit; the handshake or join at each end;
the deliverables and the frame count; the image-turn budget and prompt rules; the method (shot list first, coverage
before polish - "a complete segment at 7/10 beats a third of one at 9/10" - three rounds of shoot, OPEN, fix;
frames pulled from the ENCODED file); the rules (write only in its own folder, no test suite, never kill another
builder's process); the report format (frame count, per-arc summary, honest scores, the three weakest shots with
timestamps, what was faked, image turns used). Put what all builders share in one file in the clip folder and
point each at it.
