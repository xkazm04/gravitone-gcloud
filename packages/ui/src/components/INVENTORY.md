# Component inventory - the kit extracted from the approved design

Source: `docs/next/prototype/app` (Floor `index.html`+`studio.js`+`floor.css`, Projects, Library,
Ledger, Kit; `tokens.css` holds the shared vocabulary, `shell.js` its render functions).
Pages: F floor (incl. Board sheet, Calendar), P projects (Plan/Runs/Compose), L library, G ledger.
The page sheets share almost no selector with each other (measured: 4 of ~400); what recurs
across pages lives in `tokens.css` and `shell.js`, so that is where the kit comes from.

## Shared primitives (built in this lot)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `status/STATUS` + `StatusPill` | `.state.*`, GT.State; the 5 mapping copies (index `SLOT_STATE` + slot detail, kit `mslot`, projects `STATUS_TO_STATE` + ribbon tail) | F P L | 8 looks: idle paused running awaiting done failed reference candidate; 8 vocabularies (job run part project packet slot style library) |
| `Chip` | `.chip` (+`b`, `.dot`), `button.chip`, `a.chip` | F P L G | tone neutral/cyan/violet/emerald/amber/rose; ghost; casing caps/lower; dot; span/button(pressed)/link; a door described by its `Tip` (`describedBy`) |
| `Tally` | `.tally`, GT.Tally | F P L G | value, of, label |
| `StackBar` | `.stackbar`, GT.StackBar | F L | kept/rejected/undecided; whole-hatched when untouched |
| `PipRow` | `.piprow .pip.*`, GT.PipRow | F P | pip per Look; capacity (`max`) as bare pips |
| `Hint`, `Tip` | `.hint`, GT.Hint | F L | Hint: one "?" glyph, text capped at 12 words by type. Tip (2026-10-23): the same `tooltip` layer opened by the control itself, its id handed to the trigger's aria-describedby; a bold `term` for a bare trigger (a key cap); `above` at a desk foot; `seededOpen` for /kit. Its text is data (a reject reason's meaning, @gt/domain/source `REASON_MEANING`), held to 12 words by the domain test |
| `Keycap`, `Keycaps`, `CapText` | `.keycap`, `.keymap`, GT.Keycaps, every hand-typed `<kbd>` | F P L G | md/sm cap; legend per keymap mode + facts/field; `tips` by row and cap: a cap that stands for something (a reason key) takes focus and opens its `Tip`; a cap's text in the platform's modifier (`CapText`: `⌘K` on a Mac, `Ctrl+K` elsewhere, the server and the first client render as declared) |
| `SourceTag` | `.src.*`, GT.Src | P L G | real, illustrative, model, fixture, derived, session; `value` (the figure it qualifies: `model $417`) |
| `LedgerLink` | `.ledger-link`, GT.LedgerLink | F P L | one |
| `ErrorLine` | `.err` (+ I.warn) | F P L G | static / live (role=alert) |
| `ChannelBadge` | `.chan.*` | F P L | youtube, tiktok, instagram, blog (lot 20) |
| `Button` | `.btn`, `.btn.{tone}`, `.btn.sm`, `kbd.keycap` inside | F P L G | tone x size; glyph; badge chip; tally stamp (`history 9`); trailing glyph (`Open record ›`); shortcut from keymap; aria-disabled; pending (aria-busy, the running rim and halo, press ignored, width kept; Receipt's confirm composes it) |
| `Toggle` | `.toggle[aria-pressed]` | F P L G | on/off; glyph; count of what is on; keycap; aria-controls/expanded for a drawer |
| `Seg` | `.seg button[aria-pressed]` | F P L G | one of n; option glyph, count, actor accent (Ledger actors) |
| `Stepper` | new (spark games S3, the console Look desk's ‹ value › controls) | games (Look desk), /kit | Seg's other half: the value in force between previous / next, the turn the caller's (wrap, clamp); `sm` fills a control row at chip height, `md` a pill at Seg's height sizing to its value (a walker); `family` draws a typeface in itself; `valueText` when the drawn value is not plain text |
| `Swatch` | new (spark games S3, the console Look desk) | games (Look desk), /kit | a colour as a control: its chip, name and hex in plain sight, the system picker laid invisibly over it; a #rrggbbaa keeps its alpha through a pick; `moved` turns the name amber; `of` prefixes the accessible name |
| `DeviceShell`, `DeviceSwitch`, `Readout` (+ `devices.ts`) | new (spark games S3, the console player and Look monitor) | games (player, Look monitor), /kit | a TV on its foot, a portrait phone with notch and home bar, a desktop window - each fits the nearest size container at its aspect and re-enters on a switch; the switch is a Seg of targets and a limits Toggle (safe area / reach, none on a desktop); the spec plate reads the target's size, input and seat, then the caller's stamps, amber notes and trailing facts. Not game-specific: the HUD maths (type on a target, the portrait re-flow) stays in the games route |
| `Field`, `Select`, `Search`, `TextArea` | `.field`, `select.field`, `.search` | P L G | keyfield; search caps from the mode's `search` verb; `disabled` is aria-disabled + read-only; `type`, `maxLength`, `describedBy`; `TextArea` the multi-line field |
| `CapsHeading` | `.side-h`, `.h4` / `.detail h4` | F P L G | side / section; level; tally |
| `Panel` | `.panel`, `.panel-head`, `.panel-body`, `.toolbar` | P L G | title + tally; toolbar |
| `Empty` | `.empty` | F L G | label (<= 12 words by type); one act |
| `Ghost` | `.ghost-card` | F P | count; spoken label; `fill` (outlines share the region's height: a section's loading frame) |
| `Toast` | `.toast`, GT.toast/announce | F P L G | open/closed; always-mounted polite region; an act's ledger chip (the only part that takes the pointer); rise dropped under reduced motion |
| `Crumbs` | `[data-component=Crumbs]` | F P L | link/button steps; current place |
| `Facts` | `.obs` (dl) | F L | term/value rows |
| `Wave` | GT.Wave | F P L | tone; playhead; empty midline |
| `FacetRow` | library `.frow`, ledger `.fr` | L G | mark check (L) / rail (G) + share bar; `nested` value with its tone (ledger `.fr.sub`) |
| `Glyph` | shell.js `I.{ledger,search,warn,down,up,chevR,grid,doc,operator,agent,machine}` | all | only the glyphs a primitive draws; the three actor marks travel with ActorKind |
| `SectionGlyph` | contest app-design-baseline X1 "Spine" (2026-11-17) | all | one mark per app section and shell door (kit, sign out, send, menu, talk), drawn over the name in the spine; aria-hidden, the link keeps its name |
| `Surface` | contest app-design-baseline Y2 "Aperture" (2026-11-17) | all | glass (fill, rim, shine, cast, frost) · raise (opaque, for what is read closely) · well (recessed, for what is typed or read off); no padding, no layout |
| `RoomLight` | Y2 "Aperture" `aperture/Packaging.tsx` | audio studio | the stage's ground washed in its lead's hue (block rose, warn amber, agent violet, ready emerald, clear, neutral); a change cross-fades by opacity; the sleeve out of focus behind it |
| `RoomGlyph` | design baseline P4 (2026-11-17) | audio, projects | one mark per room a context column lists and an overview card names; the SectionGlyph grid and stroke; aria-hidden |
| `Filmstrip` · `Still` | spark reel-studio (2026-11-18), no prototype counterpart | reels | a film's twelve stills in film order: `row` (inert, `loupe` lifts a hovered still) · `rail` (each frame a button seeking to its moment, playhead, pinned-note marks) · `tall` (a phone film) · empty (the cells keep their shape before a render); `Still` is one lazy decorative frame, for a poster |
| `NavColumn` · `NavGroup` | design baseline P4 (2026-11-17), the Library rail's look | audio, library, ledger, projects | a route's left column: glass, full height, a caps head with its count, an optional toolbar; the row shape exported as classes (`navRow`) for a caller's own links: mark, capitalised word, mono count, the current one lit cyan |
| `RoomCard` | prototype audio-entry look A (Console), audio _overview (spark audio-compose-unify, 2026-11-22) | audio | a room's glass tile: mark + word, the outcome line (<= 12 words by type), an optional foot under a hairline (a count, the newest work, an absence; absent: no foot); plain anchor, `onOpen` routes a plain click client-side |
| `ContextMenu` | the track menu, generalised (spark games S3 P0, 2026-11-23) | games, audio, scout | popover at the pointer on the layer stack, ContextMenu/⇧F10 on a focused element, ↑↓ Home End walk, Tab/Esc/outside close, focus back to the opener; items are data (`MenuItem`: id, label, tone); seam `useContextMenu(role).bind` per element or `.open` for a delegating container (the games stage). TrackMenu is this under `data-role=track-menu` |
| `TrackMenu`, `TrackEditor`, `TrackUndo` | scout canvas right-click menu look (spark audio-compose-unify WP3b, 2026-11-22) | audio, scout | TrackMenu: popover at the pointer, ContextMenu/⇧F10 on a focused track, ↑↓ Home End walk, Esc/outside close, focus back to the track; items are data (`trackItems`: Edit, Delete rose); seam `useTrackMenu().bind`. TrackEditor: dialog; title, house genre (known + new 1-40 + none), release genre (GENRES + none), style 1000 / structure 5000 counted by Tally; Save / Remake with these pending; refusal verbatim in ErrorLine. TrackUndo: the Toast with one act (Undo, 8 s) from a store outside React; `useTrackManage` glues all three |
| `ABStrip` | prototype master-strip look C (spark audio-compose-unify S2, owner's pick 2026-11-22) | audio | the heard version's peaks over the other's (faint), playhead, click seeks / ←→ step 5 s (role slider); undecoded side: dashed midline; draws a `useAB` handle |
| `ABSwitch` | same | audio | A / B: letter, word, the caller's facts (loudness, "rendering", "failed"); heard side lit in its hue (A cyan, B emerald); `kept` chip; B aria-disabled without an after side. `useAB` (ab/useAB.ts): two layers of one useMix clock at the caller's matched gains, switch = gain not seek (gapless), stop remembers its second, keys = keymap `audio.master` |
| `Composer` | the retired studio dock's line in, without the reply, dropped-turn disclosure or verdict tray (spark canvas-agent, 2026-11-21) | scout canvas | a growing textarea and Send in one capsule: Enter sends, Shift+Enter a newline, an IME Enter composes; sending (read-only, Send pending) / off; an optional `lead` before the line (a presence chip) |
| `Transcript`, `ChatBar`, `Presence` | scout canvas chat/Column.tsx + reels/new _chat/Conversation.tsx; _chat/Presence.tsx (spark audio-compose-unify S3) | /audio?s=studio, /kit (canvas, /reels/new, song lab next) | Transcript: oldest first, newest scrolled to (`settle` for a late-measured column), the person's line (or a surface `user` renderer), an agent frame whose body is the surface's `agent(turn)`, the waiting mark beside `waiting`, a wordless press drawn as nothing, role=log. ChatBar: the Composer with Presence as its lead (`presence` null: none) and ONE `tray` row over the line for a control. Presence: listening (emerald dot) / idle (amber; a surface that tells a quiet token from none, the games room) / nobody listening (ghost) + a Hint naming the `listener` skill |
| `ProposalFrame` | scout canvas chat/ProposalCard.tsx + reels/new _chat/ProposalCard.tsx | /kit (canvas, /reels/new, song lab next) | title in the work's words, why, `spends` (amber chip + vendors; Accept amber), the surface's body, Accept/Dismiss (labels overridable; no `onAccept`: the body confirms), pressing; answered: outcome chip (labels overridable) and a failure's error verbatim; `disabled` (both acts off, no busy mark: read-only); `dense` (one row - change, body, acts - for proposals side by side in a bar: the games room's top bar) |
| `LastTurn` | the games room's agent bar turn line (spark games WP8) | games room, /kit | the agent's newest words cut to one line (`no turns yet` before the first), and while the person's newest say has no answer, a `say waits` amber chip named after it; for a bar over the work where no transcript is drawn |
| `ChatDrawer` | new (spark audio-compose-unify S3, the song lab's bottom drawer) | /kit (song lab next) | bar always at the foot; open: the transcript in a drawer that rises in; closed: the last turn alone; Toggle "conversation" with the turn count, aria-controls |

Built for the signal vocabulary although on one page: `Fold` (library `.fgh`), `TabRail`
(projects `.tabrail`), `UpstreamBreak` (floor slot detail), `Provenance` (floor style detail).

Layout-only classes are not components: `.kv` (a wrapping row; Provenance carries its gap),
`.route`, `.detail`, `.detail-grid`, `.ell`, `.mono`, `.sr-only` (-> `a11y/SrOnly`).

## v1 signal vocabulary (`components/ui/signal/*`) -> the new kit

| v1 | Prototype counterpart | New kit |
| --- | --- | --- |
| Hint (+ useHint, HintPopover) | `.hint` | `Hint`; the open tip is a `tooltip` layer, dismissed by Escape through the keymap (see Hint.tsx) |
| Tally (+ CHIP_CLASS, TALLY_TONE) | `.tally` (stamp) and `.chip` (tag) | `Tally` + `Chip`; tone/zero/door move to Chip |
| PipRow | `.piprow` | `PipRow` over Looks; label required |
| TabRail | projects `.tabrail` | `TabRail` as nav + aria-current; no blurb |
| Fold | library facet group head `.fgh` | `Fold` (controlled) |
| StackBar | `.stackbar` (k/x/u) | `StackBar` (fixed kept/rejected/undecided; v1's free segments dropped) |
| BandTrack | no prototype counterpart | not built |
| Ghost | `.ghost-card` | `Ghost` |
| UpstreamBreak | floor `UpstreamBreak` | `UpstreamBreak` (error form only) |
| Keycaps (+ keymap.ts) | `.keymap` (drawn open) | `Keycaps` from `keyTable`; keymap lives in `src/keymap` |
| StaleBadge | ledger `.apx` (the "≈ derived time" mark) - a glyph, not a badge | `StaleBadge` over @gt/ui/freshness's edge (Phase 2, lot 16); the `≈` mark lives in `EventRow` and speaks "derived time" |
| Provenance | floor `[data-component=Provenance]` | `Provenance` |
| useCountFilter | none (route logic) | not a component |

## Page compositions - wave 3+ (not this lot)

Floor: StudioHeader (+ next-btn, nav, brand mark, reset chip), Lane, FoundryCell, IdeaComposer,
Estimate, RunRow (+ stagepips, run-bar shimmer), RunTrack, WeirCell, Pile, ShelfCell,
ShelfStyle, CalendarColumn, SlotRow, MonthCalendar (mday/mslot), LevelSheet + scrim + grab,
flyer, `.ledger-t` table. Board: BoardDesk, PacketRail, MatrixCull + CullTile, BlindPair,
PacketReview, ArticlePage, EditNote, CutReview, OracleStrip, StepTrack, commit/wait/refuse.
Projects: CompositionList (`.prow`), PlanBreakdown, IdeaSlotRibbon (`.rnode`), re-route
`.alt`, launch-plan. RunsDayline, lane chips and the resource summary: built in Phase 2 (below).
Library: LibraryNav (`.kind`), FacetGroup body, LibraryToolbar (`.fchips`), LibraryResults
(virtual grid/list), LibraryDetail. Ledger: built in Phase 2 (below). Kit page itself (`/kit`, wave 3).

## Where extraction moved a pixel decision (owner to confirm)

- Outer margins are placement, the caller's (ui-controls/call-site-ownership): `.err`
  margin-top 5px, `.h4` margin 22px 0 8px, `.kv` margin 8px 0. A composition restores them.
- Chip `casing="lower"` is `.chip.lc` (letter-spacing 0); Provenance's prototype chips kept
  .03em tracking with only `text-transform:none`. Provenance now uses the `lc` look.
- Ghost rows are one height (32px, `--h-field`); the prototype set 32 or 34 inline per site.
- The two facet rows (Library check, Ledger rail) are one component with two marks, both
  pixel-exact; which survives is the owner's call.
- The prototype's `blog` channel ("PR", amber) had no badge at first; lot 20 gave it one, and
  since Phase 6 (owner ruling 2026-10-17) it is a slot channel in `@gt/domain/slot` `CHANNELS`,
  whose slot publishes as the article approve's pull request. `BADGE_CHANNELS` is that list.

## Ledger parts (Phase 2, lot 16)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `TimeStrip` (+ `strip.ts`) | ledger.js `renderStrip`, `.lg-strip`, `.ts-*` | G | √n bars stacked machine/agent/operator; future days hatched; empty days drawn as measured zero; NOW line; drag sets a range, a click on the whole range clears it; the resting readout is the live region, the hover line aria-hidden |
| `EventRow` (+ `usd.ts`) | ledger.js `rowHtml`, `.ev`, `.ty` | G | actor rule and glyph; type tag by tone; subject link; error/note trail; cost with `est`/`ill` mark; `≈` derived time (spoken); the v1 store it came from; selected; fresh |
| `JsonLine`, `JsonBlock` (+ `highlight.ts`) | ledger.js `lineHtml`, `jsonHi`, `.jl`, `.json` | G | one line with its number (fixed height, windowed); one pretty record; runs, never HTML |
| `StaleBadge` | v1 `signal/StaleBadge.tsx` | G | nothing when live; amber `stale 42 s` / `offline 9 min` from the freshness view |

Not extracted: the facet drawer is the route's own layout (two media queries over the rail);
the list's column head shares `--ledger-cols` with `EventRow` and stays in the route.

Pixel decisions at the Ledger port (owner to confirm):
- A row's trailing error is `--error-text` (`#fecdd3`); the prototype wrote `#fda4af` there only.
- The raw JSON block's corner is `--r-control` (8px) where the prototype wrote the rejected 9px.
- The `facets` toggle's glyph sits 4px from its word (the prototype's inline 5px margin).
- A row carries no provenance tag (the prototype's `.src` per row): a store holds one universe,
  so the toolbar says `fixture` once, as a solid chip - a dashed tag per row also read under
  the 3:1 mark floor on every row of a fixture ledger.
- The strip draws no session segment and no due marks: nothing writes from the studio in
  Phase 2, and publish slots arrive with their source.

## Runs parts (Phase 2, lot 18)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `RunsDayline` | projects.js `renderRuns`, `Bar`, `drawLinks`; projects.css "runs" | P | one row per `RESOURCE_LANES` lane + Weir + Calendar; bar per Look (status.ts) + gate ◆ + blocked + floor corner; sub-track packing to capacity, `+N` open/closed; label in / beside / hover; NOW; night bands; UTC axis at 12h · 24h · 3d · week; links up (cyan) / down (amber) / rest / bad (rose dashed); calendar pins per SlotState |
| `LaneChip` | projects.css `.lane-chip` (+ `.l-*` classes) | P | mark by kind: local, seat, cloud, weir, calendar |
| `ResourceSummary` | projects.css `.res-list` / `.res` | P | per lane: running, waiting, occupancy meter |

Pure modules beside them: `runs/dayline.ts` (zooms, axis, nights, `pack`, `barBox`/`anchors` -
one geometry for bars and links -, `inWindow`, `seatLabels`, `occupancy`), `runs/thread.ts`
(`upstreamOf`, `downstreamOf`, `blockedBy`, `light`), `runs/lanes.ts` (`LANE_SPECS`, total over
the domain's lanes; `LANE_ORDER`, its zod-free twin).

Where this port moved from the prototype:
- Utilisation is occupancy now (running over capacity), not next-24h planned minutes: v1 records
  no ETA for any job, so minutes would be a guess. The meter returns to minutes with Phase 4 plans.
- A live bar's end is NOW (open), and a job with no recorded start sits at NOW at the packer's
  minimum width, marked ≈ in its name. The prototype drew planned futures; none exist yet.
- The lane icons are the prototype's three SVGs (machine, agent, route) drawn by the row's kind,
  so a lane added to the domain gets its kind's mark rather than none.
- Moved a pixel: NOW label ink `ink` (prototype `#05252b`), bar hover ground `ink-3` (`#141a26`),
  done labels `done-text` (`#c9f7e6`, `#9fd9c1`), link stroke `ink-bright` 28% (white .28).

## Floor parts (Phase 3, lot 20)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `Lane`, `LaneSummary` | index.html `Lane`, floor.css `.lane`, `.lane-rail`, `.cell`, `.c-foundry/.c-weir/.c-shelf`, the weir wall, `.summary` | F | open / focused (cyan edge) / folded (rail lies down, cells hold a one-line summary); the rail's key is the keymap's `open-lane` cap by position |
| `RunRow` | index.html `RunRow`, `.run-thumb`, `.run-meta`, `.run-bar` (+ `.shimmer`) | F | state via STATUS.job; done/total and stage; attempt > 1; v1's error verbatim; share rail, or shimmer when running uncounted; link or text |
| `Pile` | index.html `Pile`, `PileFace`, `CoverFace`; `.pile-face`, `.sheet-l`, `.mode-glyph` | F | faces: paper (article), waveform sheets (audio), designed face source + run id (image, video), cover when known; mode glyph per desk; NEXT ring; decided/pending rail |
| `ShelfCell`, `ShelfGrid`, `ShelfStyle`, `ShelfList`, `ShelfRow` | index.html `Shelf`, `ShelfStyle`, `TakeRow`, posts; `.shelf-head`, `.styles-grid`, `.row-btn` | F | head with door and counts; folded to its head when empty; style tile with lock (plate or designed ground); row with lead mark, title, fact, trailing chip |
| `CalendarColumn` | index.html `CalendarColumn`, `.cal-head`, `.cal-sec`, `.cal-day`, `.now-line` | F | Next by UTC day with NOW after the overdue; Failed · missed with errors; Published (first 6); expand control with its C cap |
| `SlotRow`, `SlotMark` | index.html `SlotRow`, `.chan` | F | STATUS.slot; error verbatim when failed/missed; cancelled struck; unknown channel id spoken behind a neutral mark |
| `MonthCalendar` | index.html `renderMonth`, `MonthSlot`; `#month`, `.mday`, `.mslot`, `.m-side` | F | Monday-first whole weeks; out/past/today/selected/has-fail days; slot rule per look; +N past MAX_PER_DAY; channel toggles; month state counts; day or month agenda |
| `SlotDetail` | index.html slot level (`openLevel({kind:"slot"})`) | F | the slot record: player or blog PR card, description verbatim, error on the `UpstreamBreak` chain scheduled → auth → upload → live, metrics as Tallies (null —, lower bound ≥ N), verbs |
| `SlotConfirm` | `consequence/` vocabulary | F | cancel / publish-now confirm naming the slot and the consequence |
| `ScheduleForm` (+ `schedule.ts`) | v1 app/calendar/Composer.tsx | F | export x channel x UTC hour x title/description/tags; warns a past hour, a same-minute clash, an export already on the channel; engine refusal verbatim; blog never offered |
| `ChannelReadiness` | v1 app/calendar/ChannelsTab.tsx | F | per channel live / dry / not wired (env NAMES only) / act (blog); standing failure with its count in a row; the CLI command to wire it |
| `slot.ts` | index.html slot verbs; v1 app/calendar/calendarModel.ts | F | verb rules (movable, cancellable, publishable; blog never uploads), UTC move field from the next full hour, `breakOf`, `figure` |
| `NextButton`, `SpendChip`, `LedgerDelta` | shell.js `header()` `.next-btn`, `.hdr-spend`, `#hdr-ses` | all | NEXT with title, size, ⏎ / weir clear; spend total with each non-real source's share, `+` when the read was capped; ledger +N (cyan when new) |
| `FloorGlyph` | shell.js `I.image/article/audio/video`, `I.cull/pair/review`, `I.lock/expand/collapse/chevL/chevR` | F | the Floor's own marks, beside the Floor rather than in `Glyph` |

Pure modules beside them: `floor/floor.ts` (`FLOOR_LANES`, the zod-free twin of MEDIA_LANES;
`modeOf`, `laneRows`, `progressShare`), `floor/calendar.ts` (UTC `clock`/`dayLabel`, `railOf`,
`nextRows`, `monthCells`, `shiftMonth`, `moveDay`, `byDay`), `header/header.ts` (`spendParts`,
`ledgerDelta`).

Where this port moved from the prototype:
- No composer, no Launch, no Estimate (COMMON decision 11): the Foundry cell is the run track
  alone. RunRow thumbnails are the lane's mark, not a plate: v1's live work carries no preview.
- Image and video piles draw the designed face (source + run id) where the prototype drew three
  plates: v1's Weir item names no cover. A pile's rail is decided/pending, not kept/rejected:
  v1 counts decided items without their split, and StackBar would have to invent it.
- The shelf's play and Spawn MV controls are not drawn (the Floor writes nothing in this phase).
- Calendar times are UTC and the NOW line says so; the prototype mixed UTC day keys with local
  times. A scheduled slot past its hour stays under Next, before NOW, until v1 calls it missed.
- The month's +N is a fixed count per day (MAX_PER_DAY 3), not a measured overflow.
- Moved a pixel: the column washes, the weir's stripes and wall ends, the pile hovers and the
  month's slot fills are their signal tokens mixed to the prototype's alphas (the wall's ends are
  `--wall` mixed toward `--letterbox`, where it wrote `#5a3f0b` and `#7a5410`); the month ground
  is `--ink-1` (`#0b0e15`, the prototype `#0a0c13`); the article pile's ink is `--paper-ink`.

## Board parts (Phase 3, lot 21)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `LevelSheet` | tokens.css `[data-component=LevelSheet]`, `.scrim`, `.grab`, `.sheet-bar`, `.sheet-close`, index.html `openLevel` | F | sheet over the Floor (rises; a `sheet` layer in the desk's keymap mode; its close is the caller's) / fit (hugs its body from the bottom edge: a receipt) / full page (in flow, no scrim, still on the stack) / specimen; no rise under reduced motion |
| `BoardDesk`, `DeskFrame` | `[data-component=BoardDesk]`, `.desk`, `.desk-top`, `.desk-main`, `.desk-foot` | F | title + mono second line; marks; foot; an overlay (the lens, the consequence) |
| `PacketRail` | index.html `PacketRail`, `.rail-lane`, `.rail-item` (+ `.done`, `[aria-current]`) | F | grouped by lane (its FloorGlyph mark, open tally) then desk; open (amber mode mark, FloorGlyph), committed (✓), returned (↩); link + client open |
| `OracleStrip` | index.html `Oracle` | F | pass / fail, summary, digest, fixture |
| `CommitButton` | `.commit`, `.commit.wait`, `.commit.refuse` + `@keyframes shake` | F | ready / waiting (`N undecided`, `N left`) / refusal replayed per press; cap from the mode's `commit` row |
| `MatrixCull` (+ `RunMosaic`, `RunCard`, `RunModal`, `RunView`, `VariantCard`, `VerdictPick`, `VideoBar`, `IdeaList`, `WordsBody`, `CullFoot`, `useRunDesk`, board `runs.ts`) | the run grid (2026-10-22, operator-designed; no prototype source) | F | runs filed in tabs by content kind (images · videos · audio · ideas · storyboards) and category rows; a storyboard one 16:9 card, opened as its frames then one wide words card - the paragraph and its `- ` lines as a list (`WordsBody`, no markdown dependency), the head's prompt left out when that card already shows it (spark scout-storyboards); a run card per run (picture, label, a pip per variant); a run opens across the whole screen with its brief (aim, checks), at most three variants a row, a verdict by click under each and on the whole run, each reject reason opening its meaning as a `Tip` (and each reject key in `CullFoot`); the number row decides (1 keep · 2-4 reject with the run group's first three reasons, `reasonsOf` · 5 reject bare, the chips asked: ringed and focused), the whole-run and words-row chips keyed with their 2-4 caps from the keymap, ⇧1 / ⇧2 one variant; a clip's play / sound / volume bar; words-only runs decided in place in a list under any tab's mosaic; every act also a key; perfect 2026-11-08 (cull-run-desk): E notes the run just judged, on its first cell (`noteRunOf`), a refusal is a toast, Esc in the field cancels only the note; four to six cells share the opened run in two rows (`runTilesFit`, `FIT`); the walk past a tab's last run carries into the next tab with an open run (`carryTo`), T switches tabs (`nextLane`), and a partial commit leaving runs in a tab never opened asks first with their counts (`heldBackOf`, `HeldBack` in the Board's commitFlow) |
| `KindsBar` | — (operator, 2026-11-20) | B | above the cull desk: every category of the packet as a pressable `Chip` with its run count and a `StackBar` of its runs kept / rejected / open (pressing one moves the cursor and so the tab), and the verdict-mode `Button` (V, tally of open runs) that opens the first open run and walks every run of the packet in one order across the tabs; replaces the tab `Seg` |
| `RejectNote` | — (operator, 2026-11-20) | B | a reject's note, always drawn under its reasons where the source keeps one (`VerdictPick` `note`): an unkeyed `Field`, written on blur or ⏎ through `useRunDesk` `writeNote` (`noteAct`), emptied clears it |
| `Timeline` (+ `Strip`, `ClipReview`, `useMasterClock`, `timeline/geometry.ts`, board `productionRound.ts`) | — (spark character-cores WP3, 2026-11-20) | S | a production's takes on its track map: section bands, beat ticks (a bar's first beat taller, 4/4 from beat 0), lyric lines at their time, take blocks by `at`/`dur` with state (made · stale hatched · pending dashed · failed) and a verdict mark (keep dot · reject diamond), a playhead; one audio element is the master clock, the take under the head plays muted on one of two video elements seeked to t - at (the next take parked on the other), drift closed by rate under 0.25 s and by a seek past it; Space plays, ← → walk the takes and move the head; the selected take's `VerdictPick` and its direction (`RejectNote` named as the redo's direction) hand up `onVerdict`; reduced motion moves the head once a second; `productionRound` shapes a review round as a Board packet `pkt:production:<id>:<round>` for the cull |
| `NoteField`, `NoteText` | — (no prototype; spark scout-decision-graph WP-S1) | B | a one-line note on a cull decision: @gt/ui `Field` keyed `note`, opened by E, saved with ⏎ and dropped with Esc in `board.cull`; `NoteText` the saved note under its row, in the operator's words |
| `CullTile`, `Zoom` | index.html `CullTile`, `Zoom`; `.tiles`, `.badge`, `.reason`, `.nudge`, `.wavebox`, `.take-tile-body`, `.zoom` | F | tile image / video / audio take / text; cur / keep / reject / nudge; reasons as rose chips; the lens over a desk; a `model/*` cell (spark game-3d-assets): the tile its poster (`ItemWords.poster`) or its words, never a canvas, the lens the `ModelViewer`; in an opened run the current model cell is the live viewer (`VariantCard`, one canvas at a time) |
| `Plate`, `PlateMissing` | every `<img>` the studio draws (desk tiles, Library faces, shelf tiles, shot rails, the cut's monitor) | F | waiting on the ink ground in a box reserved at its `aspect` / loaded (a fade only when the bytes land on screen; reduced motion none) / failed, the hatched "not loaded" ground or the caller's own face (`failed`); a `width` hint asks a blob for its grid-size variant (`desk/sources.ts`, srcset of the three, `sizes="auto"` when lazy), none for a detail or a non-blob URL; `PlateMissing` the hatch alone, for a picture a surface knows it cannot reach |
| `Clip` | every `<video>` drawn in a grid or a detail (cull tiles, run cards, takes, productions, local draws) | F | Plate's twin: the same three states and reserved box, `preload="metadata"`, native controls where the site has them, a blob poster at its variant; never a custom player |
| `BlindPair` | index.html `BlindPair`; `.pair-q`, `.pair-arms`, `.arm` (+ `.picked .dropped .bad`), `.armcap`, `.masked`, `.agree-banner` | F | masked arms / revealed for a beat (agrees, differs, not comparable) / summary with agreement tally |
| `PacketReview`, `ArticlePage`, `EditNote` | index.html `ArticleReview`, `EditNote`; `.page-wrap`, `.sec` (+ `.focus .noted .sec-tools`), `.directives`, `.note-chip`, `.review-side`, `.rev`, `.checkrow` | F | illustrative / stand-in draft; section focus and notes; the five directives; reviewers' quorum pips; edit plan; reject reasons from the source |
| `ApproveSchedule` (+ `review/schedule.ts`) | index.html `Approve → calendar` :659, :848-850 | F | the calendar half of Approve: channel + UTC hour, proposed next day 08:00 UTC; a malformed `calendar:` line refused, never read as none |
| `CutReview` | index.html `CutReview`; `.player`, `.beats`, `.beat` (+ `.focus .noted`) | F | player, caption beats with seek, a note per beat; approve / reject |
| `ConsequencePanel` | none (decision 6 is new) | F | reading / shown with counts, outward acts verbatim, deletes, promotions, writes, renames, near-duplicates, token / moved (stale preview replaced) / the failure verbatim |

Pure modules beside them, in `src/board/`: `gate.ts` (the gate kernel moved from v1
`app/foundry/gate/useGate.ts`, with a history mode), `useGate.ts` (its React binding),
`undo.ts` (v1 `lib/board/undo.ts`), `port.ts` (the BoardPort contract and `Presentation`),
`boardGate.ts` (the GatePort over a BoardPort), `cull.ts` (cells, rows, ↑/↓, tally, undecided,
reason keys), `pair.ts` (current pair, arm looks, agreement), `commit.ts` (the commit flow as a
machine, directives).

Where this port moved from the prototype:
- A reject may carry several reasons, from its source's own list (decision 4); the tile draws
  each as a chip where the prototype drew one. A reason key on a standing reject toggles.
- Approve and Reject on a review, and every commit, show the consequence before anything is
  written (decision 6); the prototype committed on the key and flew thumbnails afterwards.
- Spawn MV (audio M) is not drawn: the BoardPort has no spawn verb until Phase 4's projects.
- The cut desk drops the prototype's slot proposal, channel toggles and StepTrack (the per-step
  sign-off moves to Phase 4, decision 9).
- Moved a pixel: the scrim and the lens are `--ink` at .62 / .94 (the prototype wrote 4,5,9 and
  5,6,10); a tile's cursor shadow is `0 10px 24px` on `--shadow` (it wrote a 30px blur at .6);
  a kept badge's mark is `--ink` (it wrote `#062a1d`); the rail's scroll room is 24px (30px);
  the review side's ground is `--panel-ground` (.14 where it wrote .15) and its scroll room
  60px (40px); the article page's side inset is 28px (30px).

## Produce parts (Phase 4, L28)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `Composer`, `ComposerSelect`, `Estimate`, `LaunchButton` | index.html `IdeaComposer`, `Estimate`, floor.css `.comp-row`, `.comp-sel`, `.comp-text`, `.launch`; projects.css `.launch-plan` | F P | Estimate: reading (dashes hold the line), error verbatim, units · ~time · cost (or one `Unpriced` per kind) · queue #n · source; the cost is the receipt's totals, never a second sum. LaunchButton `row` / `plan`, busy, detail figures; it opens a receipt |
| `Receipt` | none (NEW, COMMON decision 3; the prototype launched on the press) | F P | dry / live; per line lane, provider · model, units, time, cost or `Unpriced`, source, queue, start; totals (no cost chip when nothing is priced); stale: every moved cell and total ringed and spoken `(changed)`, `changed N`, added `new`, removed `− label`; ceiling field (bad amount disarms the confirm), `may stop at ceiling` over the band's top; refusal verbatim |
| `PlanTable`, `PlanRow`, `ModelPicker` | projects.js `PlanRow`, `optLabel`; projects.css `.plan-t`, `.model-sel`, `.units-in`, `.dep`, `.pdot` | P | draft (picker + units field) / launched (fixed); gate row `◆ judged part` with no model; slot row; cost a figure, a band or `Unpriced` (no Hint) with its source |
| `RerouteList` | projects.js Inspector `alt`; projects.css `.alts`, `.alt` | P | current (dashed, unchoosable) / option with time · cost, `eta ±Δ`, `±$`, `q#n`, tone read off the delta's words; busy disarms the list; choosing opens the option's receipt |
| `LaneHold` | the inspector's `.err` block, given a lane | P | a paid lane on hold: lane, `hold`, since, job (link or text) and stage, v1's sentence verbatim, Acknowledge |
| `Unpriced` | none (the prototype priced these $0) | F P | `unpriced · seat` / `credits` / `no price`, the reason its name and Hint; `hint={false}` in a narrow column |
| `ComposeDialog` | projects.js `renderCompose`; projects.css `.compose-pop`, `.cp`, `.recipe`, `.cp-src` | P | popover on the stack / in place (specimen); recipes 1-3 keyed, the rest below; style · take · topic sources from the port; busy; error verbatim |

Pure module beside them: `produce/produce.ts` (`fmtDur`, `fmtUsd`, `fmtRange` - a band's ends rounded
outward -, `costWords`, `optionCost`, `optionLabel`, `relDur`, `relUsd`, `leanOf`, `receiptChanges`,
`totalPriced`, `parseCeiling`, `mayStopAtCeiling`, `overWords`, `unpricedKind`, `when`).

## Library parts (Phase 5, L50)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `Rail`, `FacetGroup` | library.js `renderNav`, `groupHTML`; `.nsec`, `.kind`, `.fg`, `.frows`, `.more` | L | Kind with live counts (zero dimmed, current lit); vocabulary · kind; Attention only while it counts; State (state dots via FacetRow `lead`); Collections; Origin; 7 rows then +N more (only when it hides more than two), fewer; a pressed value kept at 0 |
| `LibraryTile`, `TileGrid`, `TileSlot` | library.js `make` (grid), `.tile`, `.th`, `.kg`, `.refmark`, `.lk`, `.sd`, `.cap` | L | faces below; selected; REF on a reference image; lock on a ratified style; state dot per state; attention chip; S/M/L; a slot for a row not fetched yet |
| `LibraryRow`, `LibraryColumns`, `ColumnsHead`, `RowList` | library.js `make` (list), `.lrow`, `.lcols` | L | thumb, name (+ attention), kind, three facets, state, date, source; >1360 / >1100 / phone columns; S/M/L |
| `FaceView` | library.js `face`, `vface`; `.wv`, `.paper`, `.swatch`, `.vf` | L | image, poster, wave, paper, swatch, designed face; row / tile / preview sizes; palette as data |
| `LibraryGlyph` (+ `KINDS`) | shell.js `I.ref|image|style|motion|doc|play|pause` | L | one mark per kind; the kinds' order and words from `@gt/domain/library` KIND_LABELS; play/pause for the Cull's VideoBar |
| `DetailPanel`, `DetailSection`, `DetailTitle`, `DetailChips`, `DetailFacets`, `DetailPreview` | library.js `detHead`, `body`, `preview`; `.det`, `.dbody`, `.pv`, `.dtitle`, `.did`, `.dchips`, `.det h4`, `.fdl` | L | head with kind, i / N, prev / next, close `]`; facets as pressed chips that filter; a clip loops muted, an export plays |
| `LookStrip` | none (spark scout-use-aim: a character's kept stills had no shape; a row of captions was the only spelling) | L (a character's detail), /kit | portrait thumbnails 9:16 under their look slug and genre rung; a door (pressed lit) filters by the look, a figure when a legacy night kept no look; the picture named `look · genre` |
| `Lineage` | library.js `lineage`, `node`; `.lin`, `.lnode`, `button.lk` | L | one line per role; item door (thumb or kind mark), facet door (+ ledger link for a run), text, ghost for a parent that is gone; THIS lit |
| `SetSummary` | library.js `summary`; `.sumh`, `.stbar`, `.stl`, `.kbar`, `.recent`, `.keys-d` | L | count of N; state bar and state doors; kind bars on All; newest pictures; the library keymap |

Pure module beside them: `library/library.ts` (`SIZES` from the tokens, `tileBox`, `layoutFor` for the
one window, `orderValues`, `foldValues`, `blocksFor` + `BLOCK`, `stepTo`, `backStep`).

Where this port moved from the prototype:
- No corpus toggle (real · real + scaled): a stored item is never illustrative (@gt/domain/libraryItem),
  so the fixture library is 5,000 `fixture` items, a tenth `derived`, and Origin carries the two
  record fields (`origin` the mill, `source` real · fixture · derived).
- No play button on an audio tile or row (a control inside an option); the detail's AudioPreview plays.
- No browser-side media probe and no `markBad`: attention is a media fact from the index.
- Moved a pixel: a tile's meta and the "+N more" are `--muted` (the prototype's `--faint` reads
  under 4.5:1 on `--ink-2`); the detail head's left inset 12px as the panel head's; the lineage
  thumbnail 30 x 18.75 (16:10) where it wrote 30 x 19; the kind bar's columns are multiples of
  `--sp-7` (22 · 1fr · 44 · 70 became 22 · 1fr · 44.4 · 69.6).

## Audio desk (Phase 6, lot 60)

| Kit name | Replaces (v1) | Pages | States / variants |
| --- | --- | --- | --- |
| `ArrangeBoard`, `TakeCard`, `RowHead`/`RowFoot`, `LabelPrompt`, `RoundTrip` (+ `arrange.ts`, `arrangeGroups.ts`) | app/playground/arrange/*, engines.ts | /audio | card provisional/pending, vN versions open, finalized label; cell lit on drag |
| `StrengthTable`/`StrengthHead`, `RubricCard`, `BriefDelta`, `BatchForm` (+ `strengths.ts`, `rubric.ts`, `brief.ts`, `batch.ts`) | app/playground/triage/{Strengths,Judge,Batch}.tsx, shared/Rubric.tsx | /audio, Board audio tile | cell measured/waiting/empty, heat ±2; dim scored/unscored/busy, proven; axis held/missed/octave/unmeasured; batch music/sfx, problem badge |
| `HuntShelf`/`HuntIdea`, `HuntMap`, `HuntRenderBar`, `HuntAudition`, `AskedChips`, `LessonForm`, `LessonList` (+ `hunt.ts`, `lesson.ts`) | app/playground/hunt/*, hunt/Lesson.tsx | /audio | idea / drafting / map; leaf idle-selected-rendering-rendered-crowned; render bar priced in audio-seconds; audition side by side; lesson draft / hand / signed, refused without "because" or under three takes |

## Model (spark game-3d-assets WP3)

| Kit name | Replaces (v1) | Pages | States / variants |
| --- | --- | --- | --- |
| `ModelViewer` (+ `ModelStage`, its lazy three + @react-three/fiber chunk) | none (PoF's r3f viewer is the reference; no prototype) | Library detail, Board zoom | loading (poster under a loading chip), ready (orbit, wireframe, bones over a rigged model, tris and bones from the scene), failed (the loader's sentence verbatim), no WebGL; pane 16:10 or `fill` (the lens) |

## Load (spark night-load-band)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `LoadBand` (+ `load/band.ts`) | none (prototype source: none - spark night-load-band; v1's `BandTrack` was never built) | F (a /scout night's desk, open and committed), /kit | per resource (cpu, ram, gpu) a meter: average in band (emerald) / under (amber, the box idled) / over (rose, the night queued itself), p95 tick, `avg 64 · p95 81 · 72% in band`; unread (hatched track, `unread`, no marks, spoken `gpu unread`); the night strip, a bar per 5 min coloured by its own slot's look, a read slot never under a hairline, a slot with no reading a gap (nothing drawn); `commit 88 of 102 GB peak` (no limit: `commit 88 GB peak`; no peak: absent); `waited: memory 41 min · comfy queue 12 min`, longest first (none: absent); no `load`: nothing drawn |

Mounted through `DeskFrame`'s `load` prop (the summary, not a slot): `MatrixCull` passes `present.load`, the
Board's `DecidedDesk` its packet's `present.load`. The three cells sit side by side on a wide desk and wrap as it
narrows (a cell is at least `--w-detail`).

## Scout graph (spark scout-decision-graph WP-S2)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `StageGraph` (+ `StageHead`, `GraphNodeButton`, `graph/stageGraph.ts`) | none (prototype source: none; the geometry is the day-line's shared-anchor rule, `runs/dayline.ts`) | /scout, /kit | five columns by `GRAPH_STAGES` (seed · derived · idea · run · output); a node per decision as a button, its mark the verdict's Look (`GRAPH_LOOK`: kept done, open awaiting, pending running, rejected and failed failed); dead (rejected, failed) in the faint role - faint words, dashed edge, never opacity; paused (the paused bars, dotted edge and links); selected (cyan, its links lit); `all` / `live` (the dead and their links hidden, each column head `+N`); links as cubic beziers from the node boxes, a loop for a link inside one column |
| `ShareMeter` | none | /scout, /kit | a group's share of the runs (fill) against the split's target (tick): under, at, over (amber fill), no split set (no tick); one image named `kids: took 29% of runs, split 50%` |

Pure module beside them: `graph/stageGraph.ts` (`GEOMETRY` from the tokens, `layout` - columns ordered by
the barycentre of what each node grows from -, `nodeBox`, `linkPath`, `visibleOf`, `spokenNode`, `spokenGraph`).

Not a StackBar: StackBar's segments are kept / rejected / undecided and speak those words; a share against a
target is one quantity and a mark (ShareMeter's header says why). The graph is not windowed: /scout draws only
unfolded bands, and the 10x fixture measure (WP-S2 report) decides whether a column needs `window/useWindow`.


## Rows owed (24 shapes that shipped without one; closes `inventory.test.ts` OWED)

Audio desk, the Recipe Book half (`/audio`, the Library's audio detail).

| Kit name | Replaces (v1 / prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `AudioMeasures` | prototype library.js :552-554, library.css `.meas` | /audio, L (audio detail) | bpm, key, length / lufs, true peak, energy; the asked figure beside the measured one in amber only where the bytes disagree with the brief; a figure read off the brief (nothing measured) in its label's tone |
| `AudioPrompt` | prototype library.js :550-551, `.prompt-s`, `.neg`, `.dchips`; v1 InspectorRecipe `draft` pre, InspectorTake quote | /audio, L (audio detail) | prompt whole in the reading serif; exclusions after a rose minus; defect codes as rose chips; each part absent when the take has none |
| `PlayMark` | prototype shell.js play / pause marks | /audio, L (audio detail), Board audio tile | on / off; the mark shared by AudioPreview, HuntAudition, HuntMap, Rubric and the Arrange card's transport |
| `EarButton` | new; AudioPreview's play control, chip-sized | /audio | idle (triangle), loading (dashed, pulsing - a first render is seconds), playing (filled, bars); named by instrument and verb |
| `Audition` (+ `AuditionHead`, `AuditionRow`, `board.ts`, `deck.ts`, `useDeck.ts`) | new (spark game-engine WP-V2); the five preview tiles of a casting round | /games/<slug> (Voices), /scout/productions (Casting), /kit | one casting round as voices by lines: a library voice has a clip per line, a design one bar per preview under all of them; ↓ plays the next voice on the same line, L every voice on it, V every line of a voice, K keep, X no, N words, P pick; a candidate ready / waiting (its characters) / failed (the vendor's sentence); dry clips dashed and called silence; the cast voice, a voice being made or why it was not; without `onMark` / `onPick` the round is only listened to. `deck.ts` loads what the next key could ask for and sounds one clip at a time; the keys are `keymap/auditionBindings.ts`, which joins the table when the board loads |
| `TransportRow` (+ `useMix.ts`, `mix.ts`) | new (spark audio-agent-studio WP1) | /audio?s=studio, /kit | what is sounding in words, its play mark, time against length, a seek Fader, Stop; a failed play says why on the row. `useMix` is the page's one ear over Web Audio: N stems decoded and started on one AudioContext time, live mute / solo / level / pan, seek, peaks per decoded href; `mix.ts` holds the arithmetic (gains, section spans and entries, peaks) |
| `Fader` (+ `faderKey`) | new (spark audio-agent-studio WP1) - the kit's continuous control, so no raw `<input type=range>` | /audio?s=studio, /kit | the WAI-ARIA slider on one element: arrows a step, Page keys ten, Home / End; press or drag; `valueText` spoken; `centred` fill for a pan; aria-disabled |
| `LaneHead` (+ `studio-desk/desk.ts`) | new (spark audio-agent-studio WP2, desk variant) | /audio (compose) | one stem's lane head: role mark, plain words, its state in the mix (in the mix / muted / quiet while another plays alone / playing alone / planned, not yet audible), play alone, mute and only-this keys, a volume Fader and a centred left-right Fader, values in words, the illustrative tag; compact for six parts or more; `made` reads a part at the agent's own level or pan as made; `desk.ts` holds what carries across turns, the section axis (tail and audio share), proposal matching, level and pan in words |
| `RoleMark` (+ `ROLE_TONE`, `ROLE_WORDS`) | new (WP2) | /audio (compose) | one stroked glyph per studio role in its hue, the role in plain words ("the low part"), with an accessible name |

Style atelier (`/library/style/[id]`).

| Kit name | Replaces (v1 / prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `LockGate` | v1 parts.tsx `StyleStepper`, SpecEditor blocker line, coverage pips | L (style dossier) | candidate / proven / locked; keep pips against the proven threshold and coverage pips against the lock gate; the server's blocker sentence; the lock act only when the gate holds |
| `ProofSheet`, `ProofTile` | v1 app/library/parts.tsx `StyleSheet`, `ProofThumb` | L (style atelier) | tile pending / approved / rejected; approve and reject on the plate; reject opens a one-line note (Esc backs out); reference window counts approved only; an approval under an earlier block dimmed; a forge plate marked with its origin; held; busy |
| `StyleSlots` | v1 SpecEditor (finish) + Playground (technique, subject) | L (style dossier) | technique, subject, finish as text slots committing on blur or Esc and only when changed; palette drawn with its roles; locked as prose; busy |
| `TrialMatrix` | v1 app/library/TrialMatrix.tsx | L (style atelier) | five trial columns: head covered / uncovered, face the covering plate or an outline, foot verdict counts with `earlier` for a stale plate; a head chosen for proof generation |
| `Palette`, `EvidenceTable`, `PlateStrip` | v1 parts.tsx `PaletteDots`; prototype library detail `.evt` table; v1 StylesShelf document strip | L (style atelier, detail panel) | Palette swatches labelled by role; EvidenceTable keep / reject / scenes with an agent's keep marked and not counted, rows past the first page behind a count (`all` shows them); PlateStrip exemplar plates, an abandoned replica marked |

Part workspace (`/projects/[id]/[part]`).

| Kit name | Replaces (v1 / prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `PartWorkspace` | STEPS-DESIGN §1; v1 research page | P (every part editor) | header crumbs, verdict, acts, jobs in flight (a live region of chips: act, stage, since), the walk's next door once ready, undo, the newest job's failure (ErrorLine in full + its door on Runs); rail, one primary and an optional inspector as labelled regions; the trail toggle (its row count) and its region under the header while open; foot part tabs and the upstream break when a part is not ready; fixed viewport |
| `PartTabs` | v1 phase rail | P | the project's parts in recipe order with a state mark; the current one; a part with no editor, a gate and the slot aria-disabled; `[` `]` walk the rail |
| `RailList` | v1 research board (39 cards, 7000 px) | P | one listbox, windowed past a screen, active-descendant keyboard (J / K); selected row scrolled into view; row height `h-pile-face`, or 1.5x when tall |
| `VerdictChip` | STEPS-DESIGN §1 header verdict | P | the part's state as a status pill, its first reason in the work's words, the rest in a Tip on `+N` |
| `FrameCanvas` | v1 app/_phases/frames/parts.tsx `FrameCanvas` | P (Frames, Motion) | plate underneath, vector elements, then texts, in percent of the frame; 16:9 or 9:16; plate absent as a dashed ground; hidden layer faint, selected ringed with a resize handle; unsourced figure marked ●; drag local until release, one edit; Motion movers over the same plate |
| `Trail` | new: tiger C1 (P06, P16, P20); EventRow's actor rule and glyph | P (every part editor) | one row per write of the part's log, newest first: #n, actor glyph, label (struck when undone), by, a gate cull chip, the job's mode + spend and model chips, time; `changes` opens what it changed (place, before struck → after), `vs #m` against the previous landing of its act, `revert` on a landing that is not a cull; a Frames landing's plate and layer groups, each restorable or named by the writer that moved it |
| `BeatCompare` | none (the prototype has no revision view; tiger C3a) | P (Script) | a staged revision against the accepted one, a row per beat: glyph per change (= kept, ~ rewritten, ↦ retimed, − cut, + added), timecode before → after, old line struck and new line in ink, cards before → after when they moved; a simulated revision drawn as card seconds before → after, never prose; every row named |

Cull and status.

| Kit name | Replaces (v1 / prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `RunFace` | none (the Run card's picture, split out of `RunCard`) | Board (cull mosaic), /kit | the reference when the run has one, else its first variant: a plate, a clip's first frame, a take's waveform, a finding's claim, a model's poster |
| `SeriesBadge` | none (StaleBadge cannot say a different grader) | Board (cull) | amber chip carrying the graded series verbatim, its accessible name saying which was graded and which the calibration was measured on; draws nothing when no grade differs |
| `EntryPill` | prototype `GT.State` over a ledger entry | Runs inspector, /scout | an already-resolved status entry (a wire token through `statusFromWire`) as the pill of its look and label; `StatusPill` is the same pill from a machine and its state |

## Suno advisor (spark suno-advisor WP3)

| Kit name | Replaces (v1 / prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `SunoPromptCard` (+ `suno/suno.ts`) | new; v1 Floor audio composer's copy-prompt button and `AudioPrompt`'s exclude line, as one card | /audio?s=studio, /kit | head: name, model, instrumental (a chip, not a sentence), `from <parent>`, Copy all (`copyAllText`: Style / Lyrics / Exclude, each labelled, in SUNO_FIELDS order, blank line between, absent fields left out), Open Suno (new tab, noopener, noreferrer); lineage under the head when the version has a parent; the three sliders as Faders overridable on this card only (moved value amber, `as written` resets; an unset slider a ghost chip); style / lyrics / exclude as mono blocks with `n/limit` against SUNO_LIMITS (over is rose) and Copy each; confirmed taste dislikes merged into exclude at copy time as chips toggled in / out of this copy only; the copy act is the caller's (`copy`) |
| `Lineage` | new | /audio?s=studio, /kit | a version's changes as `field  was -> now` with the why under it, `was` struck through and absent when the field was new; the verdict it answers (`because`) as one quote; draws nothing with neither |
| `VerdictBar` (in the studio's ChatBar tray) | new | /audio?s=studio (in the dock), /kit | which take (Seg a / b / both), keep / drop chips (neither is a state), off-axes chips over VERDICT_OFF, one audio file attached (name + size chip, removable; a non-audio or empty file refused with the reason), send verdict; words are the dock's draft, else the verdict said plainly (`verdictText`); hands back SunoHost.sendVerdict's shape and resets only when it went; off when the dock cannot send. The Dock's slot takes the bar's props, not a node; spark suno-api: `suno` puts a SunoPicker beside attach take; a pulled song becomes the attachment (name + `suno` chip, removable) and the send carries its `takeId` |
| `TasteChips` | new | /audio?s=studio, /kit | proposed rows (keep / remove) and kept rows (remove) under `proposed` / `kept` heads with counts; the lean as a +like / -dislike chip; per row pending (dimmed, presses off) and refused (the reason verbatim under the row); a proposal already kept shows once, as kept |
| `TakeFacts` | new; `AudioMeasures` is the Library's grid for a take the studio made | /audio?s=studio, /kit | measured rows (bpm with `or 62 / 248`, key with strength, LUFS, true peak, range, length; only what was measured); heard rows behind a `heard N unconfirmed` stamp: genre, mood, bpm / key (a disagreement with the measurement marked amber with the measured value, which stands), vocals, instruments by prominence, sections with times; Listen idle with its price, unpriced (off, the reason), listening, done (model + time, `stand-in` for a DRY read), refused (ErrorLine, verbatim); spark suno-api: the columns are named by source - `measured`, `suno` (SunoColumn, a pulled take only), `gemini` (the heard rows, with Listen in its head) - and disagreements come from `reads.ts` across all three |
| `SunoColumn` (+ `suno/reads.ts`) | new (spark suno-api) | /audio?s=studio, /kit | a pulled take's Suno read as one TakeFacts column under its source word `suno`: bpm / key (a disagreement with another read names that read's value, amber), beats/bar, genre / mood / vocals from the listen answer's json block, `words aligned` tally, the top 3 labels with p, 6 terms, A/B/C sections (a start with no Gemini boundary within 3 s names the nearest), the answer's prose quoted; `processing` / `unavailable` chips; the free `read` press (working, refused verbatim). `reads.ts` compares measured / suno / gemini: 2 % between the two measured tempos, 4 % against a heard one, key by pitch class and mode, section starts within 3 s |
| `SunoPicker` | new (spark suno-api) | /audio?s=studio (in the verdict row), /kit | not connected: one `connect suno` chip linking Suno's sign-in (an <a>); connected: `from suno` opens a popover over the dock - search field (rests 350 ms), one row per song (title, length, date; a song not yet complete disabled with its status chip), `more` for the next page, the pressed row `pulling…`, a refusal verbatim; closes when the pull went |

## Cover (spark track-mirror-studio WP3)

| Kit name | Replaces (v1 / prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `RangePick` (+ `rangepick/rangepick.ts`) | new; the section picker of pipeline/track-mirror's source, over `Wave` | /audio?s=cover, /kit | two handles, each a slider (arrows 0.1 s, shift 1 s) bounded by its partner and the min / max length, value spoken as `m:ss.s`; the span dragged as one, stopped at the song's ends; the song outside the span under a veil; amber playhead; disabled (locked once a job holds the section); a song shorter than the least length leaves only the whole song |

## Song lab (spark yue2-song-lab S2, WP-D: the contest winner "Knockout")

| Kit name | Replaces (v1 / prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `Bracket` (+ `songlab/songlab.ts`) | Knockout `app.js` paintBracket + `.bracket` | /audio?s=songlab, /kit | R16 -> QF -> SF -> final as columns with a caps head, `n of m` tally and an amber `open` chip; one 28 px row per entrant (seed, short name, rights chip); a ghost row for a place nobody holds yet (`winner of R16 1`), a bye, an emptied slot; the glowing match (amber rim, halo and left bar), the selected match (cyan ring); decided marks ✓ won, ▲ upset (lower seed advanced), ✕ neither (both struck), a walked-over entrant lit; the winner's connector lit emerald; the final's `takes the draw` card (waiting, or the champion with its seed and licence); a match is a door only once booked |
| `BlindMatch` (+ `useArms.ts`, `keys.ts`) | Knockout `app.js` paintBooth + armsFor/playArm; `pair/BlindPair` is the pattern, not reused (typed to the Board's packet) | /audio?s=songlab, /kit | blind: two masked arms (letter, play, shared clock, scrub with 5 s ticks, hatch mask with the questions each arm won), flip at the same position, the vs lines in seed order (never arm order); the three forced-choice questions (A / B / neither, the focused one marked), a defect chip row when any answer is neither, send with `n of 3` and `neither · name a defect`; window cutting (play/flip off, cyan chip); revealed: the masks slide up, each arm's take, seed, gate, stages, licence and five score rows (better lit), the winner's arm green, each question's agrees / differs / meters tie / unmeasured against its meter, the outcome line naming the upset, `Next match`; a refused vote verbatim; keys by verb in mode `audio.songlab` (1 / 2 play, F flip, Space, ← → 2 s, A / B / N, ⏎) |
| `DrawTabs` | Knockout `.bhead` draw seg + `.cutfold` | /audio?s=songlab, /kit | the draws on `TabRail` (links; `n open` or `done` tally); the open draw's rule chips; decided `n/m` and upsets tallies; the field door; `cut n` chip opening the fold of cut takes with the reason and rights |
| `Queue` | Knockout `.side` booked next + `#jobs` gpu queue | /audio?s=songlab, /kit | booked next (5 rows: round, `seed name × seed name`, main/post chip; each a door) or `no open match`; the GPU lane's song-lab jobs with state, stage, `n of m` and a progress rail (absent when none) |
| `FieldSheet` | new (S2 W1: the field off the header) | /audio?s=songlab&f=1, /kit | on `sheet/LevelSheet` (fit): takes / past-gate tallies, the reference slot (attached references as chips or `none attached`, Upload reference to POST /audio/songlab/reference, pending, the refusal verbatim); one dense row per take: seed when drawn, name, condition, gate (✓ / ✗ / not scored yet), SongEval, wer, length, rights chip (absent figures are dashes); an empty lab is one line |

## Jump (spark fable-ten, package C)

| Kit name | Replaces (prototype) | Pages | States / variants |
| --- | --- | --- | --- |
| `JumpDialog` | new (no prototype counterpart; v1 had none) | all (studio shell, ⌘K), /kit | a `dialog` layer in the keymap mode `jump`: one `Field` (keyfield `jump`), rows as links (name + kind: section, project, board, runs, ledger; a plain click or ⏎ is routed by the caller, a modified click is the browser's); ⏎ in the field takes the first row (cyan rule while the field has focus), ↓ enters the rows, ↑ from the first returns; a loading source as one `Ghost` row; a failed source verbatim (`ErrorLine`); specimen in flow |
| `KeySheet` | every desk's `Keycaps` strip, gathered | all (studio shell, ⌘/), /kit | a `dialog` layer with no mode: one `CapsHeading` + `Keycaps` legend per mode a press can reach from the screen beneath, innermost first, `studio` last (keymap/help.ts `helpTable`, the dispatcher's own rows and facts); specimen in flow |
