---
name: master-audio
memory: none
category: Content
description: Master finished songs with the studio's handshaked default recipe (MASTER_DEFAULT, deep-1 since 2026-11-24 - tone-1's linear-phase tonal correction plus depth, a mono low end, side highs and bass harmonics; no compressor, no limiter, one static gain to -14 LUFS stopped at -1 dBTP), headless, from a file path. Wraps pipeline/master-trial.mts - the sidecar master verb, an independent re-measure of the written file and the -14 +/- 0.5 LUFS / <= -1 dBTP / no-clip acceptance - and writes the master into a `master/` folder beside the source, which is only read. $0, local CPU, no vendor. Invoke with /master-audio <file.wav|folder> [more files...] [--recipe <id>] [--out <dir>].
argument-hint: "<file.wav|folder> [more files...] [--recipe <id>] [--out <dir>]"
allowed-tools: Read, Bash, PowerShell, Glob
---

# Master audio: a song in, the studio's master beside it

A thin wrapper. The engine is `pipeline/master-trial.mts` over the audio sidecar's `master` verb
(`pipeline/audio/master.py`, chain `pipeline/audio/master_deep.py`); the recipe is whatever
`MASTER_DEFAULT` in `packages/domain/src/release.ts` names. The skill owns no DSP and **never
edits a recipe**: a changed sound is a new recipe row (append-only), chosen by the owner by ear.

Headless use, from any shell:

```sh
claude -p "/master-audio \"C:\path\to\Song.wav\""
```

## What the default does (deep-1)

1. tone-1's correction toward the recipe's target shape (`targets/misu-vol2.json`), plus a fixed
   deep curve (low shelf +3.5 dB @90 Hz, bell -2 dB @300 Hz, high shelf +2 dB @10 kHz) - one
   linear-phase FIR on every channel;
2. side channel: lows removed below 120 Hz, +4.5 dB from 2.5 kHz (linear-phase);
3. bass harmonics from 40-110 Hz (tanh, 4x oversampled);
4. one static gain to -14 LUFS, stopped at -1 dBTP - never limited.

Measured on "Names Held Fast" (2026-11-24): low +2.3 dB, air +2.4 dB, width -1.3 dB, ~26 s for five
minutes. History and the audition table: `docs/concepts/distribution/mastering-research.md`.

**Headless differs from the app in one way:** the app's master job aims step 1 at the song's
house-genre reference (its kept local files, `lib/audio/houseCurve.ts`). A loose file has no house
genre, so here step 1 aims at the recipe's own Misu Vol 2 curve - the same fallback the app uses for
a take with no house genre. Say so in the report.

## Procedure

1. **Parse the arguments.** Paths may contain spaces: keep each quoted path whole. A folder means
   its top-level `.wav` files (`--dir`). `--recipe <id>` passes through as `--recipes <id>` (only when
   the person named one; otherwise the default is the engine's). `--out` overrides the output folder.
2. **Check every input exists** and is audio (`ffprobe -v error -show_entries stream=codec_name,sample_rate,channels,duration -of default=nw=1 <file>`).
   A missing file is reported and skipped, never guessed.
3. **Choose the output folder:** `--out`, else `<source folder>/master/` (one per source folder; the
   engine refuses to write into the sources' own folder). A subfolder also keeps the master out of an
   album folder's top level, which `/music-video` reads as its track list.
4. **Isolate the stores** before running anything: the trial does not open the kernel store, but set
   `GRAVITONE_STORE_PATH` to a temp file anyway (repo law: nothing a session runs opens the operator's
   store). Never pass `--adopt` unless the person asked for the master to be filed as a take.
5. **Run from the repo root** (`@gt/*` resolves there), one source folder per call:

   ```sh
   GRAVITONE_STORE_PATH="$(mktemp -u).sqlite" npx tsx pipeline/master-trial.mts --files "<a.wav>" ["<b.wav>" ...] --out "<dir>"
   ```

   Progress goes to stderr, one line per master: before -> after LUFS, dBTP, LRA, time, and `MISS
   <reason>` when acceptance failed. Exit 0 = every master passed, 1 = a master failed or missed the
   window, 2 = usage. A five-minute song takes ~30 s; several files run one at a time.
6. **Report, per song,** with full absolute paths: the master file
   (`<dir>/<stem>.<recipe>.wav`, 24-bit 48 kHz), before -> after LUFS and dBTP as the re-measure read
   them, pass or the miss reason verbatim, and the A/B page `<dir>/listen.html` (original and master
   at matched loudness). A song that stops at the -1 dBTP ceiling below -14.5 LUFS is a real miss:
   report it as such - the chain does not limit, by the owner's ruling, so it is never "fixed" by
   adding a limiter or another recipe.

## Never

- Edit `RECIPES` rows, `MASTER_DEFAULT` or the target curves - those are the owner's picks by ear.
- Overwrite or move a source file; write anywhere but the output folder.
- Spend: there is no vendor here. If something asks for a key, stop and say what asked.
