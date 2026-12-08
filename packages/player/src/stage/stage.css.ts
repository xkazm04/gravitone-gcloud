// THE STAGE'S LOOK (spark game-engine WP-B2): each preset of @gt/domain/gameStaging, once, in CSS. The names come from
// ./cues.ts as attributes; with motion off they arrive as `cut`, `still` and `none`, so nothing here has to ask.

export const STAGE_CSS = `
*, *::before, *::after { box-sizing: border-box }
.stage { position: absolute; inset: 0; overflow: hidden; background: #000 }
.shot, .shot img, .veil { position: absolute; inset: 0; width: 100%; height: 100% }
.shot { overflow: hidden }
.shot img { object-fit: cover; display: block }
.stage[data-paused] * { animation-play-state: paused }

@keyframes s-dissolve { from { opacity: 0 } }
@keyframes s-fade { from { opacity: 0 } 45% { opacity: 0 } }
@keyframes s-black { 45% { opacity: 0 } to { opacity: 0 } }
@keyframes s-wipe { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0) } }
@keyframes s-push { from { transform: translateX(100%) } }
@keyframes s-pushed { to { transform: translateX(-100%) } }
.shot[data-enter=dissolve] { animation: s-dissolve .9s ease both }
.shot[data-enter=fade] { animation: s-fade 1.3s ease both }
.beats:has(> .shot[data-enter=fade]) > .shot[data-was] { animation: s-black 1.3s ease both }
.shot[data-enter=wipe] { animation: s-wipe .9s cubic-bezier(.65,0,.35,1) both }
.shot[data-enter=push] { animation: s-push .8s cubic-bezier(.65,0,.35,1) both }
.beats:has(> .shot[data-enter=push]) > .shot[data-was] { animation: s-pushed .8s cubic-bezier(.65,0,.35,1) both }

@keyframes m-in { to { transform: scale(1.1) } }
@keyframes m-out { from { transform: scale(1.1) } to { transform: none } }
@keyframes m-left { from { transform: scale(1.1) translateX(4%) } to { transform: scale(1.1) translateX(-4%) } }
@keyframes m-right { from { transform: scale(1.1) translateX(-4%) } to { transform: scale(1.1) translateX(4%) } }
@keyframes m-drift { from { transform: scale(1.06) translate(-1.4%, .8%) } to { transform: scale(1.06) translate(1.4%, -.8%) } }
.shot[data-motion=push-in] img { animation: m-in 24s ease-out both }
.shot[data-motion=pull-out] img { animation: m-out 24s ease-out both }
.shot[data-motion=pan-left] img { animation: m-right 24s ease-in-out both }
.shot[data-motion=pan-right] img { animation: m-left 24s ease-in-out both }
.shot[data-motion=drift] img { animation: m-drift 14s ease-in-out infinite alternate }

.veil { pointer-events: none }
.veil[data-mood=night] { background: linear-gradient(to bottom, #0a1436b0, #0a143670); mix-blend-mode: multiply }
.veil[data-mood=memory] { background: radial-gradient(circle, transparent 46%, #f3e2c0a0), #b8935a38 }
.veil[data-mood=danger] { background: radial-gradient(circle, transparent 40%, #8c0f0fb0) }
.veil[data-mood=dream] { background: radial-gradient(circle, transparent 30%, #c9b8ff80), #6f5fd02e }

@keyframes b-shake { 10%, 90% { transform: translate(-.4%, .2%) } 30%, 70% { transform: translate(-1.2%, -.5%) } 50% { transform: translate(1.2%, .5%) } }
@keyframes b-flash { from { opacity: .75 } to { opacity: 0 } }
@keyframes b-zoom { 35% { transform: scale(1.07) } }
.beats { position: absolute; inset: 0 }
.beats[data-beat=shake] { animation: b-shake .5s linear }
.beats[data-beat=zoom] { animation: b-zoom .6s ease-out }
.veil[data-beat=flash] { background: #fff; animation: b-flash .6s ease-out both }

@keyframes w-fall { from { transform: translate(0, -12cqh) } to { transform: translate(var(--dx), 112cqh) } }
@keyframes w-rise { from { transform: translate(0, 112cqh); opacity: 0 } 15% { opacity: 1 } to { transform: translate(var(--dx), -12cqh); opacity: 0 } }
@keyframes w-hang { from { transform: translate(0, var(--y)); opacity: 0 } 50% { opacity: .8 } to { transform: translate(var(--dx), calc(var(--y) - 16cqh)); opacity: 0 } }
.weather { position: absolute; inset: 0; overflow: hidden; pointer-events: none; container-type: size }
.weather i { position: absolute; left: var(--l); top: 0; animation: w-fall var(--d) linear var(--w) infinite }
.weather[data-weather=rain] i { width: .14cqh; height: calc(9cqh * var(--s)); background: linear-gradient(to bottom, transparent, #dbe6f5a0); --dx: -6cqh; animation-duration: calc(var(--d) * .09) }
.weather[data-weather=snow] i { width: calc(1.1cqh * var(--s)); height: calc(1.1cqh * var(--s)); border-radius: 50%; background: #ffffffd0 }
.weather[data-weather=petals] i { width: calc(1.9cqh * var(--s)); height: calc(1.2cqh * var(--s)); border-radius: 100% 0; background: #f2b3c4d0; --dx: 24cqh }
.weather[data-weather=embers] i { width: calc(.6cqh * var(--s)); height: calc(.6cqh * var(--s)); border-radius: 50%; background: #ffb45c; box-shadow: 0 0 1cqh #ff7a1a; animation-name: w-rise; animation-duration: calc(var(--d) * .7) }
.weather[data-weather=dust] i { width: calc(.5cqh * var(--s)); height: calc(.5cqh * var(--s)); border-radius: 50%; background: #fff3d6; animation-name: w-hang }
`;
