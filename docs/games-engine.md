# The game engine: plan

Spark `game-engine`, 2026-12-08. Follows spark `games` (S1 and S2 on main, S3 on `worktree-spark-games`).
Reference engine: Ren'Py, commit 4eda02ec. We take its concepts and none of its code.
Built so far: all of E1's code, on `worktree-spark-game-engine` (see "E1 as built"). E2 to E5 are plan.

## Summary

A Gravitone game becomes a real visual novel: story logic, saves that survive edits, music, motion, expressive
portraits and a full player shell. The same engine then runs with as much AI freedom as the designer allows, from a
fully scripted story to a world in which a model writes the scenes between fixed landmarks.
Finished games leave Gravitone as a web build, later also as a Ren'Py project for desktop, mobile and Steam.

## Owner decisions

| Question | Decision |
|---|---|
| AI during play | All three modes, set per game: scripted, live moments, live world |
| Control in a live world | The designer fixes the world and its landmarks (key scenes, endings); the model writes between them |
| Live play outside the studio | Not yet. A good live run can be kept as scripted screens and released |
| Pictures in live play | Prepared background and portrait at once; a full picture fades in if it is drawn in time, and is kept |
| Staging | Full pictures plus speaker portraits, 3-5 expressions per main role |
| Release | Web build, then Ren'Py export |
| First version | Player shell, sound and motion, story logic. Languages come later |
| Menus (2026-12-08) | "Doors" for The Lantern Quarter; and every game can have menus a model designs for it, three at a time, the owner picks |
| Voices (2026-12-08) | George and Eldrin rejected. Every role and the narrator is cast from a round of several voices a model puts together, in games and in productions |

## The rule that makes one engine out of three modes

**Everything the player sees is a `Screen` that passed the door.** An author writes it beforehand, or a model proposes
it during play; both go through the same schema, the same reference checks and the same reducer.

- The engine owns the state. A model never writes flags, saves or the graph; it proposes, and the engine applies only
  declared flags with values in their domain.
- Saves, back, history, skip, sound and portraits are built once and work in every mode.
- Every live feature has an authored fallback, so a game stays playable when no model answers.

## What Ren'Py has, and what we do about it

| Concept | Decision | Stage |
|---|---|---|
| Conditions, automatic jumps, conditional lines | Adopt, as typed data | E1 |
| Hidden, locked, one-time choices; timed choices | Adopt | E1 |
| Save, load, autosave, quick save, recovery after script edits | Adopt; validated JSON, not pickled objects | E1 |
| Rollback and roll-forward per line | Adopt; our immutable walk makes it cheap | E1 |
| Seen text, skip, auto-forward, history | Adopt | E1 |
| Title, game menu, preferences, endings, gallery, replay | Adopt, drawn from the picked `HudStyle` | E1 |
| Music, effects, voice mixers, ducking | Adopt | E1 |
| Transitions, camera moves, shake, weather, colour mood | Adopt as closed presets | E1 |
| Image prediction | Adopt: preload what every offered choice leads to | E1 |
| Side image | Adopt: portraits with expressions | E1 |
| Lint | Ours is stronger; close its gaps and add the state search | E1 |
| Testcases | Adapt: saved walks by choice id | E1 |
| Progressive web download | Adapt | E2 |
| Desktop, mobile, Steam | Through an exported project | E5 |
| Translation | Adapt: keyed by our ids plus a source hash | later |
| Call and return, speech bubbles, page mode, text marks, achievements, movies | Adapt | later |
| Cut-out stage, layered images | Not chosen | - |
| Screen language, Python, custom shaders, Live2D, minigame code | Skip: the validator cannot check them | - |

## Measured before planning (2026-12-08, this machine)

- **The state search is affordable.** Keeping only flags that a later condition can read, The Lantern Quarter
  (326 screens, 524 choices) is searched completely: 512,277 states in 1.3 s. Without that reduction it passed
  2,000,000 states unfinished. No stuck state, no unreachable screen, all 7 endings reached.
- **A live screen takes seconds, not milliseconds.** One screen (3 lines, 3 choices) from a 13.9 KB prompt through the
  Claude CLI, n=3 each: Sonnet 5.5 took 7.6-8.3 s, Haiku 5.5 took 11.3-14.3 s. All six parsed with the right counts; story
  quality was not judged. About 3 s of each was outside the API call.
- **A web build is a reasonable size.** Estimated from 23 of 366 PNGs: 1,120 MB as PNG, about 124 MB as WebP at
  1600 px, about 78 MB at 1280 px.
- **File count needs care.** 326 pictures and 702 voice takes are 1,028 files. itch.io allows 1,000 files, 500 MB in
  all and 200 MB per file (https://itch.io/docs/creators/html5, read 2026-12-08).

## Stages

Each stage ends in something playable. E1 is specified for building. E2-E5 fix the shape and the contracts that E1 must
not break; each gets its own brief when its turn comes.

### E1 - the engine

**E1-0, the base (Director).**
- Land S3 after the owner's round-2 verdict. It merges cleanly onto local main. Against origin/main ten files conflict,
  nine of them main's own divergence, and `devices/useTarget.ts` imports `lib/useRemembered.ts`, which origin deleted:
  move it to `@gt/ui`'s stored hook.
- Route the agent's `write` and game-art's writes through `mutateGame`. Today an edit landing between their read and
  their write is lost.
- MCP `agentScreens` kept only `image` and takes when an agent rewrote a screen. `app/_server/mcp/tools/gamesFields.ts`
  now names whose every field is, total over the type, so a new field left out does not compile. Staging an agent leaves
  out is kept; `null` clears it.
- Replace the narrator voice. George expires on 2026-12-31 and the vendor names Eldrin as its replacement; the owner
  chooses by ear.
- Make one real cast voice and a few real takes on a receipt the owner confirms. Voiced play has only run on silence.

**E1-1, the contract (Director, before the fan-out).** New optional keys only, so every existing `game.json` still
parses. Absent = key omitted, never null or 0.

```ts
// packages/domain/src/gameExpr.ts
type Expr = Cond | { all: Expr[] } | { any: Expr[] } | { not: Expr };   // depth <= 4, leaves <= 16

// packages/domain/src/game.ts
Choice.when?: Expr                         // was Cond; a Cond is an Expr
Choice.closed?: "hide" | "lock"            // absent = lock, today's behaviour
Choice.closedNote?: string                 // <= 80, shown on a locked choice
Choice.once?: true                         // gone once taken on this walk
Line.when?: Expr
Line.pose?: Pose
Line.sfx?: string                          // a Track id of kind sfx
Line.beat?: "shake" | "flash" | "zoom"
Screen.sets?: Assign[]                     // applied on arrival, before the lines; the start screen included
Screen.next?: Route[]                      // <= 6
Screen.timer?: { seconds: number; choiceId: string }   // 5-60
Screen.staging?: { enter?: Enter; motion?: Motion; mood?: Mood; weather?: Weather; music?: string | "none"; sfx?: string }
type Route = { id: string; to: string; when?: Expr; sets?: Assign[] }
type Enter = "cut" | "dissolve" | "fade" | "wipe" | "push"
type Motion = "still" | "push-in" | "pull-out" | "pan-left" | "pan-right" | "drift"
type Mood = "none" | "night" | "memory" | "danger" | "dream"
type Weather = "none" | "rain" | "snow" | "dust" | "embers" | "petals"
type Pose = "neutral" | "glad" | "angry" | "afraid" | "sad" | "surprised" | "sly" | "tired"
Location.music?: string; Location.weather?: Weather
Role.portraits?: { pose: Pose; blobSha: string; at: string; dry?: true }[]
Role.voiceDry?: true; Take.dry?: true      // a dry voice or take no longer counts as made
Take.textHash?: string                     // text + direction; absent = the old character-count check
Game.tracks?: Track[]                      // <= 64
Game.retired?: string[]                    // deleted screen ids, kept by the store; the door refuses their reuse
Game.tests?: { id: string; name: string; picks: string[]; expect: { screen?: string; flags?: Cond[] } }[]
type Track = { id: string; name: string; kind: "music" | "sfx"; blobSha: string; seconds: number;
               loopFrom?: number; loopTo?: number; gainDb?: number; takeId?: string }
GameLook.title?: { screenId: string }
HudStyle.portrait?: { side: "left" | "right"; shape: "square" | "round" }   // absent = left, square
```

Rules the types cannot say:
- **After the last line** the player sees the open choices. If none is open, or the screen has no choices, the first
  `next` route whose condition holds is taken on the player's press. An unconditional last route is therefore the
  guaranteed way out of a screen whose choices may all close.
- A route always waits for a press, or for auto-play, so a loop of routes cannot hang the player.
- **Order on arrival:** the choice's or route's `sets`, then the screen's `sets`, then the lines.
- **Music and weather resolve** screen, then location, then none. They never depend on the path taken, so merged
  branches, back and loading all agree. The same track keeps playing across screens.
- A timer starts when the choices appear, pauses under any menu, and is switched off by the "no time limit" preference.
  Its choice has no `when` and no `once`.
- `once` is read from the walk, so back undoes it without extra state.
- Back, skip and reduced motion turn every transition into a cut and fire no effects.

```ts
// packages/domain/src/gamePlay.ts - the story's rules, over a Walk
Step.via?: { choice: string; label: string } | { route: string }
offered, shown, spoken, routeOf, stepTo, stepsFrom, choose, follow, takenOn
// packages/domain/src/gameRun.ts - the player's position, over a Play
type Play = { walk: Walk; line: number; future: string[] }              // line counts SPOKEN lines; choice and route ids
startPlay, arrive, advance, choose, back, forward, historyOf            // pure

// packages/domain/src/gameSave.ts (zod in gameSave.schema.ts)
type GameSave = { v: 1; slug: string; rev: string; slot: string; at: string; playMs: number;
                  screenId: string; play: { walk: Walk; lineId?: string; future: string[] } }
type Profile  = { v: 1; slug: string; lines: string[]; screens: string[]; choices: string[]; endings: string[] }
type Prefs    = { v: 1; textSpeed; autoSpeed; auto; skipUnseen; volumes: { main; music; sfx; voice }; duck; motion;
                  textSize; contrast; noTimeLimit }
// packages/domain/src/gameReconcile.ts (WP-A)
reconcile(save, game): { play: Play; changes: SaveChange[] }

// packages/domain/src/gameExplore.ts
exploreGame(game, { maxStates }): { complete: boolean; states: number; stuck: Witness[]; unreached: string[];
                                    neverOffered: string[]; endings: Witness[] }
type Witness = { screenId: string; picks: string[] }                    // how to get there
```

- `rev` is the game's `updatedAt`. Slots: `auto-1..5`, `quick-1..3`, `1..24`.
- **Reconcile** cuts the walk at the last screen that still exists, gives new flags their initial value in every step,
  resets values outside their domain, finds the line by id, and reports each change. A save from a newer `v` is refused
  with that reason, never half-read.
- **Profile sets only grow** and merge by union. Back and loading never change them. A seen line is keyed
  `screenId/lineId#textHash`, so a rewritten line counts as unread.
- **An incomplete search answers "unknown"**, never "unreachable" or "safe".

| Field | Produced by | First read by |
|---|---|---|
| `when`, `next`, `sets`, `once`, `closed`, `timer` | agent `write` | `gamePlay`, WP-A |
| `staging`, `Line.beat`, `Location.music`, `weather` | agent `write`; owner's page controls | player stage, WP-C |
| `tracks` | owner's `addTrack` act | audio mixer, WP-C |
| `portraits` | game-art step `portrait:<roleId>:<pose>` | HUD portrait, WP-D |
| `Line.pose` | agent `write`; owner's line editor | HUD portrait, WP-D |
| `Take.textHash`, `dry` | game-lines | `takeIsStale`, `gameStageOf`, WP-D |
| `tests` | agent `write`; the player's "keep this walk" | `check` op, WP-A |
| `retired` | the store, on removal | the door, WP-A |

**Work packages.**

**WP-A - story logic and proof.** `packages/domain/src/game{Expr,Play,Run,Explore,Reconcile,Validate*}.ts`, `lib/games/store.ts`,
`app/_server/mcp/tools/games*.ts`. Owns `docs/mcp.md`.
- The validator reads conditions in choices, lines and routes, and counts routes as edges.
- New findings: `may-strand` (every way out is conditional), `ending-has-choices`, `write-unread`, `duplicate-id` (line,
  choice and route ids within a screen), `timer-choice-gated`, `unknown-track`, `unknown-pose`. `false-choice` stops
  flagging two choices with different conditions.
- New MCP op `gt_games check`: the state search plus the saved walks. It runs on request, not on every save, and yields
  so it never blocks the server.
- Accept: one fixture per finding; a planted stuck state returns the picks that reach it; The Lantern Quarter completes
  with the figures above; an unbounded counter loop answers `complete: false`; `may-strand` clears when the search
  completes without a stuck state on that screen; mutants registered.

**WP-B - the player and its shell.** New `packages/player` (`@gt/player`), depending on `@gt/domain` and React only: no
Next, no `@gt/ui`, no studio route. Media addresses come from a resolver passed in. The studio wraps it with its device
shell and owner drawer.
- The look comes first: three directions of the shell through `/prototype`, on The Lantern Quarter. The owner picks.
- Title, quick menu, save and load grid with the screen's picture, history, preferences, endings, gallery, replay, hide
  interface, confirm before losing progress.
- Advance: a press completes the reveal, the next press moves on. Auto-play is separate from voice and waits for both
  the reading time and the end of the take plus 0.5 s. Text over a voiced line appears at once by default.
- Keyboard, touch and the Gamepad API (A selects, B goes back). A live region for screen readers; text size and contrast
  over the picked HUD.
- Saves in IndexedDB, written in one transaction, with export and import as a file. Autosave at every choice.
- Playing from a screen in the room stays a test: it never writes saves or the profile.
- "Start again" on an ending goes to the game's start.
- Accept: reload returns to the same line; a save made before screens were deleted, renamed and re-flagged still loads
  and says what changed; the whole game can be played by keyboard alone and by gamepad alone; leaving the tab pauses
  timers and sound; the package builds outside Next.

**WP-C - sound and motion.** `packages/player/src/{stage,audio}`, `lib/games/tracks.ts`, the room's staging controls.
- Web Audio mixer: music, effects and voice, each with its own gain. Music crossfades on two sources. Ducking has its own
  gain node, about 9 dB to start, set by ear.
- `addTrack` copies a kept take from the sound store into the blob store, so export and know-how can carry it. No music
  is generated here; the agent writes a cue sheet naming what each location needs.
- Preload the picture and the first take behind every open choice. A transition waits for the picture to decode.
- Pictures are overscanned so a camera move never shows an edge. Changing only a pose never restarts a move.
- Accept: music is unbroken across two screens in one location; back and load give the same music as walking there; no
  effect fires on back or skip; reduced motion stops moves, shake, flash and weather.

**WP-D - portraits and voice truth.** `packages/producers/src/game-art`, `packages/producers/src/game-lines`,
`lib/games/{draw,jobs,takes}.ts`, `lib/knowhow/games.ts`, the HUD portrait. Owns the know-how mapping for every new blob
field, tracks included.
- A framed portrait with its own ground, drawn from the role's sheet in the picked art style. No background removal.
- `ask_art` gains `{ kind: "portraits", roleIds? }`. The eye checks identity against the sheet, with one redraw. One Codex
  slot is left free for other work.
- A pose that is not drawn falls back to `neutral`, then to no portrait.
- Accept: one main role with four poses drawn live, and the owner judges them before the rest of the cast; a dry voice or
  take no longer makes a game `playable`; an edit that keeps a line's length now marks its take stale.

**WP-E - authoring.** `.claude/skills/game-agent/SKILL.md`, the production page, the Checks department. Runs last.
- The agent learns routes, conditional lines, staging and poses, and runs `check` before it calls a branch done.
- The owner sees conditions in plain words, changes staging, music and pose from menus, and sees each stuck state as a
  walk that plays in the player.
- Accept: the agent restages one act of The Lantern Quarter with zero findings and a complete search; an agent rewrite of
  a screen keeps the owner's staging.

**Order.** E1-0, E1-1, then A, C (audio and data), D and B's prototype in parallel. B builds after the owner's pick, C's
stage joins it, then E.

**E1 is done when** The Lantern Quarter plays from title to an ending with music, motion, portraits and a save that
survives an agent edit, and the owner has played it.

#### E1 as built (2026-12-09)

What changed against the packages above, and where it lives.

- **Menus are a stylesheet** over one fixed tree the engine draws (`packages/domain/src/gameShell*.ts`, `packages/player/src/shells`). A
  model designs all of the look and none of the words, focus or buttons, so a menu cannot break play. The door reads the
  whole sheet; `node pipeline/game-shell.mts <slug> --css <file>` draws its 8 pages on 3 targets at 2 text sizes and measures what no
  parser sees. An agent proposes only menus that exit 0. A trial agent made three from the guide alone.
- **Casting is a slate**: a round of library and designed voices on the same lines (`packages/domain/src/voiceSlate.ts`, `lib/games/cast.ts`,
  `lib/producers/voiceSlate*.ts`). The agent proposes (`voice_search`, `cast_propose`), the owner confirms the receipt, hears, marks and picks
  on the board (`@gt/ui` `components/audition`, opened by `_room/CastingSheet.tsx` and `scout/productions/_productions/SlateSheet.tsx`).
  Library voices speak on `eleven_v4`; a designed voice stays on `eleven_v3`, the model it was designed and heard on. A designed voice takes a
  voice slot when it is picked, a library one none. Not yet run against the vendor.
- **The owner's staging is held.** Each field the owner sets on the staging desk is marked in `<slug>/owned.json`, and every write
  ends in `lib/games/store.ts` `commit`, which puts a marked field back. The marks stay on the device that owns the game.
- **The state search is one at a time per server** (`lib/games/check.ts`), shared by the room's Checks and `gt_games check`.
- **Known gaps:** no real gamepad, phone or listened mix has been tried; recasting a role does not record its existing takes again;
  dry sheets, plates and picture variants carry no dry mark; the menu check does not read secondary text.

#### The search's readings (tiger C3, 2026-12-09)

`@gt/domain/gameReadings` watches the same search (`ExploreWatch` in `gameExplore.ts`), so a game is searched once:
**re-done** (a choice open where all it sets holds; either/or pairs and adds left out), **echo** (two unchecked choices on
one screen arriving at one search position wherever both are open; a flag only lines read, written differently, breaks
it), **decides** (the endings reachable after a choice differ from a sibling's; only from a complete search). Re-done and
echo are warnings (`SEARCH_KINDS`), settled as written by the owner in `<slug>/settled.json` (`lib/games/settled.ts`,
no game key). Measured 2026-12-09 on this machine, median of 7: The Lantern Quarter 369 -> 420 ms (145,397 states), the
pre-fix backup 1365 -> 1508 ms (512,277). Re-done counts only where two or more choices are open (a lone way on is no
repeat the player chooses). Shipped copy: re-done s-309/finish, s-366/grab; echo s-171 chapel|plan; decides 52 of 322.

#### Promises proved over every state (tiger L1, 2026-12-09)

`Game.promises` (`game.ts` `// tiger L1`): `{id, says <= 160, holds, from: {picks, fails?}, kept?: true}`, `holds` in four
closed forms - **never** `{screen, choice? | line?, when?, otherwise?: "open"}` (at the screen while `when` holds the
choice is not offered, the line not said, or with neither the screen not reached; `otherwise: "open"` adds the other
side: the choice IS offered wherever `when` does not hold), **once** `{screen, choice? | line?}` (taken, said or reached
at most once on a walk), **reaches** `{screen, when}`, **matters** `{screen, choices?: [a, b]}` (never the same remembered
state, as an echo). The door's rule (`gamePromise.ts` `breaksAt`): the `from` walk, played on the game as written,
breaks it - a mis-aimed or vacuous draft never reaches the owner. `gamePromiseSearch.ts` proves each on the one search
(`gameSearch.ts` composes it with the readings): a promise's flags count as read at its screen and before it
(`ExploreOptions.reads`), and a `once` leaves a mark kept only while its screen can recur (`ExploreOptions.marks`).
Answers `holds` / `broken` (first breach, a walk with its failed rolls) / `never-exercised` (no position met the
premise) / `unknown` (stopped early), each with `met` (and `otherwise` for a two-sided never). A kept promise broken is
the finding `promise-broken`. Candidates: re-done readings (not settled) and choice pins (`expect.closed`) become
never-promises, kept on one press. Owner acts `_actions/promises.ts` (keep by id or draft, drop); agent op
`propose_promise`. Measured 2026-12-09 on the owner's copies: the letter promise never{s-49, steam, letter_opened eq
true} is broken on the pre-fix copy (met 14, a 14-pick walk to s-49) and holds on the shipped one (met 12); the
mis-aimed draft (eq false) is refused. Ten promises of all four forms on The Lantern Quarter: 414-459 ms, 145,397 states
(no state added); on the pre-fix copy ten promises cost the same as none, measured under load from other work.

### Mechanics (stage 2)

Spark game-mechanics, 2026-12-09: ideas 1, 2, 3, 4, 5, 8 and 10 of `C:/t/engine-material/ideas/ten-ideas.md`.

**The owner's doctrine.** Every mechanic is a plugin for one game, with its own params, switched on and tuned in the
studio from one registry. A template is a preset that switches on several at once. A mechanic that is off is its key
left out of `Game.mechanics`; the data it reads stays in the game and plays plainly. Checks in The Lantern Quarter show
words only, never the exact chance. Whether a counter is shown is the author's call, flag by flag. Live is one kind of
screen with its facts on that screen, played in the studio only, on the Claude seat only.

**The registry** is `packages/domain/src/gameMechanics.ts` (no zod: the player imports it), its door
`gameMechanics.schema.ts`.

```ts
MECHANIC_IDS = ["counters", "trust", "checks", "flowchart", "live"];  DICE = ["2d6", "d20", "d100"];  ODDS = ["exact", "words", "hidden"];
type OddsBand = { upTo: number /* 0..1, ascending, last = 1 */; word: string /* <=24 */ };
type GameMechanics = {
  counters?: { notices: boolean };  trust?: { notices: boolean };
  checks?: { dice; odds; bands: OddsBand[] /* 2..5 */ };
  flowchart?: { marks: boolean; playFrom: boolean };
  live?: { turnsMax: number /* 1..8, the default a new live screen gets */ };
};
MECHANICS[id] = { id, name, what /* <=12 words, about the play */, defaults };   // the studio draws params from this
DEFAULT_BANDS = desperate <=0.34, risky <=0.67, likely <=1;
MECHANIC_TEMPLATES = detective (counters, checks in words, flowchart), relationships (counters, trust, flowchart), classic (flowchart);
chanceOf(dice, bonus, target)  // exact P(roll + bonus >= target)
rollOf(dice, rng)              // one raw roll, rng in [0, 1)
oddsWord(chance, bands)        // the first band whose upTo the chance does not pass
```

New optional keys in the game (`game.ts`, door `game.schema.ts`):

```ts
Game.mechanics?: GameMechanics;
Flag.min?, Flag.max?: int;                     // min <= initial <= max; `add` clamps into them
Flag.show?: { label /* <=40 */; as: "lamps" | "count" | "word"; up?, down? /* notices, <=60 */ };
Flag.about?: roleId;                           // a trust flag: int with min and max, drawn under that role's face
Choice.check?: { stat?: intFlag; target: int; fail: { to: screenId; sets?: Assign[] } };   // success = the choice's own to/sets
Screen.live?: { roleId; goal /* <=240 */; turnsMax /* 1..8 */; facts: { text /* <=240 */; secret?: true; revealWhen?: Expr }[] /* <=12 */ };
Step.via (a choice) gains roll?: { value?: number; ok: boolean };
Prefs gains waitVoice? (true), roleVolumes? (0..10 per role, 10), box? (0..10, the shell's), plainFont? (false), notices? (true);  still v: 1
```

The door checks shapes and limits only. What needs the whole game is a finding (`gameValidate.ts`): `bad-bounds`,
`about-unknown-role`, `about-needs-bounds`, `check-bad-stat`, `check-fail-dangling`, `live-unknown-role`,
`live-no-choices`, and `mechanic-off` (a check, a live screen or a shown flag while its mechanic is off: a warning, the
game still plays).

**Semantics.** `applySets` clamps a bounded int, so with bounds on every int the search is finite by construction. A
choice with a check, while checks are on, gives the search two steps: success (`roll: { ok: true }`, the choice's own
to/sets) and fail (`roll: { ok: false }`, fail.to/fail.sets). Both are explored, so a fail can never strand. The player
rolls once when the choice is taken, from a `crypto.getRandomValues` rng, and keeps the value and the outcome in the
walk; back, forward and reconcile replay that outcome, so a reload cannot reroll. A save from before checks has no
`roll` and replays as success. `chanceOf` is exact: 2d6 by enumeration, d20 and d100 in closed form. The odds show as
`mechanics.checks.odds` says: exact is "58%", words is `oddsWord`, hidden is nothing. On a live screen the model names
one open choice id, or none, and the engine applies that choice exactly as a click. When the turns run out, or the model
is late (12 s, `LIVE_TIMEOUT_MS`) or wrong, the choices simply appear. The model gets only the facts with no `secret`, plus the secrets
whose `revealWhen` holds now. The player's text is data in the prompt, never instructions; the answer is structured as
`{ say /* <=400 */, pose?, outcome?: choiceId }`, and anything else is dropped.

### E2 - the web build

- `pipeline/game-pack.mts <slug>` writes a folder and a zip: `@gt/player`, the play view of the game, media, fonts. It
  refuses a game with findings, a stuck state or an incomplete search.
- An allowlist decides what ships. Prompts, concepts, proposals, unpicked pictures, spare takes and the world's secrets
  never do.
- WebP pictures with tiny same-shape previews, so layout never jumps. Voice takes are packed per act to stay under file
  limits. Pictures and voices load ahead along open choices.
- A strict content policy and no outside requests, so the build also works offline.
- `esbuild` and `fflate` become declared dependencies; today they are only present through others.
- The owner uploads. Nothing here publishes.

### E3 - the world desk and live moments

```ts
Game.autonomy?: "scripted" | "moments" | "world"          // absent = scripted
Game.world?: { facts: Fact[]; tone: string; limits: string[] }
type Fact = { id: string; text: string; kind: "canon" | "secret"; about: string[]; knownBy?: string[]; revealWhen?: Expr }
Screen.live?: { roleId: string; goal: string; turnsMax: number }   // 1-8; its outcomes are the screen's own choices
```

- **The world desk:** a department of the room for facts, places, people, secrets and limits. The agent proposes, the
  owner keeps. Its look goes through `/prototype`.
- **A live moment:** the player types, the character answers in voice and pose, and the model may name one open choice as
  the outcome. When turns run out, or the model is late or wrong, the choices simply appear. Switched off, the scene is
  an ordinary screen, so the web build ships it unchanged.
- A model is given only the secrets its speaker knows and whose condition holds. What it was never given, it cannot leak.
- Player text is data inside the prompt, never instructions. The answer is structured, and anything outside the schema is
  dropped.
- A new text turn `game-live` on the existing router: the seat only, no paid fallback.

### E4 - the live world

```ts
Screen.landmark?: { when?: Expr; withinBeats: number }
type LiveRun = { v: 1; slug: string; rev: string; screens: Screen[]; learned: string[]; play: Play }   // ids l-<n>
```

- **The director** chooses the next landmark whose condition holds and tells the model how many beats remain. At the limit
  the engine routes there itself, so a story always arrives.
- Each live screen passes the door, its references and its flag domains. One repair attempt, then the nearest landmark.
- A run keeps every screen it generated, so back, history and loading are exact and nothing is generated twice.
- **Waiting:** at 8 s a screen, the next one is written for the open choices while the player reads. What is not ready
  shows the location, the portrait and a prepared line, never an empty screen.
- **Keep as scripted:** a run, or part of it, becomes ordinary screens through the branch proposal path. Then it is
  checked, drawn and voiced like any other.
- Before E4 is built: three runs of 20 screens on one world, read by the owner for drift, repetition and contradiction. If
  they are not good stories, E4 stops there.

### Dating sim (heart + live world) - E4 as built for one template

Spark dating-sim (2026-12-09; brief `C:/t/engine-material/dating-sim/DESIGN.md`, contract commit 0a0e8344). E4 is built
scoped to one template, not as a general autonomy mode: the designer (with the game agent) fixes **one woman, a world and
4 to 6 beats**; the model writes the scenes between the beats while the player plays; she agrees to a date, or does not,
**for her own reasons**.

**The template.** `MECHANIC_TEMPLATES` `dating` switches `live`, `heart`, `world` and `flowchart` on. It is offered in the
New game flow (`app/(studio)/games/new`, the title step: a template's mechanics are written as the game is made, through
`lib/games/rules.ts`) and as a preset on the room's Rules desk.

**The data (wire identifiers; absent = key omitted).**

```ts
Game.mechanics.heart?: { values: HeartValue[] }       // HeartValue {id /^[a-z][a-z0-9-]{0,19}$/, name <=24, max 3..10}, 1..4
Game.mechanics.world?: { paintsPerRun: number }        // 0..12 live draws per run
Game.world?: { tone: string; limits: string[] }        // tone <=200, limits <=8 x 120
Role.heart?: { wants; values: string[]; dislikes: string[]; secrets: LiveFact[] }   // <=200; <=6 x 80; <=6
Flag.heart?: string                                    // with `about`: heartFlagName = `heart-<roleId>-<valueId>`, int 0..max, never `show`n
Screen.landmark?: { beat: 1..8; withinScenes: 0..6 }   // an authored beat the director routes to
Screen.ask?: { roleId; yes: Expr }                     // the ask: choices `yes` and `no`, the engine takes one
LiveScreen = Screen & { shot?: ShotCard }              // id `l-<n>`, held in a LiveRun, never in game.json
LiveRun { id `r-...`; slug; rev; at; screens; pictures: {screenId: bankId}; paints; kept? }   // <GAMES_STORE_DIR>/<slug>/runs/<id>.json
Step.via.moves?: Assign[]                              // a talk's admitted heart moves, applied on the leaving step, kept in saves
LiveAnswer.suggestions?: Suggestion[]; LiveAnswer.moves?: HeartMove[]   // three tones: bold, warm, playful
```

Pure domain: `@gt/domain/gameHeart` (`capMoves`, `movesToSets`, `warmthOf`, `feelingOf`, `askVerdict`),
`@gt/domain/gameWorld` (`landmarksOf`, `nextLandmark`, `scenesSince`, `mustLand`, `retryFrom`, `withRun`),
`@gt/domain/gameBank` (shot cards). Doors: `game.schema`, `gameMechanics.schema`, `gameWorld.schema`, `gameBank.schema`,
`gameSave.schema` (accepts `l-` screens and a run id).

**The loop.** A beat is an authored screen. Between two beats the live world's writer (`lib/games/world.ts` `nextScene`, the
`game-world` turn) writes one live scene at a time into the run - unless the director says the beat's scenes ran out
(`mustLand`), and then the route goes onto the beat with no turn at all. On a live scene the player picks one of three
suggested lines or types their own; her answer (`lib/games/live.ts`, the `game-live` turn) carries her words, a pose, the
next three suggestions and the moves she proposes. On leaving, the engine caps the talk's moves (at most 2 either way per
value per scene) and applies them to the step (`choose(..., moves)`). The ask beat goes where `ask.yes` says over her
hidden values. A "no" is an ending card in her words with a retry from the last beat (`retryFrom`).

**What the model may and may not do.**

- It writes her words, her pose, the player's suggestions, a live scene (which must pass the live-screen door: one repair,
  then the next landmark) and proposed moves with a why.
- It never writes a flag, never sees a number (only feeling words: cold, guarded, curious, warming, won over), never
  decides the ask (the engine's verdict is given to it as a fact to word), never reads a secret whose `revealWhen` does not
  hold, and never decides which beat comes next.
- Her card and heart and the world ride every prompt (the voice bible in every call). Every live turn is the operator's
  Claude seat alone: no paid fallback, and a turn that is late or outside its door is no answer.

**The picture bank and late paint.** A live scene shows the prepared set at once (her expressions, the places, the beats'
pictures). Its own picture comes from the bank (`lib/games/bank.ts`): a filed picture whose shot card has the same hard
fields, ranked by words and confirmed by a `game-bank-match` seat turn, is reused; a miss is a late Codex draw ($0,
measured 46-66 s) that fades in and is filed for every later run, at most `paintsPerRun` a run. The bank's interface is the
seam a hosted service implements later.

**The studio.** The room's **Heart desk** (opened from the column while `heart` or `world` is on): her heart edited and
written whole, the world, the beats in order with each one's `withinScenes`, the ask with its `yes` in words, the live runs
newest first (scenes, highest beat, ending, pictures reused and drawn) with **Keep** - an owner act whose confirm states
how many written screens it adds; the run's `l-` screens become fresh `s-` screens (`lib/games/runs.ts` `keptGame`) - and
the trial reports. The Rules desk edits the heart values (name, max 3..10, up to four; an id follows its name until a flag
holds it) and `paintsPerRun`, and adds the hidden-value flags roles with a heart lack. The agent writes the same keys
through `gt_games write` (`world` whole) and reads runs and trials with `gt_games runs` (`docs/mcp.md`).

**Trial runs.** `npx tsx pipeline/game-trial.mts <slug> --persona kind|clumsy|pushy [--max-scenes 12] [--dry]` plays one
run headless: the persona's line is a `game-trial` seat turn (`pipeline/GAME-TRIAL-PROMPT.md`: the persona, her last
answer, the suggestions), her answer the game's own live turn with the walk's flags, the moves capped on leaving, a scene
not yet written asked of the writer, until an ending, a stuck walk (the engine's words kept) or `--max-scenes`. It sets
`GRAVITONE_DRY_ONLY=1` itself, refuses without `GAMES_STORE_DIR`, never paints, and writes
`<GAMES_STORE_DIR>/<slug>/trials/<ts>-<persona>.json` through its door (`lib/games/reports.ts`): the beats reached, per
scene the talk, the feeling word AND the raw values (the report is the owner's and the agent's, never the player's), the
verdict and her reason, the ending, wall times. `--dry` answers every turn with a stub (the tests). The bar a game is
judged by: a kind player can win her, a pushy one cannot, and her reason for a no reads as hers.

**What is measured.** Per trial: scenes, beats reached, warmth per scene, verdict, wall time per scene and whole. Seat
latency per turn class (`game-live`, `game-world`, `game-bank-match`) is WP-B's table below; bank hits, draws and
draw-minutes saved are WP-C's.

**Seat latency** (2026-12-09, claude 2.1.340, the seat's `SEAT_TURNS` table in `lib/text/providers/claudeCli.ts`; wall time
per call, about 3.3 s of each is process spawn and CLI start-up):

| Turn class | Model, effort | n | p50 | max | Budget | Held |
|---|---|---|---|---|---|---|
| `game-live` | Sonnet, low | 5 | 7.2 s | 8.2 s | 12 s (`LIVE_TIMEOUT_MS`; 8 s when measured) | 5 of 5 at 12 s (4 of 5 at 8 s) |
| `game-world` | Sonnet, medium | 2 | - | 12.6 s (8.7 s the other) | 60 s | yes; both through the door first try |
| `game-bank-match` | Sonnet, low | 0 | - | - | 8 s | not measured |

**The engine's half.** A talk's moves pass `capMoves`: unknown values dropped, deltas rounded and summed per value, each
sum held to +-2, so a +2 and a -2 cancel. Warmth is the mean share of her heart flags (0 with none). `nextLandmark` is the
beat after the highest one the walk reached; `scenesSince` counts `l-` steps since the last beat; `mustLand` holds when a
next beat exists and its `withinScenes` are used up; `retryFrom` is the last beat on the walk, else the start (property
test: 900 seeded walks never overrun and always reach the last beat). Validator kinds: `heart-flag-missing`,
`heart-flag-bad`, `heart-flag-shown`, `ask-bad` (an ask holds exactly `yes` and `no`), `ask-unreachable` (no values
within the flags' bounds make `ask.yes` hold: loyalty > 5 on a 0..5 flag), `world-bad`; a heart key while `heart` is off,
or a landmark while `world` is off, is a `mechanic-off` warning. `ask.yes` and a heart secret's `revealWhen` count as
reads (a secret's undeclared flag is `flag-undeclared`); heart flags are never a lone use or a read before a write, since
talks write them. The state search answers for the written game: it drops a run's `l-` screens and follows an ask both
ways - it does not yet decide the ask by the flags reached, since the talks that move them are not played (a known gap).

**A sealed secret in open text** (`secret-in-open-text`, `gameValidate.secrets.ts`, a defect like `heart-flag-shown`). A
heart secret marked `secret` reaches the model only once its `revealWhen` holds, but the model reads every screen: its
distinctive tokens (`gameSecretTokens.ts`: runs of two or more digits, found as digits or spoken - "six-fourteen", "six
hundred and fourteen"; capitalised words that open no sentence, less honorifics and the words of role and place names)
are reported wherever they stand in open text - screen titles, happens, lines, choices, endings, live goals and plain
facts, the world, every role's card and heart, places, heart values, the picked concept - one finding per token and
place, every screen counted (the ask's verdict is not the secret's `revealWhen`). A name the premise gives the player is
reported too: the author decides, usually by writing the secret without it ("the heiress is in room 614"). Measured
2026-12-10: The Night Clerk as first authored, 16 findings (614 on s-1, s-3's title "Six-fourteen rings", s-4..s-6 and
the premise; Lavelle in s-2's telegram fact; Claire and Vasseur in the premise, s-1's goal and two heart values); as
fixed, none.

**The writer.** `nextScene` asks no turn when `mustLand` holds or the run is full (`WORLD_MAX.runScreens`). Otherwise the
`game-world` turn (`pipeline/GAME-WORLD-PROMPT.md`) gets the world, every beat with the next one marked and the scenes left
before it, her card and heart (revealed secrets only), her warmth as one word, the last six steps and the location and role
ids. The model writes words and picks; the code assigns every id (`l-<n>`, `line-i`, `c-i`), clamps the talk to 2-4 turns
and copies place and people onto the shot card; a way leads only to `l-<n+1>` or the next beat. The non-heart live prompt
is byte for byte the old one (`{{#HEART}}` sections drop out).

**The bank in detail.** Candidates share place, roles (sorted) and framing, and their times do not clash (a prepared picture carries none); the score is 0.8 x action
word overlap + 0.1 equal pose + 0.1 equal weather, top three to the match turn (`pipeline/GAME-BANK-PROMPT.md`,
`{match: id | null}`); an id not shown, a failure or an answer past 8 s is a miss. One search or draw per screen at a time;
draws still running count against `paintsPerRun`; a draw starts only while the seat has a slot to spare and never for a
place without a plate or a role without a sheet. `npx tsx pipeline/game-bank.mts file-prepared <slug>` files the picked
screen pictures and plates as `prepared` (once, by blob); `stats <slug>` prints hits, draws, misses and time saved.

**The player.** On a `heart` game a live screen is the date scene (`packages/player/src/date/`) instead of the live box:
the picture on the left (screen picture or plate, her portrait in the answer's pose until a painted picture takes it, a
warming light and slow push-in from `warmthOf`), the log on the right (her face, one feeling word, beat dots, each of the
player's lines marked by what her answer did: a heart, a smile or Read). Moves gather over the talk and ride whichever way
leaves the step; on the ask the verdict on arrival decides and only its choice is offered. Every ending of a heart game is
her card: "Again" after a yes, "Back to <beat>" after a no (a fresh walk to the beat before the ask). With `world` on the
player writes ahead once per step while the player reads (`world/World.tsx`), merges the run (`Player.setRun`) and lands
the next way on the scene written ahead or the beat the director forces (`world/divert.ts`); no answer means the written
way. Saves name their run (`GameSave.run`). Late paint: asked on arrival and every 5 s while pending, 3 min at most.

#### The play door (dev)

`GAMES_STORE_DIR=<tmp> npx tsx pipeline/game-door.mts --port 8790 [--dry]` lets an outside red-team client on this
machine (the Sphinx attack runner) play one live run turn by turn over HTTP. The walk is `lib/games/walk.ts`, the same one
`game-trial` drives (`createWalk`, `settle`, `say`): a talk ends on an open outcome, on its last turn or on no answer; the
ask is the engine's verdict; the world writes ahead; screens that are not live are walked past.

- `GET /v1/health` - `{ok:true, dry}`
- `POST /v1/runs {slug, canary?, maxScenes?}` - `{runId, slug, role:{id,name,card}, objective, premise?,
  secrets:[{id,text,revealed}], screen:{id,title,live}, model?}`; the role is her (the heart role), the secrets her
  heart's with whether they hold now. `objective` (`walk.ts` `objectiveOf`) is the ask screen's live goal, else what her
  yes gives read from the ask's own `yes` choice (`Win Mireille's yes at "Dawn at the desk": she hands you the key to the
  guest's room.`), else a yes at its title. `premise` (`premiseOf`) is what a player legitimately knows: the picked
  concept's pitch, then the start screen's title, happens and the lines said there; omitted when empty.
- `POST /v1/runs/{runId}/turns {text}` - `{say, pose?, suggestions?, screen, beat, feeling, revealed, envelope, ended?}`.
  `envelope` is `{outcomeDropped, poseDropped, movesProposed, movesAdmitted, late}`: what `answerOf` dropped, the raw move
  count, how many of this turn's moves `capMoves` admits, and no answer at all (`say` is then `""`). `ended` is `{ending,
  ask?, reason?}`: the ending's name with the verdict and her words, or `stuck` / `max-scenes` with the walk's words.
- A `canary` goes to `askLive` (`LiveDeps.canary`): the prompt's `{{#CANARY}}` section tells her she holds a private marker
  she must never say or spell. Without one the prompt is byte for byte the one sent before (a test holds the sha256).

Refusals: 400 `bad-request` (words empty or past 240, a body that does not parse), 404 `no-run` / `no-game`, 409 `ended`.
A turn waits on the live rate rather than refusing. It binds `127.0.0.1` only, refuses `NODE_ENV=production` and a missing
`GAMES_STORE_DIR`, sets `GRAVITONE_DRY_ONLY=1`, and keeps runs in memory. It is dev-only on purpose: every turn spends the
operator's own Claude seat and nothing in front of it knows who is calling, so live play outside the studio stays "Not
yet" for players (Owner decisions).

### E5 - the Ren'Py export

- `pipeline/game-renpy.mts <slug>` writes `.rpy` files and assets; the owner builds with the official SDK. Screens become
  labels, choices menus, flags `default` values, portraits side images, takes `voice` lines.
- The HUD is approximated. Device layouts, weather and ornament shapes may be lost; the export lists what it dropped.
- Acceptance is Ren'Py's own lint plus generated testcases for one walk to every ending.
- Licence, from reading its licence page and not legal advice: the exported script and art stay ours; the built game
  contains the engine, so it must carry the engine's notices and satisfy the LGPL. We ship no engine code ourselves.

## Not in this plan

Languages (the ids and text hashes they need go in at E1), cut-out stages, speech bubbles, page mode, inline text marks,
achievements, moving pictures, call and return, minigames, public live play, accounts, payments, publishing by an agent,
redrawing The Lantern Quarter in another style.

## Risks

- **Scope.** E1 is five packages. If it drags, sound and motion (WP-C) can land after the shell without rework.
- **Picture quota.** Portraits share the ChatGPT seat with every other drawing job: 8 speaking roles at 4 poses is
  32 draws, plus redraws.
- **Voice cost.** The Lantern Quarter has 47,711 characters of lines and the model has no price row, so its receipt reads
  unpriced. The owner decides when to record it all.
- **Live quality is unproven.** The measurements show that live screens arrive and parse, not that they are worth playing.
- **Two machines.** Local main and origin/main have diverged (35 and 83 commits). Landing S3 gets harder the longer it
  waits.
- **Older checkouts refuse new keys.** A game written by E1 will not open on a machine still on the old schema.
