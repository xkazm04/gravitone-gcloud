// THE FLOWCHART PAGE'S OWN SHEET (spark game-mechanics WP-3): the map drawn in the HUD's colours and faces (--light, --dark,
// --accent, --plate, --plate-text, --display, --body, --u, set by ../skin.ts on whatever holds the page). Its classes are its
// own, none of SHELL_TREE's, so a game's sheet written for the other pages cannot take it apart; it is a layer of its own,
// so a sheet that does name these classes still has the last word.
//
// A seen screen is a filled cell in the accent; an unseen one keeps its outline at a mix that still holds 3:1 on the dark
// ground (a shape too faint to see is a hole, not a secret). An ending is a diamond. The node in hand rings in --light.

const U = "var(--u, 1cqh)";
const LIGHT = "var(--light, #f2efe6)";
const DARK = "var(--dark, #0d1014)";
const ACCENT = "var(--accent, #d9a441)";

export const FLOW_CSS = `@layer flow {
.flow { --cell: calc(4.4 * ${U}); --node: calc(3.2 * ${U}); position: absolute; inset: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto auto; gap: calc(1.6 * ${U}); padding: 6cqh 5.4cqw; overflow: hidden; color: ${LIGHT}; background: ${DARK}; font: 400 calc(3 * ${U}) / 1.3 var(--body, system-ui, sans-serif); user-select: none }
.flow-head { display: flex; align-items: baseline; gap: calc(2.4 * ${U}) }
.flow-name { font: 500 calc(4.2 * ${U}) / 1.1 var(--display, Georgia, serif) }
.flow-count { font-size: calc(2.8 * ${U}); font-variant-numeric: tabular-nums; color: ${ACCENT} }
.flow-ends { color: ${LIGHT} }
.roam { position: relative; overflow: auto; scrollbar-width: thin; scrollbar-color: ${ACCENT} transparent; overscroll-behavior: contain }
.map { position: relative; width: calc(var(--w) * var(--cell)); height: calc(var(--h) * var(--cell)); margin: 0 auto }
.edges { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none }
.edges path { fill: none; stroke: ${ACCENT}; stroke-width: .07; stroke-linecap: round; opacity: .7 }
.edges path[data-new] { stroke: ${LIGHT}; stroke-dasharray: .16 .14; opacity: .6 }
.act { position: absolute; left: 0; right: 0; top: calc(var(--y) * var(--cell)); height: calc(var(--h) * var(--cell)); border-top: calc(.2 * ${U}) solid color-mix(in srgb, ${LIGHT} 40%, transparent) }
.act-name { position: absolute; left: 0; top: calc(.3 * var(--cell)); font: 600 calc(2.8 * ${U}) / 1 var(--display, Georgia, serif); color: ${ACCENT} }
.act-count { margin-left: .8em; font: 400 calc(2.2 * ${U}) / 1 var(--body, system-ui, sans-serif); color: ${LIGHT}; font-variant-numeric: tabular-nums }
.place { position: absolute; left: calc(var(--x) * var(--cell)); top: calc(var(--y) * var(--cell)); width: calc(var(--w) * var(--cell)); height: calc(var(--h) * var(--cell)) }
.place-name { position: absolute; left: 0; right: calc(.3 * var(--cell)); top: 0; height: var(--cell); display: flex; align-items: flex-end; padding-bottom: calc(.25 * var(--cell)); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: calc(1.8 * ${U}); line-height: 1.1; color: ${LIGHT} }
.place:not([data-lit]) .place-name::before { content: ""; width: 60%; height: calc(.5 * ${U}); border-radius: 1em; background: color-mix(in srgb, ${LIGHT} 45%, transparent) }
.node { position: absolute; left: calc(var(--x) * var(--cell)); top: calc(var(--y) * var(--cell)); width: var(--cell); height: var(--cell); display: grid; place-items: center; appearance: none; border: 0; background: none; padding: 0; cursor: pointer }
.node::before { content: ""; width: var(--node); height: var(--node); border-radius: calc(.5 * ${U}); box-sizing: border-box; border: calc(.25 * ${U}) solid color-mix(in srgb, ${LIGHT} 58%, ${DARK}); background: ${DARK}; transition: transform .15s ease }
.node[data-lit]::before { border-color: ${ACCENT}; background: ${ACCENT} }
.node[data-ending]::before { transform: rotate(45deg) scale(.86) }
.node[data-ending][data-met]::before { box-shadow: 0 0 0 calc(.35 * ${U}) ${DARK}, 0 0 0 calc(.6 * ${U}) ${LIGHT} }
.node:focus { outline: none }
.node[data-in]::before { box-shadow: 0 0 0 calc(.35 * ${U}) ${DARK}, 0 0 0 calc(.75 * ${U}) ${LIGHT}; transform: scale(1.18) }
.node[data-in][data-ending]::before { transform: rotate(45deg) scale(1.02) }
.node-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
.held { display: flex; flex-flow: row wrap; align-items: baseline; gap: calc(.8 * ${U}) calc(2.4 * ${U}); min-height: calc(8 * ${U}) }
.held-mark, .held-note { font-size: calc(2.6 * ${U}); color: ${ACCENT} }
.held-label { flex: 0 0 100%; order: 2; font: 500 calc(4.6 * ${U}) / 1.1 var(--display, Georgia, serif); text-wrap: balance }
.held[data-dark] .held-label { color: color-mix(in srgb, ${LIGHT} 72%, ${DARK}) }
.flow-cues { display: flex; gap: calc(1.6 * ${U}) }
.flow-cues button { appearance: none; border: 0; font: inherit; cursor: pointer; padding: calc(1.1 * ${U}) calc(2.4 * ${U}); border-radius: calc(.6 * ${U}); color: var(--plate-text, #0d1014); background: var(--plate, #f2efe6) }
.flow[data-still] .node::before { transition: none }
}`;
