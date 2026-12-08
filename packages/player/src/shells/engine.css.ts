// WHAT THE ENGINE SAYS FOR ITSELF (spark game-engine WP-B2): questions, what became of an old save, the store's own error, and the
// tools over the story. None of it is in SHELL_TREE, so it stands in a shadow root of its own where no game's sheet comes: a
// question before a save is lost has to read whatever the game looks like. Its colours and faces are still the game's.

export const ENGINE_CSS = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
@keyframes in { from { opacity: 0 } }
@keyframes told { 12%, 70% { opacity: 1 } to { opacity: 0 } }
.engine { position: absolute; inset: 0; pointer-events: none; color: var(--light); font: 400 calc(3.2 * var(--u)) / 1.35 var(--body) }
.engine[data-form=portrait] { font-size: calc(4.2 * var(--u)) }
button { appearance: none; border: 0; font: inherit; color: inherit; background: none; cursor: pointer; pointer-events: auto }
button:focus-visible, .ask button:focus { outline: calc(.5 * var(--u)) solid var(--accent); outline-offset: calc(.4 * var(--u)) }
.over { position: absolute; inset: 0; display: grid; place-items: center; background: color-mix(in srgb, var(--dark) 66%, transparent); pointer-events: auto; animation: in .2s both }
.ask { display: flex; flex-direction: column; gap: 1.1em; width: min(calc(100% - 10cqw), 34em); max-height: 84cqh; overflow: auto; padding: 1.5em; color: var(--page-text); background: var(--page); border: calc(.3 * var(--u)) solid var(--accent) }
.ask div { display: flex; flex-wrap: wrap; gap: .8em }
.ask button { padding: .5em 1.1em; color: var(--plate-text); background: var(--plate); box-shadow: inset 0 0 0 calc(.2 * var(--u)) var(--accent) }
.trouble { position: absolute; left: 5cqw; right: 5cqw; top: 2cqh; margin: auto; width: fit-content; max-width: 90cqw; display: flex; align-items: center; gap: 1em; padding: .5em .9em; font-size: .82em; color: var(--light); background: var(--dark); border: calc(.3 * var(--u)) solid var(--accent); pointer-events: auto }
.engine[data-form=portrait] .trouble { top: 15cqh }
.saved { position: absolute; left: 50%; top: 7cqh; transform: translateX(-50%); padding: .35em 1em; background: var(--dark); animation: told 1.8s both }
.tools { position: absolute; right: 2.4cqw; top: 3cqh; display: flex; gap: calc(.4 * var(--u)); padding: calc(.4 * var(--u)); border-radius: 999px; background: color-mix(in srgb, var(--dark) 78%, transparent); transition: opacity .2s }
.tools[data-at=left] { right: auto; left: 2.4cqw }
.tools[data-at=foot] { top: auto; bottom: 3cqh }
.tools button { display: grid; place-items: center; width: calc(6 * var(--u)); height: calc(6 * var(--u)); border-radius: 999px }
.tools button[aria-pressed=true] { color: var(--dark); background: var(--accent) }
.tools button:disabled { opacity: .4; cursor: default }
.tools svg { width: 54%; height: 54%; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.engine[data-form=portrait] .tools { top: 6.8cqh }
.engine[data-form=portrait] .tools button { width: min(calc(11 * var(--u)), 12.4cqw); height: calc(11 * var(--u)) }
.engine[data-device=tv] .tools:not(:focus-within):not([data-near]), .engine[data-device=desktop] .tools:not(:focus-within):not([data-near]) { opacity: 0 }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
.engine[data-still] * { animation-duration: .001s; transition: none }
.engine[data-still] .saved { animation-duration: 1.8s }
input { display: none }
`;
