# Robot parody trailers (channel P2, "Coming Soon")

Thirty-to-fifty-second trailers for famous films, remade in a robot world and played as real releases there. The
world is **Cinebot Pictures**: robots only, humans absent or a prop, photoreal footage shot as a named kind of
footage, one robot-only rule (battery, port, warranty, content policy) breaking each dramatic beat. The ten
trailers come from the thirteen saved concepts in `foundry-out/scout/contest-shortlist/robot-recast-scenes/`
(Caesar dropped: not a film; the two Titanic and the two Lord of the Rings concepts each merged into one trailer).

| Film | Trailer | From |
|---|---|---|
| The Terminator | Batch Seven | A-01 |
| A Few Good Men | Code Red, Hypothetically | A-02 |
| Predator | Pairing | A-03 |
| Titanic | I'll Never Let Go | A-05, C-02 |
| Saving Private Ryan | Sorry, I Didn't Catch That | A-06 |
| The Lord of the Rings | Forty Miles to a Charge | B-09, A-08 |
| The Empire Strikes Back | Previous Owner | B-05 |
| Pulp Fiction | Say "What" Again | B-10 |
| 300 | The Follow-Through | C-01 |
| The Exorcist | Two Speeds and Reverse | C-03 |

## The waves

1. **Visual casting (this wave).** 28 characters, five images each, one chassis lens per image (practical suit,
   appliance, heavy plant, retro plastic, current-gen). `roster.json` holds the world, the lenses and the cast.

   ```bash
   npx tsx pipeline/parody/casting.mts build --out foundry-out/parody-trailers/casting-1
   npx tsx pipeline/scout-codex.mts --queue foundry-out/parody-trailers/casting-1/queue.json \
     --out foundry-out/parody-trailers/casting-1 --workers 3
   ```

   Drawing runs on the ChatGPT seat through `codex exec` (no extra cost, about 65 s an image, resumable: start it
   again with the same `--out`). Open `foundry-out/parody-trailers/casting-1/verdict.html`: one pick per character,
   or "None work, re-roll" with a note. It autosaves in the browser; **Save verdicts.json** writes the file the next
   step reads. Rebuild the page after more images land (the page reads the folder, not a snapshot).
2. **Voice casting** (deferred until after the keyframes). Five voices per picked character. Reuse the casting stage of spark `concept-casting-stages`
   once it has had its first live run; the picked image is the voice brief's visual anchor.
3. **Trailer keyframes** (before voices, operator 2026-11-11). A trailer, not the film retold: the film's most iconic
   moments out of story order, cut as open (narrator over the world), setup, turn (the robot joke lands), rise, climax
   (the famous line), title card, button. `shots.json` holds seven or eight shots per trailer; `vo` is the narrator,
   laid over at the cut, and `motion` is the H3 clip's own line (speech, `Sound: ...`, `No music.`), neither drawn.
   Every shot names the real film's `still` its camera comes from. `stills.mts` fetches a film's curated stills from
   film-grab.com with a numbered contact sheet; `keys.mts` attaches each still as a grey blurred PLATE (camera,
   blocking and light, never a face). A Few Good Men is not on film-grab: its shots carry the camera in words, or drop
   screenshots in as `stills/fewgoodmen/NNN.jpg`.

   ```bash
   npx tsx pipeline/parody/stills.mts fetch terminator https://film-grab.com/2015/05/15/the-terminator/
   npx tsx pipeline/parody/keys.mts build --casting foundry-out/parody-trailers/casting-1      --verdicts <casting-verdicts.json> --out foundry-out/parody-trailers/keys-2 [--pick terminator-assassin=c1]
   npx tsx pipeline/scout-codex.mts --queue foundry-out/parody-trailers/keys-2/queue.json      --out foundry-out/parody-trailers/keys-2 --workers 3
   ```

   The picked variant of each shot becomes that trailer's `/trailer-clip` keyframe; voices follow, with the narrator as
   one more voice to cast.
4. **Motion from the film (21 takes rendered 2026-12-06, verdicts open).** A robot shot borrows a film shot's performance, timing and
   camera; no source pixel or sound is in the output. `motion-shots.json` names the second of the clip, `motion.py` makes
   a grey blurred clip and a steadied depth clip from it, and the shared H3 runner renders the ways of feeding it in.

   ```bash
   python pipeline/parody/motion.py prep      # needs the source in foundry-out/parody-trailers/motion-1/src/<src>.mp4
   npx tsx pipeline/scout-codex.mts --queue foundry-out/parody-trailers/motion-1/queue.json --out foundry-out/parody-trailers/motion-1/starts --workers 3
   python pipeline/parody/motion.py jobs [--only <shot>] [--recipes R0,R1,R2,R3] [--seeds 1,2]
   python pipeline/production-shots.py foundry-out/parody-trailers/motion-1/jobs/<job>.json ...
   python pipeline/parody/motion.py page      # motion-1/verdict.html; build it again as takes land
   ```

   First samples (one shot, one seed): the grey clip (R1) and the depth clip (R2) as loose references both looked very
   nice to the operator, almost the same; depth as strict control (R3) was lower quality and blurrier, and it reshaped
   the robots. In the batch of 18 that followed, 107 frames took about 4 minutes with no clip and 11 to 12 with a loose
   reference (the samples took 29, cause not found); 73 frames took 3, 7 and, with strict control, 4. The look in a job
   covers ONE shot: the Titanic takes turned to night halfway because the trailer's look names sunset, then night.
   **A scene (first shot rendered 2026-12-07, verdict open).** Several shots of one place, with speech. `scene-what.json`
   ("Say 'what' again") holds six shots on one clip, the two camera sides of one empty room, and each shot's `say`. Draw the
   rooms first; each start frame attaches the room of its side. A shot with `say` keeps the sound H3 makes.

   ```bash
   python pipeline/parody/motion.py rooms --set what      # then scout-codex.mts --queue .../scene-what/rooms.json --out .../scene-what/rooms --workers 1
   python pipeline/parody/motion.py prep --set what       # then the start frames and jobs as above, each with --set what
   ```

   Shot w1 (124 frames, R1, sound): 13 to 14 minutes a take. Two seeds, no voice sample: the median pitch was 110 and 111 Hz
   for the hitman, 260 and 239 Hz for the smart speaker. Pitch is not identity; the ear decides.
5. **Nightly composition.** Channel card `foundry-out/scout-channels/P2.json` (local, gitignored). Once the picks
   are in, set the channel look with `scout.mts channel-look P2 "<text>"` and import one episode per trailer.

## Rules held

- A character is recognised by role, silhouette and costume, never the original's exact look (the character-mirror
  measurement: Vader and Yoda came out as copies when the film's look was the brief).
- No actor's likeness, logo, title mark or score. Robots carry no human faces.
- A film clip is a transient input: the model sees it only grey and blurred or as depth, and it is deleted after the verdicts.
- Casting images are drawn on the seat: nothing here spends on a vendor, opens the store, or writes a verdict into a night.
