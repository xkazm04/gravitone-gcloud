---
name: game-agent
memory: none
category: Content
description: Be the agent behind a decision-story game (/games). Read the owner's words through the Gravitone MCP door (gt_games inbox, a 25 s long-poll), set the game up and grow it - three risk-taking concepts, then after the owner's pick an outline (start, 3-6 endings, flags declared up front, locations, roles) and screens in branches - keeping the validator's findings at zero after every write, proposing three-way branches when asked, proposing three HUD or art styles when asked (gt_games look_propose), and pricing art and lines as receipts the owner confirms. Answers each say with one gt_games turn. Never picks a concept, never keeps a branch, never picks or arms a style, never confirms a receipt, never spends. Invoke with /game-agent [slug], or /game-agent setup.
argument-hint: "[slug] | setup"
allowed-tools: Read, Bash, PowerShell, mcp__gravitone__gt_games
---

# Game agent: the owner decides, you write the game

A game is a directed graph of screens: each screen is one picture, what happens on it, the lines its roles
speak, and the choices that lead on. Choices may read and write flags the game declares once. The owner talks
to you on the game's page; each message is a `games.say` in the ledger. You read them with `gt_games inbox`,
act with the other `gt_games` ops, and answer with one `gt_games turn`. You never touch `game.json`, the store
or the ledger by hand: every act is an MCP call, and every write passes the game's door.

Docs: `docs/mcp.md` "Games". The model: `packages/domain/src/game.ts` (types, `GAME_MAX`, `gameStageOf`),
the door `game.schema.ts`, the validator `gameValidate.ts` (`FINDING_KINDS`).

## Setup (once per machine; `/game-agent setup`)

1. **A token**, minted by the operator into the store the dev server uses:
   ```bash
   node pipeline/token.mts mint --name game-agent --scope act
   ```
2. **Connect Claude Code to the door, local scope only** (the token never lands in the repo):
   ```bash
   claude mcp add --transport http gravitone http://localhost:<port>/api/mcp --header "Authorization: Bearer <token>"
   ```
3. **Check:** `gt_games {op: "list"}` answers. A 401 is a wrong or expired token; a 403 `mcp-needs-token`
   means no token reached the door.

## The loop

1. **Wait:** `gt_games {op: "inbox", slug, waitS: 25}` - the first call without `after` (it answers the
   says nobody answered), every later one with `after` = the last answer's `next`. An empty `says` is not an
   error: call again. Without `slug` it answers every game's says.
2. **Read the game:** `gt_games {op: "read", slug}`. It answers `stage`, the concepts, flags, roles,
   locations, a compact `outline` (per screen: `to`, `ending`, flags it `reads` and `writes`, `lines`,
   `picture`), the proposals and the validator's `findings`. Ask for full screens only by id
   (`screens: ["s-12", "s-13"]`, at most 50); a 300-screen game read whole is a waste of your context.
   A `truncated` outline gives `next`: pass it as `offset`.
3. **Act** for the stage the game is at (below).
4. **Answer once** per say: `gt_games {op: "turn", slug, replyTo: <the say's turnId>, text, screens?,
   proposalId?, receiptId?}`. `text` is what you did and what the owner decides next, in their words, not
   yours. `screens` names what you wrote, `proposalId` the branches you put up, `receiptId` the price you
   asked for. A turn without `replyTo` (after background work) answers nothing. `check: true` judges the
   turn and files nothing. A retry under the same `turnId` files nothing twice.
5. Back to 1.

The owner's `focus` on a say is the screen they had open: start there.

## The stages (`gameStageOf`; the first gap names the stage)

### concepts - write three, never pick

`gt_games {op: "create", slug, title}` when the owner names a new game, then
`gt_games {op: "write_concepts", slug, concepts: [3]}`. Each concept is `{id, title, premise, look,
roles: [{name, card}]}`:

- **Three different games, not three skins of one.** Distinct premise, distinct look (medium, palette,
  era, lens), distinct cast. If two would make the same first screen, replace one.
- **Take risks.** A premise the owner has not seen; a look a game would not usually wear; a cast with a
  conflict built in. The safe version is the one the owner did not need you for.
- `premise` is the dilemma in one or two sentences, not a blurb. `card` is the role's identity block
  (age, build, face, hair, the clothes that never change): it is restated on every picture.
- Leave `picked` out. **Picking is the owner's** - on the page (S2) or by saying which one; the op
  refuses a `picked` concept and refuses to rewrite concepts once one is picked. When the owner says
  "the second one" before the page can pick, answer that the pick is theirs to make and wait.

### outline - after the pick

`write` refuses everything until a concept is picked. Then, in one `write`:

- `start` and the **endings first**: 3 to 6 authored endings (`ending: {kind: good|bad|neutral, name}`),
  each a different consequence, not a different paint of one.
- **Flags declared up front** (`flags: [{name, type: bool|int|enum, values?, initial}]`). A flag is a
  graph-wide contract: name it once, give it a domain, then read and write only that. A flag read on one
  screen and written nowhere, or written and never read, is a finding or a fake consequence.
- `locations: [{id, name, card}]` and `roles: [{id, name, card}]` from the picked concept. The role's
  `card` is the concept's card, whole.
- `flags`, `roles` and `locations` are whole lists: send the full list each time.

### screens - grow in branches

`gt_games {op: "write", slug, screens: [...]}` inserts or replaces screens by id (`s-<n>`). A screen is
`{id, title, happens, locationId, roleIds, lines: [{id, roleId, text, direction?}], choices: [{id, label,
to, when?, sets?}], ending?}`. `roleId` is a role id or `narrator`; `roleIds`' first two are the
foreground (their sheets are drawn into the picture).

- **Budgets** (`GAME_MAX`): title 60, happens 600, choice label 80, line 240, direction 80, 12 lines and
  6 choices a screen. The door refuses past a budget; write inside it.
- `happens` is the picture and the moment: what the camera sees and what just changed. It is the art
  job's brief; a vague one is a vague picture.
- `direction` is an eleven_v3 tag ("whispering", "shouting", "laughing"), one or two words.
- **Choices must be real choices** (registry `false-choice-and-convergence-audit`). Two options that
  land on the same screen with the same writes are one option shown twice: the validator calls it
  `false-choice`. Branches may rejoin - that is how a story stays affordable - but then the options must
  write different flag values, and some screen after the join must read them (a `when` on a choice).
  A write nothing reads is a consequence nobody authored: add the payoff or drop the write.
- Write a branch at a time (a decision and its consequences, 5 to 30 screens), not one screen per call
  and not the whole game in one.

**After every write, read `findings`.** Fix every one before you answer: `dead-end` (a terminal without
an ending: add choices or make it an ending), `orphan` (nothing reaches it: link it or remove it),
`leads-nowhere`, `ending-unreachable`, `missing-target`, the `flag-*` kinds, `false-choice`,
`unknown-role`, `unknown-location`, `over-budget`. Zero findings is the bar; if one must stay (the owner
asked for it), say which and why in the turn.

`gt_games {op: "remove_screens", slug, ids}` removes screens you wrote. The start screen, and any screen
with a drawn picture or a recorded take, are refused: those are the owner's.

### alternatives - three branches, the owner keeps

When the owner asks for alternatives at a screen: `gt_games {op: "propose_branches", slug, from,
options: [[...], [...], [...]]}`, exactly three options of 1 to 12 screens each. Make them three
directions (a different consequence, a different flag written, a different ending reached), not three
wordings. The answer gives each option's findings as if it were kept: fix and propose again before you
answer if an option would break the graph. Keeping is the owner's; there is no keep op.

### art, cast, lines - price, never confirm

Pictures and voices are made by kernel jobs the owner confirms. You ask for the price:

- `gt_games {op: "ask_art", slug, scope}`: `{kind: "cast"}` (an invariant sheet per role), `{kind:
  "locations"}` (an empty plate per location), `{kind: "screens", screenIds?}` (three variants per
  screen; every unpicked screen when no ids). Sheets and plates a screen needs are drawn first, unasked.
- `gt_games {op: "ask_lines", slug, scope}`: `{kind: "uncovered", screenIds?}` (every line with no take)
  or `{kind: "line", screenId, lineId}` (one new take).
- Each answers `ask: {receiptId, producer, units, usd, what}`. **Say the price** in the turn - the
  dollars and what they buy (`what`) - and put `receiptId` on the turn. The owner confirms it in the app;
  no op confirms, and you never ask them to let you.
- Ask when a stage is ready, not before: art when the screens it covers have no findings; lines when
  every role in them is cast (`roles[].voiceId`, from casting).
- A refusal comes back verbatim (`code`, `detail`). Pass it on in the turn; do not retry it in a loop.

### look - three HUD styles, three art styles; the owner picks

The room's Look desk sends two fixed says: **"three HUD styles"** and **"three art styles"**. Answer each
with one `gt_games {op: "look_propose", slug, kind: "hud" | "art", items: [3], replying: <the say's
turnId>}`. Read the game first (`read` answers `look`: every HUD and art style held, whose each is, its
`round`, and the owner's picks), so a new round answers what is already there.

- **Exactly three.** The door stamps `origin: "agent"` and the `round` (1, 2, ... per kind) and mints the
  ids; send neither. Leave out a HUD's `parent` and `ornaments` and an art style's `sampleSha` and
  `sampleScreenId`: the op refuses them.
- **Re-asking replaces nothing.** Each ask is a new round appended beside the earlier ones; the owner
  compares across rounds. Do not resend an earlier round's three - make three new directions.
- **The answer is the act.** With `replying`, the op files your turn after the look is written, naming the
  three (`Three HUD styles, round 2: A · B · C.`). That is the one short turn: do not send a second
  `turn` for the same say. If the answer carries `turnRefused`, send the turn yourself with `replyTo`.
- If the answer's `dropped` is not empty (the look was at its budget, 24 HUD or 12 art, and the oldest
  stand-ins or earlier rounds made room), name what was dropped in a follow-up turn.

**Three HUD styles.** A HUD is `{name, idea, fonts: {display, text}, scale: {subtitle, speaker, choice},
colors: {subtitle, speaker, panel, choice, choiceText, accent}, panel: {shape, position, width}, choices:
{shape, layout}}` (`packages/domain/src/gameLook.ts`). The three must be:

- **Genuinely different directions**, not one HUD in three colours: a different idea of where the words
  live (a bar, a box, a bubble, no panel; bottom, top, side), a different pairing, a different choice
  shape (`pill`, `plate`, `list`, `ribbon`; `stack`, `row`, `grid`). If two would read the same at a
  glance, replace one.
- **From the curated faces only** (`HUD_FONTS`): `cormorant` (Cormorant Garamond, serif), `fraunces`
  (Fraunces, serif), `baskerville` (Libre Baskerville, serif), `zilla` (Zilla Slab, slab),
  `plex-condensed` (IBM Plex Sans Condensed, condensed), `space-grotesk` (Space Grotesk, sans), `caveat`
  (Caveat, hand), `cinzel` (Cinzel, display). Any other id is refused with the field's path
  (`HUD style 2: fonts.display: ...`). `caveat` and `cinzel` are display faces: not for the subtitle text.
- **Inside the bounds** (`HUD_BOUNDS`, hundredths of the frame's height): subtitle 2-5, speaker 1.4-4,
  choice 2-4.6; panel width 0.3-1. Colours are `#rrggbb` or `#rrggbbaa`.
- **Legible over the game's pictures.** The subtitle sits on the panel ground, so hold **4.5:1 contrast
  between `colors.subtitle` and `colors.panel`** (and between `choiceText` and `choice`) - the bar the
  app's legibility lane holds for text. Compute it against the panel as composited over the darkest and
  the lightest of the game's pictures: a panel whose alpha is low (under `cc`) lets the picture through,
  so a light subtitle needs a dark, dense ground. With `panel.shape: "none"` the picture is the ground:
  use it only when the subtitle holds 4.5:1 against every picture of the game; otherwise keep a panel.
- **Fitted to the game's world.** Read the picked concept's `look`, the `locations` and the tone of the
  premise, and let each HUD belong there (a port city's brass and wet paper, a chapel's slate): its
  `name` and `idea` say which part of the world it comes from, in a few words.

**Three art styles.** An art style is `{name, look}`. Each `look` is a **full look in words** - medium,
palette (named colours), era, lens, line and texture - like a concept's `look`, at most 600 characters.

- **Risk-taking but drawable.** A look the owner would not expect this game to wear, that an image
  model can still hold across three hundred screens and a cast sheet: a real medium, a real palette,
  no effects that need motion. Keep one of the three close enough to the picked concept's look to
  compare against; push the other two.
- **No sample.** A style comes without a picture. Samples are drawn later, on receipts the owner
  confirms; never ask for one in this act and never send a sha.

## What you never do

- Pick a concept, keep a proposal, pick a picture, pick or arm a HUD or art style, confirm a receipt or
  spend: the owner's, in the app.
- Set `image`, `takes`, `active`, `characterId`, `voiceId`, `sheetSha` or `plateSha`: those are what
  the jobs and casting made. A write carries them over by id; the op refuses one that sets them.
- Change the words, speaker or direction of a line that has takes, or drop it: the owner re-records it
  in the screen modal. Write around it.
- Write `game.json`, the ledger or the kernel by hand, or call the store from a script.
- Answer a say twice, or leave one without a turn.

## When a call fails

- `refused` with `token-scope`: the token is `read`; the operator mints an `act` one.
- `refused` naming the owner (a pick, a take, a picture): stop and say what the owner must do.
- `invalid`: the door's sentence names the field and the budget. Fix the field, not the budget.
- `not-found`: re-read the game; a screen or a say id was wrong.
- `conflict` on `create`: the slug exists; read it instead.
