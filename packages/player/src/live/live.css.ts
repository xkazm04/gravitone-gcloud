// THE LIVE BOX'S SHEET (spark game-mechanics WP-6). Like the engine's own layer (../shells/engine.css.ts) it stands in a
// shadow root no game sheet reaches, so a talk reads whatever the game looks like; its colours and faces are still the
// game's, through the skin's variables. The picture stays in view above it: the box takes the foot of the glass only.

export const LIVE_CSS = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
.live { --uu: var(--u, 1cqh); position: absolute; left: 4cqw; right: 4cqw; bottom: 4cqh; display: grid; grid-template-columns: auto 1fr; gap: calc(1.6 * var(--uu)) calc(2.4 * var(--uu)); padding: calc(2 * var(--uu)) calc(2.6 * var(--uu)); color: var(--page-text, #f4efe6); background: color-mix(in srgb, var(--page, #14110e) 92%, transparent); border: calc(.3 * var(--uu)) solid var(--accent, #e0b04a); font: 400 calc(3 * var(--uu)) / 1.35 var(--body, system-ui, sans-serif); pointer-events: auto }
.live[data-form=portrait] { left: 3cqw; right: 3cqw; grid-template-columns: 1fr; font-size: calc(4 * var(--uu)) }
.face { grid-row: span 2; width: calc(18 * var(--uu)); aspect-ratio: 3 / 4; object-fit: cover; background: var(--dark, #000); border: calc(.2 * var(--uu)) solid var(--accent, #e0b04a) }
.live[data-form=portrait] .face { grid-row: auto; width: calc(22 * var(--uu)) }
.said { display: flex; flex-direction: column; gap: calc(.6 * var(--uu)); min-height: calc(10 * var(--uu)) }
.who { display: flex; align-items: baseline; justify-content: space-between; gap: 1em; font-family: var(--display, inherit); font-weight: 600; color: var(--accent, #e0b04a) }
.left { font-family: var(--body, inherit); font-weight: 400; font-variant-numeric: tabular-nums; color: var(--page-text, #f4efe6) }
.say { font-size: 1.12em; max-height: 30cqh; overflow: auto }
.say[aria-busy=true] { opacity: .75 }
.talk { display: flex; flex-direction: column; gap: calc(1 * var(--uu)) }
form { display: flex; gap: calc(1 * var(--uu)) }
input { flex: 1; min-width: 0; padding: .45em .7em; font: inherit; color: var(--page-text, #f4efe6); background: color-mix(in srgb, var(--dark, #000) 70%, transparent); border: calc(.2 * var(--uu)) solid var(--accent, #e0b04a); border-radius: calc(.4 * var(--uu)) }
.row { display: flex; flex-wrap: wrap; gap: calc(.8 * var(--uu)) }
button { appearance: none; border: 0; font: inherit; color: var(--plate-text, #14110e); background: var(--plate, #e0b04a); padding: .4em 1em; border-radius: calc(.4 * var(--uu)); cursor: pointer }
button.soft { color: var(--page-text, #f4efe6); background: transparent; box-shadow: inset 0 0 0 calc(.2 * var(--uu)) var(--accent, #e0b04a) }
button:disabled { opacity: .5; cursor: default }
button:focus-visible, input:focus-visible { outline: calc(.5 * var(--uu)) solid var(--accent, #e0b04a); outline-offset: calc(.3 * var(--uu)) }
`;
