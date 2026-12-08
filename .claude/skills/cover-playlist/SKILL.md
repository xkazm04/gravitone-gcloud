---
name: cover-playlist
memory: none
category: Content
description: Mirror a YouTube playlist on this box's GPU - every track downloaded as mp3, its melody transcribed by SheetSage2 and rendered as five YuE2 takes in a style the operator names per track, each take saved as a 320 kbps mp3 in a folder per track. Free (local ComfyUI models, no vendor billed). Wraps pipeline/cover-playlist.mts (plan / run / status); each track is a real cover record and `job:cover:<id>`, so it also sits on /audio's cover desk and in Runs. Invoke with /cover-playlist <playlist-url> [--out <dir>] [--rights own|licensed|third-party-uncleared], or /cover-playlist run|status <dir>.
argument-hint: "<playlist-url> [--out <dir>] [--rights ...] | run <dir> [--only 1,3] [--limit N] | status <dir>"
allowed-tools: Read, Edit, Bash, PowerShell, Glob, Grep, AskUserQuestion
---

# Cover playlist: a playlist in, five mirrors of every track out

A thin wrapper over the cover route (docs/audio-cover.md; "A playlist" is this skill's section). The engine is
`lib/sound/cover/playlist.ts` + the cover producer; this file only sequences it and asks the operator what only
the operator knows.

```
npx tsx pipeline/cover-playlist.mts plan <playlist-url> --out <dir> --rights <declared> [--holder "<name>"]
npx tsx pipeline/cover-playlist.mts run <dir> --yes [--only 1,3,5] [--limit N] [--wait-min 240]
npx tsx pipeline/cover-playlist.mts add <dir> <video-url> [--style "<text>"]   # one more video, as the next row
npx tsx pipeline/cover-playlist.mts status <dir>
```

Output: `<dir>/cover-playlist.json` (the manifest) and `<dir>/<nn> <title>/{source.mp3, take-1..5.mp3}`.
Default `<dir>`: `foundry-out/cover-playlist/<list id>/` (gitignored).

## The loop

1. **Preflight** (one Bash call): `yt-dlp --version`, `ffmpeg -version | head -1`, and
   `curl -s -m 5 $COMFY_URL/queue` (default `http://127.0.0.1:8188`). ComfyUI down is a stop: say so, do not
   start it (a shared service; never /free, never restart it).
2. **Rights.** Ask once if `--rights` was not given: `own`, `licensed` or `third-party-uncleared`, no default.
   Warn, never block: an uncleared list still runs; `plan` prints the consequence (a cover carries the source's
   melody; YuE2's weights are CC BY-NC 4.0). Never describe a run as aimed at passing anyone's upload screening.
3. **Plan.** Run `plan`. It lists the playlist (nothing downloaded) and keeps every style already written.
4. **Styles - the operator's ear first.** Each row needs `style` (comma tags, <=1000 chars); a row without one is
   skipped, never guessed. Show the list and ask the operator what each track sounds like to them. You may offer
   DRAFT styles from what you know of a track, labelled as drafts - listener models and figures put the wrong
   genre on the first mirrored song and only the operator's ear caught it. Write the accepted styles into the
   manifest with Edit (optional per row: `lyrics`, `startS`, `endS`). No artist names in a style.
5. **Run** in the background (`run_in_background`): it blocks on the GPU, about 5-10 min for a 2 min song and
   20-30 min for a 4-5 min one (measured 2026-12-05 over 16 tracks, five takes each).
   A worker already driving `gpu.local` is waited on (`--wait-min`); a run killed midway is resumed by running
   it again - exported tracks are skipped, a cover in flight is collected, a failed one retried as the same job.
6. **Report**: per track the take count and folder, every failure verbatim from the manifest's `error`, the
   rights line once. The operator picks by ear - in the folder, or on `/audio?s=cover`.

## Rules

- The STORE is the operator's real one (the covers land on the desk). A rehearsal or test sets
  `GRAVITONE_STORE_PATH` and `SOUND_STORE_DIR` to temp paths first.
- Longer than 360 s: the first 355 s unless the row names `startS`/`endS` (YuE2's ceiling is 360; a cut at exactly 360 s split a note SheetSage2 refused). A cover that failed at `transcribe` is retried as the same job with the same section, so to change its section, drop the row's `coverId` and run again (a new cover).
- Never delete covers, takes or ComfyUI outputs; nothing here pushes, uploads or publishes.
