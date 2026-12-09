// DIRECTION A - FILM's sheet. Sizes are container units of the glass; colours are the game's skin variables with a film
// fallback (a night-blue ground and a lamp amber), so the direction can be judged before a game has a skin.

export const FILM_CSS = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
.film { --ink: var(--dark, #07090d); --lamp: var(--accent, #e9b35f); --paper: var(--light, #f3ede2); --serif: var(--display, Georgia, "Times New Roman", serif); --sans: var(--body, system-ui, sans-serif); --bar: 11cqh; --ease: cubic-bezier(.22,1,.36,1);
  position: absolute; inset: 0; container-type: size; overflow: hidden; color: var(--paper); background: var(--ink); font: 400 2.6cqh/1.35 var(--sans) }
.shot { position: absolute; inset: 0; transform: scale(calc(1 + var(--warm) * .07)); transform-origin: 62% 40%; transition: transform 2.4s var(--ease) }
.plate, .paint { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover }
.face { position: absolute; top: 0; right: 6cqw; width: 46cqw; height: 100%; object-fit: cover; object-position: 50% 20%; -webkit-mask-image: linear-gradient(to right, transparent, #000 30%, #000 80%, transparent); mask-image: linear-gradient(to right, transparent, #000 30%, #000 80%, transparent); animation: in .7s var(--ease) both }
.paint { opacity: 0; transition: opacity 2.2s var(--ease) }
.paint[data-in] { opacity: 1 }
.grade { position: absolute; inset: 0; pointer-events: none; transition: background 2.4s var(--ease);
  background: radial-gradient(ellipse at 62% 40%, color-mix(in srgb, var(--lamp) calc(var(--warm) * 26%), transparent), transparent 70%), color-mix(in srgb, #18325a calc((1 - var(--warm)) * 42%), transparent); mix-blend-mode: soft-light }
.bar { position: absolute; left: 0; right: 0; background: var(--ink); transition: height 1.2s var(--ease) }
.top { top: 0; height: var(--bar); display: flex; align-items: center; gap: 2.4cqw; padding: 0 5cqw; font: 500 1.9cqh/1 var(--sans); letter-spacing: .24em; text-transform: uppercase; color: color-mix(in srgb, var(--paper) 62%, transparent) }
.beat { color: var(--lamp) }
.place { margin-left: auto }
.brush { width: 1.2cqh; height: 1.2cqh; border-radius: 50%; background: var(--lamp); animation: breathe 1.6s ease-in-out 12 alternate }
.foot { bottom: 0; min-height: calc(var(--bar) * 2.2); padding: 2.2cqh 5cqw 3cqh }
.sub { position: absolute; left: 10cqw; right: 10cqw; bottom: calc(var(--bar) * 2.2 + 4cqh); display: flex; flex-direction: column; align-items: center; gap: 1cqh; text-align: center; transition: bottom 1.2s var(--ease) }
.her, .you { max-width: 70cqw; font: 400 3.9cqh/1.3 var(--serif); text-wrap: balance; text-shadow: 0 0 2cqh #000, 0 0 .5cqh #000; animation: in .5s var(--ease) both }
.who { display: block; margin-bottom: .5cqh; font: 600 1.8cqh/1 var(--sans); letter-spacing: .24em; text-transform: uppercase; color: var(--lamp) }
.you { font-style: italic; color: color-mix(in srgb, var(--paper) 70%, transparent) }
.wait { width: 6cqh; height: .4cqh; background: linear-gradient(90deg, transparent, var(--lamp), transparent); animation: breathe .9s ease-in-out 8 alternate }
.reply { display: grid; gap: 1.6cqh }
.suggs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2cqw; list-style: none }
.sugg { appearance: none; width: 100%; height: 100%; display: flex; flex-direction: column; gap: .6cqh; padding: 1cqh 0; border: 0; border-top: .2cqh solid color-mix(in srgb, var(--paper) 22%, transparent); background: none; color: var(--paper); font: 400 2.5cqh/1.3 var(--serif); text-align: left; cursor: pointer; transition: border-color .3s, color .3s }
.sugg:hover, .sugg:focus-visible { outline: none; border-top-color: var(--lamp); color: #fff }
.tone { font: 600 1.6cqh/1 var(--sans); letter-spacing: .22em; text-transform: uppercase; color: var(--lamp) }
.sugg:disabled { opacity: .35; cursor: default }
.own { display: flex; gap: 1.2cqw; border-bottom: .2cqh solid color-mix(in srgb, var(--paper) 30%, transparent) }
.own input { flex: 1; min-width: 0; padding: .8cqh 0; border: 0; background: none; color: var(--paper); font: italic 400 2.5cqh/1.3 var(--serif); outline: none }
.own input::placeholder { color: color-mix(in srgb, var(--paper) 40%, transparent) }
.own button { appearance: none; border: 0; background: none; color: var(--lamp); font: 600 2.6cqh/1 var(--sans); cursor: pointer; padding: 0 .6cqw }
.own button:disabled { opacity: .3 }
.film[data-end] { --bar: 30cqh }
.film[data-end] .sub { bottom: calc(var(--bar) + 4cqh) }
.film[data-end] .foot { min-height: var(--bar); display: grid; place-items: center }
.film[data-end="no"] .grade { background: color-mix(in srgb, #18325a 50%, transparent) }
.card { display: grid; justify-items: center; gap: 2.4cqh; animation: in 1.4s .6s var(--ease) both }
.title { font: 400 6cqh/1.05 var(--serif); letter-spacing: .02em; color: var(--paper) }
.film[data-end="yes"] .title { color: var(--lamp) }
.again { appearance: none; border: .2cqh solid color-mix(in srgb, var(--paper) 40%, transparent); background: none; color: var(--paper); padding: 1cqh 2.4cqw; font: 600 1.8cqh/1 var(--sans); letter-spacing: .22em; text-transform: uppercase; cursor: pointer }
.again:hover, .again:focus-visible { outline: none; border-color: var(--lamp); color: var(--lamp) }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }
@keyframes in { from { opacity: 0; transform: translateY(1cqh) } to { opacity: 1; transform: none } }
@keyframes breathe { from { opacity: .25 } to { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .shot, .grade, .bar, .sub, .paint { transition: none } .face, .her, .you, .card, .brush, .wait { animation: none } }
`;
