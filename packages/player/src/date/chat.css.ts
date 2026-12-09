// THE DATE SCENE'S SHEET (spark dating-sim WP-D; S1's direction B, round 2): the picture on the left, a glass column on the
// right. Skin variables with fallbacks; the game's colours reach it through ../shell/skin.ts.

export const CHAT_CSS = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
.chat { --ink: var(--dark, #0d0f14); --lamp: var(--accent, #e9b35f); --paper: var(--light, #f2eee8); --sans: var(--body, system-ui, sans-serif); --ease: cubic-bezier(.22,1,.36,1);
  position: absolute; inset: 0; container-type: size; display: grid; grid-template-columns: 1fr 38cqw; color: var(--paper); background: var(--ink); font: 400 2.5cqh/1.4 var(--sans) }
.pic { position: relative; overflow: hidden }
.chat[data-form="portrait"] { grid-template-columns: 1fr; grid-template-rows: 34cqh 1fr; font-size: 1.9cqh }
.chat[data-form="portrait"] .big { width: 60cqw }
.chat[data-form="portrait"] .col { border-left: 0 }
.shot { position: absolute; inset: 0; transform: scale(calc(1 + var(--warm) * .07)); transform-origin: 66% 40%; transition: transform 2.4s var(--ease) }
.plate, .paint { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover }
.big { position: absolute; top: 0; right: 2cqw; width: 34cqw; height: 100%; object-fit: cover; object-position: 50% 18%; -webkit-mask-image: linear-gradient(to right, transparent, #000 28%, #000 82%, transparent); mask-image: linear-gradient(to right, transparent, #000 28%, #000 82%, transparent); animation: fade .7s var(--ease) both; transition: opacity 1.6s var(--ease) }
.big[data-out] { opacity: 0 }
.grade { position: absolute; inset: 0; pointer-events: none; mix-blend-mode: soft-light; transition: background 2.4s var(--ease);
  background: radial-gradient(ellipse at 66% 40%, color-mix(in srgb, var(--lamp) calc(var(--warm) * 26%), transparent), transparent 70%), color-mix(in srgb, #18325a calc((1 - var(--warm)) * 42%), transparent) }
.paint { animation: fade 2.2s var(--ease) both }
.place { position: absolute; z-index: 1; left: 3cqw; bottom: 3cqh; padding: .6cqh 1cqw; font-size: 1.8cqh; letter-spacing: .08em; background: color-mix(in srgb, var(--ink) 70%, transparent); color: color-mix(in srgb, var(--paper) 80%, transparent) }
.col { display: grid; grid-template-rows: auto 1fr auto; min-height: 0; background: color-mix(in srgb, var(--ink) 94%, #fff 2%); border-left: .15cqh solid color-mix(in srgb, var(--paper) 10%, transparent) }
.head { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 1.4cqw; padding: 2cqh 1.8cqw; border-bottom: .15cqh solid color-mix(in srgb, var(--paper) 10%, transparent) }
.face { display: block; width: 10cqh; height: 10cqh; border-radius: 50%; object-fit: cover; object-position: 50% 18%; box-shadow: 0 0 0 .3cqh var(--lamp); animation: pop .4s var(--ease) both }
.name { font-weight: 600; font-size: 3cqh; line-height: 1.1 }
.mood { font-size: 2cqh; color: var(--lamp); text-transform: lowercase; transition: color .6s }
.mood[data-feel="cold"], .mood[data-feel="guarded"] { color: #8fb0d9 }
.beats { display: flex; gap: .5cqw; list-style: none }
.beats li { width: .9cqh; height: .9cqh; border-radius: 50%; background: color-mix(in srgb, var(--paper) 22%, transparent) }
.beats li[data-reached] { background: color-mix(in srgb, var(--lamp) 45%, transparent) }
.beats li[data-now] { background: var(--lamp) }
.log { list-style: none; overflow: auto; padding: 2cqh 1.8cqw; display: flex; flex-direction: column; gap: 1.2cqh; scrollbar-width: thin }
.log li { max-width: 86%; padding: 1cqh 1.2cqw; border-radius: 1.6cqh; animation: pop .35s var(--ease) both }
.her { align-self: flex-start; background: color-mix(in srgb, var(--paper) 9%, transparent); border-bottom-left-radius: .4cqh }
.log li { position: relative }
.you { align-self: flex-end; background: color-mix(in srgb, var(--lamp) 26%, transparent); border-bottom-right-radius: .4cqh }
.react { position: absolute; left: -1.2cqh; bottom: -1.2cqh; display: grid; place-items: center; width: 3.2cqh; height: 3.2cqh; border-radius: 50%; background: var(--ink); box-shadow: 0 0 0 .25cqh color-mix(in srgb, var(--paper) 14%, transparent); color: #ff6b86; font-size: 1.8cqh; animation: pop .45s .3s var(--ease) both }
.read { position: absolute; right: .4cqw; bottom: -2.4cqh; font-size: 1.5cqh; color: color-mix(in srgb, var(--paper) 45%, transparent) }
.you[data-react] { margin-bottom: .8cqh }
.typing { width: 8cqh; height: 4cqh; background: color-mix(in srgb, var(--paper) 9%, transparent) radial-gradient(circle, var(--paper) 18%, transparent 22%) 0 50% / 2.6cqh 2.6cqh repeat-x; animation: blink .8s ease-in-out 10 alternate }
.moment { display: block; margin-top: 1cqh; width: 30cqw; max-width: 100%; aspect-ratio: 16 / 9; border-radius: 1cqh; overflow: hidden; background: color-mix(in srgb, var(--paper) 6%, transparent) }
.moment img { width: 100%; height: 100%; object-fit: cover; animation: fade 1.4s var(--ease) both }
.pending { display: block; width: 100%; height: 100%; background: linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--paper) 10%, transparent) 50%, transparent 70%) 0 0 / 300% 100%; animation: sweep 2.4s linear 4 }
.reply { padding: 1.6cqh 1.8cqw 2.2cqh; display: grid; gap: 1.2cqh; border-top: .15cqh solid color-mix(in srgb, var(--paper) 10%, transparent) }
.suggs { display: grid; gap: .8cqh; list-style: none }
.sugg { appearance: none; width: 100%; display: flex; gap: 1cqw; align-items: baseline; text-align: left; padding: .9cqh 1.1cqw; border: .15cqh solid color-mix(in srgb, var(--paper) 16%, transparent); border-radius: 1.4cqh; background: none; color: var(--paper); font: inherit; font-size: 2.3cqh; cursor: pointer; transition: border-color .25s, background .25s }
.sugg:hover, .sugg:focus-visible { outline: none; border-color: var(--lamp); background: color-mix(in srgb, var(--lamp) 10%, transparent) }
.sugg:disabled { opacity: .4; cursor: default }
.tone { flex: none; width: 7cqh; font-size: 1.6cqh; letter-spacing: .1em; text-transform: uppercase; color: var(--lamp) }
.own { display: flex; gap: .8cqw; padding: .4cqh .4cqh .4cqh 1.2cqw; border-radius: 3cqh; background: color-mix(in srgb, var(--paper) 8%, transparent) }
.own input { flex: 1; min-width: 0; border: 0; background: none; color: var(--paper); font: inherit; outline: none }
.own input::placeholder { color: color-mix(in srgb, var(--paper) 40%, transparent) }
.own button { appearance: none; width: 5cqh; height: 5cqh; border: 0; border-radius: 50%; background: var(--lamp); color: var(--ink); font-weight: 700; font-size: 3cqh; line-height: 1; cursor: pointer }
.own button:disabled { opacity: .35 }
.end { padding: 2.4cqh 1.8cqw 3cqh; display: grid; gap: 1.6cqh; justify-items: start; border-top: .15cqh solid color-mix(in srgb, var(--paper) 10%, transparent); animation: pop .6s .3s var(--ease) both }
.card { font-size: 3.4cqh; line-height: 1.2; font-weight: 600 }
.chat[data-end="yes"] .card { color: var(--lamp) }
.end button { appearance: none; border: 0; border-radius: 3cqh; padding: 1cqh 2cqw; background: var(--paper); color: var(--ink); font: 600 2.1cqh/1 var(--sans); cursor: pointer }
.chat[data-end="no"] .shot { filter: saturate(.4) brightness(.7); transition: filter 2s, transform 2.4s var(--ease) }
@keyframes pop { from { opacity: 0; transform: translateY(.8cqh) } to { opacity: 1; transform: none } }
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes blink { from { opacity: .35 } to { opacity: 1 } }
@keyframes sweep { from { background-position: 100% 0 } to { background-position: -100% 0 } }
@media (prefers-reduced-motion: reduce) { .shot, .grade, .big { transition: none } .paint, .react, .face, .log li, .moment img, .pending, .typing, .end { animation: none } }
`;
