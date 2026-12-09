// DIRECTION C - THE PHONE's sheet: the place behind, blurred; a phone held at the right; the beat named large at the left.

export const PHONE_CSS = `
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0 }
.room { --ink: var(--dark, #0b0c10); --lamp: var(--accent, #e9b35f); --paper: var(--light, #f4f1ec); --serif: var(--display, Georgia, serif); --sans: var(--body, system-ui, sans-serif); --ease: cubic-bezier(.22,1,.36,1); --blue: #3d7bf2;
  position: absolute; inset: 0; container-type: size; overflow: hidden; color: var(--paper); background: var(--ink); font: 400 2.3cqh/1.35 var(--sans) }
.bg { position: absolute; inset: -4%; width: 108%; height: 108%; object-fit: cover; filter: blur(1.4cqh) brightness(.5); transition: filter 2s var(--ease) }
.room[data-end="no"] .bg { filter: blur(1.4cqh) brightness(.3) saturate(.3) }
.aside { position: absolute; left: 7cqw; bottom: 12cqh; max-width: 40cqw }
.beat { font: 400 9cqh/1 var(--serif); text-shadow: 0 0 3cqh #000 }
.place { margin-top: 1.4cqh; font-size: 2cqh; letter-spacing: .14em; text-transform: uppercase; color: color-mix(in srgb, var(--paper) 70%, transparent) }
.phone { position: absolute; right: 9cqw; top: 4cqh; bottom: 4cqh; aspect-ratio: 9 / 18.5; display: grid; grid-template-rows: auto 1fr auto; overflow: hidden; border-radius: 5cqh; background: #000; box-shadow: 0 0 0 .7cqh #1c1d22, 0 4cqh 8cqh #000; animation: rise .7s var(--ease) both }
.top { display: flex; align-items: center; gap: 1.4cqh; padding: 4.4cqh 2.4cqh 1.6cqh; background: #111216; border-bottom: .1cqh solid #26272d }
.face { width: 6.4cqh; height: 6.4cqh; border-radius: 50%; object-fit: cover; object-position: 50% 18%; animation: fade .5s var(--ease) both }
.name { font-weight: 600; font-size: 2.5cqh; line-height: 1.1 }
.state { font-size: 1.7cqh; color: #8e9099; min-height: 1.7cqh }
.thread { list-style: none; overflow: auto; padding: 2cqh 1.8cqh; display: flex; flex-direction: column; gap: .9cqh; scrollbar-width: none }
.thread li { position: relative; display: flex; flex-direction: column; max-width: 82%; animation: rise .3s var(--ease) both }
.her { align-self: flex-start; align-items: flex-start }
.you { align-self: flex-end; align-items: flex-end }
.bubble { padding: 1cqh 1.6cqh; border-radius: 2.4cqh; font-size: 2.2cqh; line-height: 1.32 }
.her .bubble { background: #26272d; border-bottom-left-radius: .6cqh }
.you .bubble { background: var(--blue); color: #fff; border-bottom-right-radius: .6cqh }
.react { position: absolute; top: -1.4cqh; left: -1.4cqh; display: grid; place-items: center; width: 3.6cqh; height: 3.6cqh; border-radius: 50%; background: #26272d; box-shadow: 0 0 0 .3cqh #000; color: #ff5a7a; font-size: 1.9cqh; animation: pop .45s .2s var(--ease) both }
.read { margin-top: .3cqh; font-size: 1.5cqh; color: #8e9099 }
.photo { display: block; margin-top: .6cqh; width: 26cqh; aspect-ratio: 4 / 3; border-radius: 2cqh; overflow: hidden; background: #26272d }
.photo img { width: 100%; height: 100%; object-fit: cover; filter: blur(1.6cqh) brightness(.8); transform: scale(1.1); transition: filter 2s var(--ease), transform 2s var(--ease) }
.photo[data-in] img { filter: none; transform: none }
.typing { width: 8cqh; height: 4.4cqh; border-radius: 2.4cqh; background: #26272d radial-gradient(circle, #8e9099 18%, transparent 22%) 50% 50% / 2.4cqh 2.4cqh repeat-x; animation: blink .7s ease-in-out 12 alternate }
.end { align-self: center !important; max-width: 92% !important; margin-top: 1.4cqh }
.card { display: block; padding: 1.4cqh 2cqh; border-radius: 2cqh; text-align: center; font-size: 2.1cqh; color: #b5b7c0; background: #15161a }
.end.yes .card { color: var(--paper); background: color-mix(in srgb, var(--lamp) 30%, #15161a); font-weight: 600 }
.reply { padding: 1.2cqh 1.4cqh 3cqh; display: grid; gap: 1cqh; background: #111216; border-top: .1cqh solid #26272d }
.suggs { display: flex; flex-direction: column; gap: .7cqh; list-style: none }
.sugg { appearance: none; width: 100%; text-align: left; padding: .9cqh 1.4cqh; border: .15cqh solid #34363e; border-radius: 2cqh; background: none; color: var(--paper); font: inherit; font-size: 2cqh; cursor: pointer; transition: border-color .2s, background .2s }
.sugg:hover, .sugg:focus-visible { outline: none; border-color: var(--blue); background: color-mix(in srgb, var(--blue) 14%, transparent) }
.sugg:disabled { opacity: .4 }
.tone { display: block; font-size: 1.4cqh; letter-spacing: .1em; text-transform: uppercase; color: #8e9099 }
.own { display: flex; gap: 1cqh; padding: .4cqh .4cqh .4cqh 1.6cqh; border-radius: 3cqh; border: .15cqh solid #34363e }
.own input { flex: 1; min-width: 0; border: 0; background: none; color: var(--paper); font: inherit; font-size: 2.1cqh; outline: none }
.own input::placeholder { color: #6c6e77 }
.own button { appearance: none; width: 4.6cqh; height: 4.6cqh; border: 0; border-radius: 50%; background: var(--blue); color: #fff; font-weight: 700; cursor: pointer }
.own button:disabled { opacity: .35 }
.again { appearance: none; margin: 1.4cqh 1.8cqh 3.4cqh; padding: 1.4cqh; border: 0; border-radius: 3cqh; background: var(--paper); color: #000; font: 600 2.1cqh/1 var(--sans); cursor: pointer }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }
@keyframes rise { from { opacity: 0; transform: translateY(1.2cqh) } to { opacity: 1; transform: none } }
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes pop { from { opacity: 0; transform: scale(.4) } to { opacity: 1; transform: none } }
@keyframes blink { from { opacity: .4 } to { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .bg, .photo img { transition: none } .phone, .face, .thread li, .react, .typing { animation: none } }
`;
