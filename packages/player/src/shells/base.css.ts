// THE PLAIN SHELL (spark game-engine WP-B2): what a game with no shell of its own wears, whole, and what every game's sheet is
// written over. Its idea is one held frame: the item in hand fills the glass, its words stand large at the foot, and the row
// you steer along runs under them. A pause keeps the line you were on; a preference is named large over its steps.
//
// The words of the item in hand are placed by the frame, not by the item (nothing between them is positioned), so the row can
// scroll and its words stay. Sizes are multiples of --u; --px, --pt and --pb keep a TV's title-safe area and a phone's notch
// and home bar. What is already large, and the pictures of a row, grow with the text size only as far as the glass holds.

export const BASE_CSS = `@layer base {
@keyframes rise { from { opacity: 0; transform: translateY(1.6cqh) } to { opacity: 1; transform: none } }
@keyframes dissolve { from { opacity: 0 } to { opacity: 1 } }
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
img { display: block; border: 0 }
button { appearance: none; border: 0; background: none; color: inherit; font: inherit; letter-spacing: inherit; text-align: left; cursor: pointer }
.shell { --px: 5.4cqw; --pt: 6cqh; --pb: 6cqh; --ease: cubic-bezier(.22,1,.36,1); position: absolute; inset: 0; isolation: isolate; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; padding: var(--pt) 0 var(--pb); color: var(--light); background: var(--dark); font: 400 calc(3.2 * var(--u)) / 1.3 var(--body); user-select: none }
.scene, .deco { position: absolute; z-index: -1; inset: 0; overflow: hidden; pointer-events: none }
.scene img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover }
.scene img:last-child { animation: dissolve .6s var(--ease) both }
.scene::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, color-mix(in srgb, var(--dark) 94%, transparent), color-mix(in srgb, var(--dark) 80%, transparent) 34%, transparent 66%) }
.head { position: absolute; left: var(--px); top: var(--pt); display: flex; align-items: baseline; gap: calc(2 * var(--u)); padding: calc(1 * var(--u)) calc(2 * var(--u)); background: color-mix(in srgb, var(--dark) 78%, transparent) }
.name { font: 500 calc(3.6 * var(--u)) / 1.1 var(--display) }
.count { font-size: calc(2.8 * var(--u)); line-height: 1.1; font-variant-numeric: tabular-nums; color: var(--accent) }
.now { position: relative; margin: 0 var(--px) calc(4 * var(--u)); max-width: 80cqw; display: flex; flex-direction: column; gap: calc(.6 * var(--u)); font-size: calc(3.6 * var(--u)); line-height: 1.35 }
.speaker { font-family: var(--display); font-weight: 600; color: var(--accent) }
.items { position: static; flex: none; display: flex; gap: calc(.8 * var(--u)); list-style: none; padding: calc(.8 * var(--u)) var(--px); overflow: auto hidden; scrollbar-width: none }
.item { flex: none }
.press { display: block; cursor: pointer }
.press:focus { outline: none }
.pic, .here, .lit, .note, .steps { display: none }
.label { display: block; white-space: nowrap; padding: calc(1.5 * var(--u)) calc(2.6 * var(--u)); border-radius: calc(.6 * var(--u)); font-size: calc(3.6 * var(--u)); line-height: 1.2 }
.item[data-in] .label { color: var(--plate-text); background: var(--plate); box-shadow: inset 0 0 0 calc(.3 * var(--u)) var(--accent) }

.shell[data-page="title"] .head { position: relative; left: auto; top: auto; margin: 0 var(--px) calc(9 * var(--u)); padding: 0; background: none }
.shell[data-page="title"] .name { font-size: calc(13 * var(--u)); line-height: 1; text-wrap: balance }
.shell[data-page="title"] .item[data-in] .note { position: absolute; left: var(--px); bottom: calc(var(--pb) + 12 * var(--u)); display: block; line-height: 1.2; color: var(--accent); animation: rise .3s var(--ease) both }
.shell:is([data-page="title"], [data-page="menu"], [data-page="prefs"]) .items { padding-left: calc(var(--px) - 2.6 * var(--u)) }

.shell:is([data-page="load"], [data-page="save"], [data-page="endings"], [data-page="gallery"]) {
  --tall: min(calc(14 * var(--u)), 15cqh);
  & .items { gap: calc(1.6 * var(--u)) }
  & .press { display: grid; align-content: start; width: calc(1.786 * var(--tall)); height: var(--tall); overflow: clip; border-radius: calc(.5 * var(--u)); background: color-mix(in srgb, var(--light) 12%, var(--dark)) }
  & .item[data-in] .press { box-shadow: 0 0 0 calc(.6 * var(--u)) var(--light) }
  & .item[data-blank] .press { background: none; border: calc(.25 * var(--u)) solid color-mix(in srgb, var(--light) 50%, transparent) }
  & .pic, & .words { grid-area: 1 / 1 }
  & .pic { display: block; width: 100%; height: var(--tall); object-fit: cover }
  & .item:not([data-in]) .words > :not(.mark) { display: none }
  & .item:not([data-in]):not(:has(.mark)) .label { display: block; white-space: normal; font-size: calc(2.4 * var(--u)); text-shadow: 0 0 calc(.8 * var(--u)) var(--dark), 0 0 calc(.3 * var(--u)) var(--dark) }
  & .mark { display: inline-block; padding: calc(.5 * var(--u)) calc(1 * var(--u)); font-size: calc(2.4 * var(--u)); line-height: 1.1; background: color-mix(in srgb, var(--dark) 82%, transparent) }
  & .item[data-in]:not([data-blank]) .words { position: absolute; left: var(--px); right: var(--px); bottom: calc(var(--pb) + var(--tall) + 5 * var(--u)); display: flex; flex-flow: row wrap; align-items: baseline; gap: calc(1.2 * var(--u)) calc(3 * var(--u)); animation: rise .3s var(--ease) both }
  & .item[data-in] .mark { order: -2; background: none; padding: 0; font-size: calc(3 * var(--u)); color: var(--accent) }
  & .item[data-in] .note { order: -2; display: block; line-height: 1.2; font-size: calc(3 * var(--u)) }
  & .item[data-in] :is(.note, .label) { text-shadow: 0 0 calc(2 * var(--u)) var(--dark), 0 0 calc(.6 * var(--u)) var(--dark) }
  & .item[data-in] .label { order: -1; flex: 0 0 100%; padding: 0; white-space: normal; font: 500 min(calc(9 * var(--u)), 10cqh) / 1.04 var(--display); color: inherit; background: none; box-shadow: none; text-wrap: balance }
  & .item[data-in] .said { flex: 0 1 100%; max-width: 84cqw; line-height: 1.35 }
  & .fact { font-variant-numeric: tabular-nums }
}
.said .speaker { margin-right: .7em }

.shell[data-page="history"] {
  padding: 0;
  & .scene::after { background: linear-gradient(to right, color-mix(in srgb, var(--dark) 94%, transparent), color-mix(in srgb, var(--dark) 86%, transparent) 46%, transparent 78%) }
  & .items { position: absolute; left: 0; top: 0; bottom: 0; width: 62cqw; flex-direction: column; gap: calc(4 * var(--u)); padding: 44cqh 0 30cqh var(--px); overflow: hidden auto; mask-image: linear-gradient(to bottom, transparent 12%, #000 19%, #000 92%, transparent) }
  & .press { width: 100% }
  & .words { display: flex; flex-direction: column; align-items: flex-start; gap: calc(1.2 * var(--u)); color: color-mix(in srgb, var(--light) 72%, var(--dark)) }
  & .item[data-in] .words { color: var(--light); padding-left: calc(2 * var(--u)); border-left: calc(.5 * var(--u)) solid var(--accent) }
  & .mark { display: none }
  & .label { padding: 0; white-space: normal; font: 500 calc(3.6 * var(--u)) / 1.1 var(--display); color: inherit; background: none; box-shadow: none }
  & .item[data-in] .label { font-size: min(calc(5.4 * var(--u)), 6.4cqh); color: inherit; background: none; box-shadow: none }
  & .said { font-size: min(calc(3.2 * var(--u)), 4.1cqh); line-height: 1.35 }
  & .item:not([data-in]) .speaker { color: inherit }
  & .chose { padding: calc(1 * var(--u)) calc(2 * var(--u)); color: var(--plate-text); background: var(--plate); line-height: 1.25 }
}

.shell[data-page="prefs"] {
  & .now { position: absolute; left: 0; top: calc(var(--pt) + 11 * var(--u)); padding: calc(1.6 * var(--u)) calc(2 * var(--u)); background: color-mix(in srgb, var(--dark) 82%, transparent) }
  & .items { margin-top: calc(22 * var(--u)) }
  & .value { display: none }
  & .item[data-in] .value { position: absolute; left: var(--px); bottom: calc(var(--pb) + 16 * var(--u)); display: block; font: 500 calc(11 * var(--u)) / 1 var(--display) }
  & .item[data-in] .steps { position: absolute; left: var(--px); bottom: calc(var(--pb) + 10 * var(--u)); display: flex; gap: calc(1 * var(--u)) }
  & .step { width: calc(6 * var(--u)); height: calc(4 * var(--u)); cursor: pointer; border-block: calc(1.4 * var(--u)) solid transparent; background: color-mix(in srgb, var(--light) 36%, var(--dark)) padding-box }
  & .step[data-on] { background-color: var(--accent) }
}

.cues { position: absolute; z-index: 3; right: var(--px); top: var(--pt); display: flex; align-items: center; gap: calc(3 * var(--u)); padding: calc(1.2 * var(--u)) calc(2 * var(--u)); border-radius: 999px; background: color-mix(in srgb, var(--dark) 82%, transparent) }
.cues:empty { display: none }
.cues button { display: inline-flex; align-items: center; gap: calc(1.2 * var(--u)); font-size: calc(2.6 * var(--u)); line-height: 1; white-space: nowrap }
.cues i { display: inline-grid; place-items: center; min-width: calc(4.4 * var(--u)); height: calc(4.4 * var(--u)); padding: 0 calc(1.2 * var(--u)); border: calc(.25 * var(--u)) solid currentColor; border-radius: 999px; font-style: normal; font-weight: 600; font-size: calc(2.2 * var(--u)) }
.cues button:focus-visible { outline: calc(.4 * var(--u)) solid var(--accent); outline-offset: calc(.6 * var(--u)); border-radius: 999px }
.shell[data-device="phone"] .cues { left: 3cqw; right: auto; padding: 0 }
.shell[data-device="phone"] .cues button { width: calc(11.5 * var(--u)); height: calc(11.5 * var(--u)); justify-content: center }
.shell[data-device="phone"] .cues span { display: none }
.shell[data-device="phone"] .cues i { width: 100%; height: 100%; border: 0; font-size: calc(9 * var(--u)); font-weight: 400 }

.shell[data-form="portrait"] {
  --px: 5cqw; --pt: 7.4cqh; --pb: 4.6cqh; font-size: calc(3.9 * var(--u));
  & .scene { bottom: 34cqh }
  & .scene::after { background: linear-gradient(to top, var(--dark), color-mix(in srgb, var(--dark) 70%, transparent) 24%, transparent 56%) }
  & .head { left: auto; right: var(--px) }
  & .name, & .count { font-size: calc(4.6 * var(--u)) }
  & .now { font-size: calc(4.2 * var(--u)); max-width: none }
  & .label { font-size: calc(5.2 * var(--u)) }
  &:is([data-page="title"], [data-page="menu"], [data-page="prefs"]) .items { flex-direction: column; gap: 0; overflow: hidden auto }
  &:is([data-page="title"], [data-page="menu"]) .label { padding-block: calc(2.6 * var(--u)) }
  /* A pause of many entries (a game's mechanics add some) scrolls under the heading rather than climbing over it. */
  &[data-page="menu"] { padding-top: calc(var(--pt) + 10 * var(--u)); & .items { flex: 0 1 auto; min-height: 0 } }
  &[data-page="title"] .head { right: auto; margin-bottom: calc(3 * var(--u)) }
  &[data-page="title"] .name { font-size: calc(13 * var(--u)) }
  &[data-page="title"] .words { display: flex; align-items: center; justify-content: space-between; gap: calc(3 * var(--u)) }
  &[data-page="title"] .item .note, &[data-page="title"] .item[data-in] .note { position: static; display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: calc(3.9 * var(--u)); animation: none }
  &[data-page="title"] .press { width: 100% }
  &:is([data-page="load"], [data-page="save"], [data-page="endings"], [data-page="gallery"]) {
    & .items { display: grid; grid-auto-flow: column; grid-template-rows: auto auto; justify-content: start; gap: calc(2 * var(--u)) }
    --tall: min(calc(21 * var(--u)), 23cqw);
    & .press { width: calc(1.81 * var(--tall)) }
    & .mark { font-size: calc(3.4 * var(--u)) }
    & .item[data-in] .mark, & .item[data-in] .note { font-size: calc(3.9 * var(--u)) }
    & .item[data-in]:not([data-blank]) .words { bottom: calc(var(--pb) + 2 * var(--tall) + 8 * var(--u)) }
    & .item[data-in] .label { font-size: min(calc(9 * var(--u)), 10.5cqw) }
  }
  &[data-page="history"] {
    & .scene::after { background: linear-gradient(to top, var(--dark), color-mix(in srgb, var(--dark) 60%, transparent) 40%, transparent 80%) }
    & .items { top: 24cqh; width: 100%; padding: 16cqh var(--px) 12cqh }
    & .said { font-size: min(calc(3.9 * var(--u)), 5.6cqw) }
    & .label { font-size: calc(4.6 * var(--u)) }
    & .item[data-in] .label { font-size: min(calc(6.6 * var(--u)), 7.8cqw) }
  }
  &[data-page="prefs"] {
    & .scene::after { background: linear-gradient(to top, var(--dark), color-mix(in srgb, var(--dark) 84%, transparent) 52%, transparent) }
    & .now { top: calc(var(--pt) + 13 * var(--u)); margin: 0 var(--px) }
    & .items { margin-top: 0; max-height: min(64cqh, calc(88cqh - 46 * var(--u))) }
    & .press { width: 100% }
    & .words { display: flex; align-items: center; justify-content: space-between }
    & .label { font-size: calc(4.4 * var(--u)); padding-block: calc(2 * var(--u)) }
    & .value, & .item[data-in] .value { position: static; display: block; font: 400 calc(4.4 * var(--u)) / 1.2 var(--body); color: var(--accent) }
    & .item[data-in] .steps { position: static; padding: calc(1 * var(--u)) calc(2.6 * var(--u)) calc(2 * var(--u)) }
    & .step { flex: 1; width: auto; height: calc(8 * var(--u)); border-block-width: calc(3.2 * var(--u)) }
  }
}
}`;
