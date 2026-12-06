# Adopted skills

Ten skills. Eight adopted on 2026-08-11 from `dolla/personas/.claude/skills/` and adapted to this repo:
a UI-first Next.js 16 prototype of a content-production studio, running entirely on mocked fixtures
in `app/_studio/`, with no backend, no tests and no deploy target yet.

| Skill | What it does here |
|---|---|
| `perfect` | The direction-and-delivery loop: propose 5 challenged directions per context, gate them with the user, build accepted ones with grouped builder subagents on one branch. |
| `explorer` | Daily sweep of one context — 10 items, triaged, executed in-session. Ranks design-language violations and dishonest fixtures above hardening. |
| `research` | Turns an external source into Code (execute now) / Direction (file for `/perfect`) / Reference (backend decision) / **Craft** findings. Craft mode measures exemplar work and writes `knowledge/` — the grounding layer step surfaces are designed against. |
| `prototype` | Directional variants behind a tab switcher for one surface, then consolidate the winner. |
| `uat` | Character-driven acceptance in two levels: L1 theoretical over the code, L2 empirical in a real browser. Judges the *interface*, never model output — nothing generates yet. Sibling to `gauntlet`: same philosophy, **different subject** — `uat` tests the app, `gauntlet` tests the methodic. Do not merge them; a run that tries to do both does neither. |
| `ship-loop` | Long-horizon ship-readiness loop: 8-dimension scorecard, user-gated milestones, verification gate. |
| `leonardo` | Image generation for product-surface assets and fixture stills. |
| `motionize` | Traced, motion-animated SVG glyphs for states that deserve explaining. |
| `scout` | Written here 2026-10-22 (spark `media-training-loop`); the successor of `train-style` (retired, its LESSONS.md moved here) and of dojo's hand-run corpus study. A bounded nightly loop on the operator's Claude seat: searches the web and YouTube around `knowledge/scout/watchlist.md`, drives `pipeline/scout.mts` to ingest and replicate (extracted styles, scene recipes with replica stills and at most two Hailuo clips, craft findings) inside a $15 night, and leaves ONE Board packet `pkt:scout:<night>` for the morning. Never keeps or commits on the Board. `/scout folder <dir>` is train-style's folder path. Scheduled by `pipeline/scout-schedule.ps1` (the operator installs it). Operator doc `docs/scout.md`. |
| `scout-muse` | RETIRED 2026-10-25 (spark scout-vision S3): merged into `/scout` - characters grow from character seeds in the one loop, with card rules by audience and app, judged reference sheets and casting. The four muse nights are a read-only archive (`status --wing muse`). Operator doc `docs/scout.md` `## Characters (the muse wing, merged)`. |
| `music-video` | Written here 2026-10-12. An album folder in, `<track>.mp4` + `<track> - youtube.txt` beside each source out, unattended on the render box. Wraps `pipeline/music-video.mts` (plan / run / collect / status) over the Settled column's music-video queue (`lib/sound/mv/`). Spends ~71 Leonardo studio credits and up to two text turns per track; `run` refuses without `--yes`. |
| `studio-agent` | Written here 2026-10-29 (spark `audio-agent-studio` S2). Claude Code as the agent behind the audio studio (`/audio?s=studio`): connects to the MCP door with an act token named `studio-agent` (`claude mcp add`, local scope), reads `gt_read audio_guide` once, long-polls `audio_inbox`, makes the music on the local band for $0 (`audio_render` / `audio_mix` / `audio_rewrite` / `audio_audition`) and answers each dock message with one door-validated `audio_turn`. Never spends; Suno and ElevenLabs are out of scope. Operator doc `docs/mcp.md` `## The audio studio`. |
| `reel-agent` | Written here 2026-11-22 (WP-C). Claude Code as the agent behind `/reels/new`: an act token named `reel-agent`, `gt_read reel_guide` once, long-polls `reel_inbox`, and answers each line with one door-validated `reel_turn` - a few words and one proposal the person accepts (`draft` fills the card, `moodboard` makes 3 Codex concept images on the ChatGPT seat, `create` makes the reel). Never spends without the person's accept; moodboards are look references with invented numbers. Operator doc `docs/reel.md` `## The conversation before a reel`. |
| `rep` | Written here 2026-12-06 (spark robot-repertory, stage 1). Robot World sketches played by a standing kit and judged by the owner in motion: a sketch is data, the stage page draws it, code mixes tone speech, recorded hits and a bed, seven gates read the encoded file, verdicts are exchanged on one desk page. Wraps `pipeline/rep.mts`. Nothing spends or uploads; the pitch round, night lane and upload door are stage 2. Operator doc `docs/rep.md`. |
| `master-audio` | Written here 2026-11-26. A song file (or folder) in, the studio's default master out in a `master/` folder beside it: `MASTER_DEFAULT` (deep-1) through `pipeline/master-trial.mts`, re-measured against -14 +/- 0.5 LUFS / <= -1 dBTP, with an A/B `listen.html`. Headless: `claude -p "/master-audio <path>"`. $0, local CPU; never edits a recipe. |
| `gauntlet` | Adopted 2026-08-12 from `dolla/kp/.claude/skills/uat` (v1.5). Battle-tests the **research methodic**, not the UI: 20 Creators across Geopolitics / Tech / Fraud / Entertainment run their own topics through `RESEARCH-PROMPT.md` → notebook → board → engine, every finding names the artifact it indicts, and a Fable judge rules on which domains need their own **lens** versus different content in the same mechanism. Overlay in `gauntlet/`. |
| `yt-channel` | Written here 2026-11-22 (spark `youtube-channel-fleet` WP3). Creates ONE YouTube brand channel from a card in the accounts registry, operator present: drives the operator's signed-in Chrome through "Create a channel" with the card's name and handle, reads the channel id, then hands back for `connect` and `apply-card`. Never loops; stops at any captcha, phone, password or unusual-activity page. Operator doc `docs/publish.md`. |

## The three facts every one of them was taught

1. **`context-map.json` (repo root) is the taxonomy, and the Personas app owns it.** 4 groups,
   4 contexts, 28 files — small enough to read whole. `/perfect`, `/explorer` and `/uat` all walk it.
   The Personas app (project `gravitone`) scans the repo with an LLM, stores the contexts in its own
   SQLite DB, and **exports** this file plus the managed block in `CLAUDE.md`. There is no import
   path, so **a hand edit is erased by the next scan** — change the taxonomy in Dev Tools → Context
   Ledger and rescan, or pin a context you have curated. Skills report drift; they never repair it.

   Its schema is the Personas one (`generator: "personas-context-scan"`, flat `groups` + `contexts`,
   snake_case `file_paths`, plus `keywords` / `entry_points` / `cross_refs` / `provenance`) — **not**
   the Vibeman schema `arm/context-map.json` uses. Don't copy shapes between the two repos.

   Contexts are broad on purpose: the scan enforces 10–30 files each, so `production-phases` holds
   all five phase surfaces. Scope inside a context and say so, rather than wishing for a finer map.
2. **`components/ui/tokens.ts` is the only file allowed a colour literal.** Everything else consumes
   the `--gt-*` vars or the exported constants. This is the rule most likely to be broken by a
   subagent that never read the README.
3. **The product is mocked, on purpose.** The gates are `npx tsc --noEmit` and `npm run build` —
   there is no linter and no test suite, and claiming one ran is fabricated evidence. Ideas that need
   a backend get *recorded*, not built.

## Craft knowledge vs session memory

Two different stores, and mixing them is the mistake to avoid:

- **`knowledge/`** — versioned, in git, the asset. What we know about making content: per template,
  per step, with evidence labels and sample sizes. Written by `/research --craft`; **read by
  `/prototype` and `/perfect` before designing any step surface.**
- **`.vault/`** — gitignored, disposable. What happened in a session: run records, coverage, the
  direction queue.

A craft rule in `.vault/` is lost work; a session log in `knowledge/` is noise.

## Memory

All durable state lives in `.vault/` at the repo root — Obsidian-openable and gitignored:

```
.vault/
  Perfect/      Perfect.md, config.md, contexts/, directions/, sessions/
  Explorer/     sweeps/, coverage.md, passes.md, state.md
  Research/     one note per run
  Reference/    external tools/services to decide on when the backend is designed
  ShipLoop/     state.md, backlog.md, journal.md, decisions.md, value-case.md
  Lessons/      shared across skills, one file per date
  Patterns/     shared: user-preferences.md, explorer-preferences.md, descoped-reopenable.md
  active-runs.md   the coordination ledger for parallel CLI sessions
```

`.vault/Perfect/directions/` is the queue `/perfect` builds from — `/research` and `/uat` may file
into it, but **only with the user's explicit acceptance**. Seeding it quietly steers a loop the user
owns.

## Setup before first use

- **`/motionize`** needs its own deps: `cd .claude/skills/motionize && npm install`. Its first run in
  this repo must also port `MotionizedGlyph.tsx` + `motionPresets.ts` from the Personas repo into
  `components/ui/` — they do not exist here yet, and the skill says so.
- **`/leonardo` and `/motionize`** need API keys in `.env`: `OPENAI_API_KEY` (or `LEONARDO_API_KEY`),
  plus `GEMINI_API_KEY` / `QWEN_API_KEY` for vision checks.
- **`/uat`** L2 needs a browser driver. Playwright is **not** a dependency here; `/uat init` will ask
  before adding it, and runs L1-only (saying so) if it is absent.

## Not adopted

`patterns/` in this directory was auto-generated by the Personas workspace projection, not by this
adoption. It points at `.claude/patterns/`, which does not exist in this repo, so it will misfire if
invoked — delete it or let the projection stop writing it.
