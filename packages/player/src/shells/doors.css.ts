// DOORS (spark game-engine; the owner's pick of the three shell prototypes, 2026-12-08), as one sheet over the tree: the glass is
// cut into tall slices of the game's own pictures, side by side, and the one in hand opens. The title is six doors; a pause cuts
// the picture you were in; saves and the walk behind you are rows of doors, each a moment; an ending not met is a door that
// is shut, with the light of the room behind it along the sill. A preference is how far its slice of the picture is lit. On a
// phone the slices lie down.
//
// On the two pages that cut ONE picture (menu, prefs) a slice is placed by arithmetic - its share of the glass from --n, its
// start from --i and --off - and the whole picture is laid behind it at minus that start, so the cut never moves the picture.
// What is already large, and what a slice must hold, grows with the text size only as far as there is room (the min() sizes).
// A menu's names are held to their slice's share too: a game's mechanics add entries (Trust, Routes), and a longest name of
// about eleven capitals ("Preferences") must still fit the narrower slices of eight. The preferences never shrink a slice
// past --least (a word of a label across, and the 44 px touch floor on a phone): past that many rows the rail scrolls, and
// the player keeps the one in hand in view.
// It is held to the same door as a generated sheet (@gt/domain/gameShell.css) and the same check (pipeline/game-shell.mts).

export const DOORS = { id: "doors", name: "Doors", idea: "The glass is cut into slices of the game's own pictures; the one in hand opens." } as const;

export const DOORS_CSS = `@keyframes part { from { opacity: 0; transform: translateY(3cqh) } to { opacity: 1; transform: none } }
@keyframes enter { from { opacity: 0 } to { opacity: 1 } }
.shell { --x: 5.4cqw; --t: 6cqh; --b: 6cqh; --gap: .5cqw; --v: var(--u); --swing: .6s cubic-bezier(.22,1,.36,1); --wide: 1.9; --col: 1cqw; --row: 1cqh; display: block; padding: 0; background: var(--dark) }
.scene, .now, .count { display: none }
.shell .items { position: absolute; inset: 0; display: flex; flex-direction: row; gap: var(--gap); width: auto; max-height: none; margin: 0; padding: 0; overflow: auto hidden; mask-image: none }
.item { position: relative; flex: 1 0 5.6cqw; overflow: hidden; background: var(--plate); transition: flex var(--swing); animation: enter var(--swing) both }
.item[data-in] { flex: 16 0 66cqw }
.press { position: absolute; inset: 0; width: 100%; height: 100%; overflow: hidden; border: 0; border-radius: 0; background: none; box-shadow: none }
.shell .item[data-in] .press { box-shadow: none }
.pic { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover }
.press::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(to top, color-mix(in srgb, var(--dark) 92%, transparent), color-mix(in srgb, var(--dark) 44%, transparent) 46%, color-mix(in srgb, var(--dark) 34%, transparent)) }
.item[data-in] .press::after { background: linear-gradient(to top, color-mix(in srgb, var(--dark) 95%, transparent), color-mix(in srgb, var(--dark) 74%, transparent) 30%, transparent 62%) }
.item[data-in]::after { content: ""; position: absolute; z-index: 2; inset: 0; pointer-events: none; border: calc(.4 * var(--v)) solid var(--accent) }
.item[data-blank] .press::after { background: linear-gradient(to top, var(--accent), color-mix(in srgb, var(--accent) 22%, var(--plate)) 2%, var(--plate) 16%, color-mix(in srgb, var(--plate) 70%, var(--dark))) }
.item[data-blank][data-in] { flex: 2 0 14cqw }

/* The words: shut, a spine; open, set at the foot of the door. */
.shell .item .words { position: absolute; z-index: 1; inset: 0; display: block; margin: 0; padding: 0; border: 0; color: var(--light) }
.shell .item .words > * { display: none; padding: 0; color: inherit; background: none; box-shadow: none }
.shell .item .mark { position: absolute; left: 0; right: 0; bottom: var(--b); text-align: center; font-size: min(calc(2.8 * var(--v)), 1.9cqw); line-height: 1 }
.shell .item .label { position: absolute; left: 50%; bottom: calc(var(--b) + 5.4 * var(--v)); display: block; max-height: 70cqh; overflow: hidden; border-radius: 0; font: 400 calc(3.2 * var(--v)) / 1.1 var(--display); white-space: nowrap; writing-mode: vertical-rl; transform: translateX(-50%) rotate(180deg) }
.shell:is([data-page="load"], [data-page="save"]) .item .mark { display: block }
.shell .item[data-in]:not([data-blank]) .words { display: flex; flex-flow: row wrap; align-content: flex-end; gap: calc(1.6 * var(--v)) calc(4 * var(--v)); padding: var(--t) 0 var(--b) var(--x); animation: part var(--swing) both }
.shell .item[data-in] .words > * { flex: 0 0 auto; width: 54cqw }
.shell .item[data-in] .label { order: 0; position: static; max-height: none; overflow: visible; font-size: min(calc(7.4 * var(--v)), 8.8cqh); line-height: 1.04; white-space: normal; text-shadow: 0 0 calc(2 * var(--v)) var(--dark), 0 0 calc(.6 * var(--v)) var(--dark); text-wrap: balance; writing-mode: horizontal-tb; transform: none }
.shell .item[data-in] .note { order: -1; display: block; font-size: calc(3.2 * var(--v)); line-height: 1.2; text-shadow: 0 0 calc(1.2 * var(--v)) var(--dark), 0 0 calc(.4 * var(--v)) var(--dark) }
.shell .item[data-in] .said { display: block; max-width: none; font-size: calc(3.2 * var(--v)); line-height: 1.36 }
.shell .said .speaker { margin-right: .6em; color: var(--accent) }
.shell .item[data-in] .fact { display: block; width: auto; font-size: calc(3 * var(--v)); line-height: 1.1; color: var(--accent) }
.shell .item[data-in] .mark { left: var(--x); right: auto; top: var(--t); bottom: auto; width: auto; padding: calc(1.2 * var(--v)) calc(2 * var(--v)); font-size: calc(3.6 * var(--v)); background: color-mix(in srgb, var(--dark) 78%, transparent) }
.shell .item[data-in][data-blank] .mark { left: 0; right: 0; top: auto; bottom: var(--b); padding: 0; background: none }
.shell[data-page="history"] .item[data-in] .note { display: none }
.shell[data-page="history"] .item[data-in] .press::after { background: linear-gradient(to top, color-mix(in srgb, var(--dark) 95%, transparent), color-mix(in srgb, var(--dark) 80%, transparent) 44%, transparent 86%) }
.shell[data-page="history"] .item[data-in] .said { font-size: min(calc(3.2 * var(--v)), 4.1cqh) }
.shell .item[data-in] .chose { display: block; width: auto; max-width: 54cqw; padding: calc(1 * var(--v)) calc(2 * var(--v)); border-radius: calc(.5 * var(--v)); font-size: calc(3 * var(--v)); line-height: 1.25; color: var(--plate-text); background: var(--plate); box-shadow: inset 0 0 0 calc(.25 * var(--v)) var(--accent) }

.head { display: none }
.cues { right: var(--x); top: var(--t) }

.shell[data-page="title"] {
  & .head { position: absolute; z-index: 2; inset: 0 0 auto; display: block; margin: 0; padding: var(--t) var(--x) 12cqh; pointer-events: none; background: linear-gradient(to bottom, color-mix(in srgb, var(--dark) 88%, transparent), color-mix(in srgb, var(--dark) 62%, transparent) 50%, transparent) }
  & .name { font-size: calc(12.5 * var(--v)); text-wrap: wrap }
  & .item { flex: 1 1 0 }
  & .item[data-in] { flex: 7.5 1 0 }
}
/* A menu's words stand on their foot, the name over its note. */
.shell:is([data-page="title"], [data-page="menu"]) {
  & .item .words, & .item[data-in]:not([data-blank]) .words { inset: auto 0 var(--b); display: flex; flex-flow: column; align-items: center; gap: calc(1.4 * var(--v)); padding: 0 }
  & .item .words > *, & .item[data-in] .words > * { width: auto }
  & .item .label { position: static; max-height: none; overflow: visible; font-size: calc(4.4 * var(--v)); line-height: 1.1; white-space: nowrap; transform: rotate(180deg) }
  & .item[data-in] .label { font-size: calc(9 * var(--v)); transform: none }
  & .item[data-in] .note { order: 0; position: static; animation: none; color: var(--accent); text-shadow: none }
  & .item[data-in]:not([data-blank]) .words { align-items: flex-start; padding-left: var(--x) }
}

/* One picture, cut. Twelve preferences share its width, so their words grow with the text size only as far as a slice holds. */
.shell:is([data-page="menu"], [data-page="prefs"]) {
  & .items { display: block; overflow: hidden }
  & .item { --share: calc(100 / (var(--n) - 1 + var(--wide))); --from: calc(var(--share) * (var(--i) + (var(--wide) - 1) * clamp(0, var(--off), 1))); --size: var(--share); position: absolute; top: 0; bottom: 0; left: calc(var(--from) * var(--col)); width: calc(var(--size) * var(--col) - var(--gap)); background: none; animation: none; transition: left var(--swing), width var(--swing) }
  & .item[data-in] { --size: calc(var(--wide) * var(--share)) }
  & .pic { display: none }
  & .here, & .lit { position: absolute; top: 0; left: calc(var(--from) * -1 * var(--col)); display: block; width: calc(100 * var(--col)); max-width: none; height: 100cqh; object-fit: cover; transition: left var(--swing), clip-path .3s cubic-bezier(.22,1,.36,1) }
}
.shell[data-page="menu"] {
  & .press::after { background: linear-gradient(to top, color-mix(in srgb, var(--dark) 92%, transparent), color-mix(in srgb, var(--dark) 56%, transparent) 40%) }
  & .item[data-in] .press::after { background: linear-gradient(to top, color-mix(in srgb, var(--dark) 90%, transparent), transparent 42%) }
  & .item .words, & .item[data-in]:not([data-blank]) .words { align-items: flex-start; padding: 0 1.4cqw; animation: none }
  & .item:first-child .words, & .item[data-in]:first-child:not([data-blank]) .words { padding-left: var(--x) }
  & .item .label { font-size: min(calc(3.3 * var(--v)), 1.88cqw, calc(var(--share) * .115cqw)); writing-mode: horizontal-tb; transform: none }
  & .item[data-in] .label { font-size: min(calc(5.4 * var(--v)), 3.7cqw, calc(var(--share) * .22cqw)) }
}
.shell[data-page="prefs"] {
  --wide: 1.5; --col: .914cqw; --least: 9.5;
  & .item { --lid: calc((1 - var(--level)) * 57% + 17%); --share: max(calc(100 / (var(--n) - 1 + var(--wide))), var(--least)) }
  & .items { left: 4.3cqw; overflow: auto hidden; scrollbar-width: none }
  & .here, & .lit { width: max(calc(100 * var(--col)), calc(var(--share) * (var(--n) - 1 + var(--wide)) * var(--col))) }
  & .press::after, & .item[data-in] .press::after { background: none }
  & .here { filter: brightness(.26) saturate(.4) }
  & .lit { clip-path: inset(var(--lid) 0 0 0) }
  & .item[data-none] .lit { visibility: hidden }
  & .item .words, & .item[data-in]:not([data-blank]) .words { display: block; padding: 0; animation: none }
  & .item .value, & .item[data-in] .value { position: absolute; left: 0; right: 0; top: var(--lid); bottom: auto; display: block; width: auto; padding: calc(1 * var(--v)) .3cqw; border-top: calc(.5 * var(--v)) solid var(--accent); font: 400 min(calc(2.6 * var(--v)), 1.5cqw) / 1.1 var(--body); background: linear-gradient(to bottom, color-mix(in srgb, var(--dark) 90%, transparent), color-mix(in srgb, var(--dark) 40%, transparent)); transition: top .3s cubic-bezier(.22,1,.36,1) }
  & .item[data-in] .value { font-size: min(calc(4.2 * var(--v)), 2.4cqw) }
  & .item .label, & .item[data-in] .label { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: flex-end; width: auto; min-height: 14cqh; max-height: none; padding: 4cqh .3cqw var(--b); font: 400 min(calc(2.5 * var(--v)), 1.5cqw) / 1.1 var(--body); white-space: normal; text-wrap: wrap; writing-mode: horizontal-tb; transform: none; background: linear-gradient(to top, var(--dark) 40%, transparent) }
  & .item[data-in] .label { font-size: min(calc(3.2 * var(--v)), 2.1cqw) }
  & .item .steps, & .item[data-in] .steps { position: absolute; z-index: 2; inset: 12% 0 18%; display: flex; flex-direction: column-reverse; gap: 0; padding: 0 }
  & .step, & .step[data-on] { flex: 1; width: auto; height: auto; border: 0; background: none }
}

/* On a phone the slices lie down. */
.shell[data-form="portrait"] {
  --x: 5cqw; --t: 7.4cqh; --b: 4.6cqh; --gap: .5cqh; --v: calc(1.2 * var(--u));
  & .items { flex-direction: column; overflow: hidden auto }
  & .item { flex: 1 0 9cqh }
  & .item[data-in] { flex: 1 0 max(46cqh, calc(84 * var(--v))) }
  & .item[data-blank][data-in] { flex: 1 0 12cqh }
  & .item .mark, & .item[data-in][data-blank] .mark { left: var(--x); right: auto; top: 50%; bottom: auto; transform: translateY(-50%); font-size: min(calc(4.6 * var(--v)), 5.6cqw) }
  & .item[data-in]:not([data-blank]) .mark { left: auto; right: var(--x); top: calc(3 * var(--v)); transform: none; font-size: calc(4 * var(--v)) }
  & .item:not([data-in]) .label { left: calc(var(--x) + 19cqw); right: var(--x); top: 50%; bottom: auto; font-size: calc(3.9 * var(--v)); text-overflow: ellipsis; writing-mode: horizontal-tb; transform: translateY(-50%) }
  & .item[data-in]:not([data-blank]) .words { padding: 0 var(--x) calc(3 * var(--v)) }
  & .item[data-in] .words > :is(.label, .note, .said) { width: 100% }
  & .item[data-in] .label { font-size: min(calc(7 * var(--v)), 10cqw) }
  & .item[data-in] .note { font-size: calc(3.6 * var(--v)) }
  & .item[data-in] .said { font-size: calc(3.7 * var(--v)) }
  & .item[data-in] .fact { font-size: calc(3.5 * var(--v)) }
  & .item[data-in] .chose { max-width: none }
  &[data-page="history"] .item[data-in] { flex-basis: max(46cqh, calc(98 * var(--v))) }
  &[data-page="history"] .item[data-in] .said { font-size: min(calc(3.7 * var(--v)), 5.4cqw) }
  & .cues { left: 3cqw; right: auto }

  &[data-page="title"] {
    & .item { flex: 1 1 0 }
    & .item:first-child { flex: 3.4 1 0 }
    & .item[data-in] { flex: 4.4 1 0 }
    & .head { padding-bottom: 6cqh }
    & .name { font-size: min(calc(10 * var(--v)), 12cqw) }
    & .item:last-child .words { bottom: 2cqh }
  }
  &:is([data-page="title"], [data-page="menu"]) {
    & .item .words, & .item[data-in]:not([data-blank]) .words { bottom: 0; align-items: flex-start; padding: 0 var(--x) calc(2.6 * var(--v)) }
    & .item .label { position: static; font-size: calc(5 * var(--v)); writing-mode: horizontal-tb; transform: none }
    & .item[data-in] .words > :is(.label, .note) { width: auto }
  }
  &[data-page="title"] .item[data-in] .label { font-size: calc(8 * var(--v)) }
  &[data-page="menu"] .item[data-in] .label { font-size: calc(7 * var(--v)) }
  &:is([data-page="menu"], [data-page="prefs"]) {
    & .item { top: calc(var(--from) * var(--row)); bottom: auto; left: 0; width: 100%; height: calc(var(--size) * var(--row) - var(--gap)); transition: top var(--swing), height var(--swing) }
    & .here, & .lit { top: calc(var(--from) * -1 * var(--row)); left: 0; width: 100%; height: calc(100 * var(--row)); transition: top var(--swing), clip-path .3s cubic-bezier(.22,1,.36,1) }
  }
  &[data-page="prefs"] {
    --row: .83cqh; --col: 1cqw; --least: 7;
    & .items { top: 14cqh; left: 0; max-height: none; overflow: hidden auto }
    & .here, & .lit { height: max(calc(100 * var(--row)), calc(var(--share) * (var(--n) - 1 + var(--wide)) * var(--row))) }
    & .press::after, & .item[data-in] .press::after { background: linear-gradient(to right, color-mix(in srgb, var(--dark) 84%, transparent) 20%, transparent 62%, color-mix(in srgb, var(--dark) 80%, transparent) 86%) }
    & .lit { clip-path: inset(0 calc((1 - var(--level)) * 100%) 0 0) }
    & .item .value, & .item[data-in] .value { left: auto; right: var(--x); top: 50%; padding: 0; border: 0; background: none; font-size: calc(4 * var(--v)); transform: translateY(-50%) }
    & .item:not([data-in]) .label, & .item[data-in] .label { left: 0; right: auto; top: 0; bottom: 0; min-height: 0; align-items: center; padding: 0 var(--x); font-size: calc(4 * var(--v)); background: none; transform: none }
    & .item .steps, & .item[data-in] .steps { inset: 0; flex-direction: row }
  }
}`;
