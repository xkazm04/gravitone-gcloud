// THE HUD'S LOOK (spark game-mechanics WP-2): counters on the pause menu, the notices of a move, the trust page. None of it is
// in SHELL_TREE, so like the engine's layer (../shells/engine.css.ts) it stands in a shadow root of its own where no game's
// sheet comes; its colours and faces are still the game's (the skin's custom properties), and its lengths are --u, so it
// reads alike on a TV and in a thumbnail and grows with the player's text size.

export const HUD_CSS = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
@keyframes in { from { opacity: 0 } }
@keyframes told { 8%, 82% { opacity: 1; transform: none } to { opacity: 0 } }
@keyframes told-still { 8%, 82% { opacity: 1 } to { opacity: 0 } }
.hud { position: absolute; inset: 0; pointer-events: none; color: var(--light); font: 400 calc(3 * var(--u)) / 1.3 var(--body) }
.hud[data-form=portrait] { font-size: calc(5.2 * var(--u)) }
button { appearance: none; border: 0; font: inherit; color: inherit; background: none; cursor: pointer; pointer-events: auto }
button:focus-visible { outline: calc(.5 * var(--u)) solid var(--accent); outline-offset: calc(.4 * var(--u)) }
ul { list-style: none }

.lamps { display: inline-flex; gap: .16em; align-items: center }
.lamps i { width: .62em; height: .62em; border-radius: 50%; border: .1em solid var(--accent); background: transparent }
.lamps i[data-on] { background: var(--accent); box-shadow: 0 0 calc(1.2 * var(--u)) color-mix(in srgb, var(--accent) 70%, transparent) }

.notices { position: absolute; left: 0; right: 0; top: 12cqh; display: flex; flex-direction: column; align-items: center; gap: calc(.8 * var(--u)) }
.notices li { padding: .3em .9em; color: var(--light); background: color-mix(in srgb, var(--dark) 86%, transparent); border-left: calc(.5 * var(--u)) solid var(--accent); font-family: var(--display); opacity: 0; transform: translateY(-1cqh); animation: told 3.4s ease both }
.notices li:nth-child(2) { animation-delay: .25s }
.notices li:nth-child(3) { animation-delay: .5s }
.hud[data-form=portrait] .notices { top: 16cqh }
.hud[data-still] .notices li { transform: none; animation-name: told-still }

.counters { position: absolute; right: 3cqw; top: 4cqh; display: grid; grid-template-columns: auto auto; align-items: center; gap: calc(1 * var(--u)) calc(2.4 * var(--u)); padding: calc(1.6 * var(--u)) calc(2.2 * var(--u)); color: var(--page-text); background: color-mix(in srgb, var(--page) 90%, transparent); border-bottom: calc(.3 * var(--u)) solid var(--accent); animation: in .3s both }
.counters li { display: contents }
.counters .label { font-family: var(--display); font-size: .9em; text-align: right }
.counters b { font: 600 1.15em/1 var(--display); color: var(--accent) }
.hud[data-form=portrait] .counters { left: 4cqw; right: 4cqw; top: 6cqh; display: flex; flex-wrap: wrap; justify-content: center; gap: calc(.6 * var(--u)) calc(3 * var(--u)); padding: calc(1 * var(--u)) calc(1.6 * var(--u)); font-size: calc(4.4 * var(--u)) }
.hud[data-form=portrait] .counters li { display: inline-flex; align-items: center; gap: calc(1 * var(--u)) }
.hud[data-form=portrait] .faces { grid-template-columns: 1fr 1fr }

.sheet { position: absolute; inset: 0; display: flex; flex-direction: column; gap: calc(3 * var(--u)); padding: 6cqh 6cqw; color: var(--page-text); background: var(--page); pointer-events: auto; animation: in .25s both }
.sheet h1 { font: 400 calc(6 * var(--u)) / 1.1 var(--display) }
.faces { flex: 1; min-height: 0; overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(calc(26 * var(--u)), 1fr)); gap: calc(3 * var(--u)); align-content: start }
.face { display: flex; flex-direction: column; align-items: center; gap: calc(1.2 * var(--u)); padding: calc(1.6 * var(--u)); background: color-mix(in srgb, var(--plate) 55%, transparent); border-bottom: calc(.3 * var(--u)) solid var(--accent) }
.face img, .face .nobody { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; object-position: top; background: var(--dark) }
.face .name { font: 400 1.1em/1.1 var(--display) }
.sheet .back { align-self: flex-start; display: inline-flex; gap: .6em; align-items: center; padding: .45em 1.1em; color: var(--plate-text); background: var(--plate); box-shadow: inset 0 0 0 calc(.2 * var(--u)) var(--accent) }
.sheet .back i { font-style: normal; opacity: .8 }

.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
`;
