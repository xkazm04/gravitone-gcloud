// THE DICE CUE'S LOOK (spark game-mechanics WP-2, idea 4), loaded with the cue. The dice tumble in, land on their faces, and
// the outcome is said under them; then all of it goes. With motion off nothing tumbles: the faces and the outcome stand, and
// fade as a notice does. A pip is a dot on a 3 x 3 grid, so a face is drawn by which cells it lights.

export const DICE_CSS = `
@keyframes d-tumble { 0% { transform: translate(-30cqw, -14cqh) rotate(-540deg) scale(.6); opacity: 0 } 15% { opacity: 1 } 60% { transform: translate(1cqw, .6cqh) rotate(14deg) } 78% { transform: translate(-.4cqw, 0) rotate(-5deg) } to { transform: none } }
@keyframes d-word { from { opacity: 0; transform: translateY(1cqh) } to { opacity: 1; transform: none } }
@keyframes d-gone { 0%, 82% { opacity: 1 } to { opacity: 0 } }
@keyframes d-word-still { from { opacity: 0 } }
.dice { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 3cqh; pointer-events: none; font-family: var(--display, Georgia, serif); animation: d-gone 3.2s ease both }
.dice::before { content: ""; position: absolute; inset: 0; background: radial-gradient(circle, color-mix(in srgb, var(--dark, #000) 55%, transparent) 0, transparent 60%) }
.row { position: relative; display: flex; gap: 3cqh }
.die { width: 13cqh; height: 13cqh; display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); padding: 1.8cqh; border-radius: 2.2cqh; color: var(--dark, #111); background: var(--light, #f4efe4); box-shadow: 0 1.4cqh 3cqh #0008, inset 0 -.8cqh 0 #0002; animation: d-tumble .95s cubic-bezier(.2,.7,.3,1) both }
.die + .die { animation-delay: .08s }
.die i { width: 2.6cqh; height: 2.6cqh; margin: auto; border-radius: 50%; background: currentColor; visibility: hidden }
.die i[data-on] { visibility: visible }
.die[data-n] { display: grid; place-items: center; grid-template: none; font: 600 6cqh/1 var(--display, Georgia, serif) }
.word { position: relative; padding: .2em .9em; font-size: 5cqh; color: var(--dark, #111); background: var(--accent, #e8c46a); animation: d-word .35s .95s ease both }
.word[data-fail] { color: var(--light, #f4efe4); background: var(--dark, #111); box-shadow: inset 0 0 0 .4cqh var(--accent, #e8c46a) }
.dice[data-still] .die { animation: none }
.dice[data-still] .word { animation: d-word-still .3s ease both }
`;
