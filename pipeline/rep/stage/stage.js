// THE STAGE - one sketch drawn from data, on the reel film contract (pipeline/reel/film-render.mts):
//
//   window.REEL = { width: 1080, height: 1920, fps: 30, frames }
//   window.renderFrameAt(i)     frame i, whole, a PURE function of i
//   window.REEL_READY           resolved when the sketch, the kit and every image it names are decoded
//
// It reads /data/sketch.json and /data/kit.json and draws art from /data/art/sets/<set>/<plate> and
// /data/art/cast/<id>/cards/<card>.png (pipeline/rep/shoot.mts stages those from the sketch's skin).
// `?captions=0` draws no caption: the gates and the sound proof want the picture alone.
//
// PURE means: no clock, no Math.random, no requestAnimationFrame, no state carried from one call to the next.
// Everything below is computed from i and the two JSON files, so frame 90 drawn first, last or twice is the
// same picture - which is what lets the seek and hold gates trust a still. A 2D canvas, not WebGL: the CPU
// launch draws it too (the GPU-off browser draws WebGL black).
//
// THE MOTION GRAMMAR (the owner's note: hide the pop; whole-pose swaps are the hand-made path's real motion):
//   snap     a card or mark change squashes for one frame and overshoots for one, then is settled
//   breath   a held pose stretches a few pixels at the head on a slow sine, each cast id on its own phase,
//            feet planted - a hold is a declared hold, not a frozen picture
//   cut-in   the camera scales and re-centres on the beat's `who` over 6 frames; `wide` returns the same way
//   name     a caption carries its speaker's name on a tag: a pose card has no mouth to watch, and a light at
//            a fixed place on the card sat on a wrench in one pose and on a man's forehead in another

const W = 1080;
const H = 1920;
const FPS = 30;

const SNAP = [
  [1.07, 0.9],
  [0.98, 1.03],
];
const BREATH = 0.004; // of the card's height: 3.6 px at the head of a 900 px card
const BREATH_HZ = 0.4;
const CAM_FRAMES = 6;
const CUT_IN_ZOOM = 2.2;
/** Where on a card the camera looks, as a fraction of its height from the top. */
const CUT_IN_AT = 0.3;

// Captions: bottom third, inside a box inset 6% from every edge; 56 px, never under 44 at 1080 wide.
const SAFE = 0.06;
const CAP_SIZE = 56;
const CAP_MIN = 44;
const CAP_PAD = 28;
const TAG_SIZE = 40;
const CAP_CENTRE_Y = 1480;
const CAP_FONT = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const CAP_MIN_S = 1.2;
const CAP_S_PER_WORD = 0.35;

const canvas = document.getElementById("stage");
const ctx = canvas.getContext("2d");
const captionsOn = new URLSearchParams(location.search).get("captions") !== "0";

let sketch, set, frames;
const plates = [];
const cards = new Map(); // "<who>/<card>" -> ImageBitmap
const beatsOf = new Map(); // who -> its beats, each with frame f and the mark it stands on
const names = new Map(); // who -> the name on its caption tag
let camBeats = [];
let says = [];

const frameOf = (t) => Math.round(t * FPS);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const easeOut = (p) => 1 - (1 - p) ** 3;
/** A stable 0..1 from an id: the breath's phase, so two robots never breathe in step. */
const phaseOf = (id) => {
  let h = 0;
  for (let k = 0; k < id.length; k++) h = (h * 31 + id.charCodeAt(k)) % 9973;
  return h / 9973;
};

async function json(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}
async function image(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  try {
    return await createImageBitmap(await res.blob());
  } catch {
    throw new Error(`${url} is not an image`);
  }
}

async function load() {
  const kit = await json("/data/kit.json");
  sketch = await json("/data/sketch.json");
  for (const c of kit.cast) names.set(c.id, c.name);
  set = kit.sets.find((s) => s.id === sketch.set);
  if (!set) throw new Error(`set "${sketch.set}" is not in the kit`);
  frames = Math.round(sketch.seconds * FPS);
  window.REEL = { width: W, height: H, fps: FPS, frames };

  const marks = new Map(set.marks.map((m) => [m.id, m]));
  for (const b of sketch.beats) {
    const mine = beatsOf.get(b.who) ?? [];
    const prev = mine[mine.length - 1];
    const mark = b.at === undefined ? prev?.mark : marks.get(b.at);
    if (!mark) throw new Error(`beat at t ${b.t}: "${b.who}" has no mark to stand on`);
    // A beat that only speaks (same card, same mark) is not a pose swap and does not snap.
    const swap = !prev || prev.card !== b.card || prev.mark !== mark;
    mine.push({ ...b, f: frameOf(b.t), mark, swap });
    beatsOf.set(b.who, mine);
  }
  camBeats = sketch.beats.filter((b) => b.cam !== undefined).map((b) => ({ ...b, f: frameOf(b.t) }));
  const said = sketch.beats.filter((b) => typeof b.say === "string" && b.say.trim() !== "");
  says = said.map((b, k) => {
    const f = frameOf(b.t);
    const words = b.say.trim().split(/\s+/).length;
    const want = f + Math.round(Math.max(CAP_MIN_S, CAP_S_PER_WORD * words) * FPS);
    const next = said[k + 1];
    return { who: b.who, text: b.say.trim(), f, end: Math.min(want, next ? frameOf(next.t) : frames, frames) };
  });

  const wanted = [...new Set(sketch.beats.map((b) => `${b.who}/${b.card}`))];
  const [plateImgs, cardImgs] = await Promise.all([
    Promise.all(set.plates.map((p) => image(`/data/art/sets/${set.id}/${p}`))),
    Promise.all(wanted.map((k) => image(`/data/art/cast/${k.split("/")[0]}/cards/${k.split("/")[1]}.png`))),
  ]);
  plates.push(...plateImgs);
  wanted.forEach((k, n) => cards.set(k, cardImgs[n]));
  renderFrameAt(0);
}

/** The beat of `who` in force at frame i: the last one at or before it. */
function current(who, i) {
  const mine = beatsOf.get(who);
  let cur;
  for (const b of mine) {
    if (b.f > i) break;
    cur = b;
  }
  return cur;
}
/** The caption in force at frame i. */
function saying(i) {
  let cur;
  for (const s of says) {
    if (s.f > i) break;
    cur = s;
  }
  return cur && i < cur.end ? cur : undefined;
}

const WIDE = { z: 1, cx: W / 2, cy: H / 2 };
/** Where a cam beat puts the camera at frame i. A cut-in follows its `who`: a figure that walks keeps its frame. */
function camTarget(b, i) {
  if (!b || b.cam !== "cut-in") return WIDE;
  const cur = current(b.who, i);
  if (!cur) return WIDE;
  const img = cards.get(`${cur.who}/${cur.card}`);
  const z = CUT_IN_ZOOM;
  const top = cur.mark.y - img.height * cur.mark.scale;
  // Clamped so the set always covers the frame: a cut-in on the door mark never shows the canvas behind it.
  return { z, cx: clamp(cur.mark.x, W / (2 * z), W - W / (2 * z)), cy: clamp(top + img.height * cur.mark.scale * CUT_IN_AT, H / (2 * z), H - H / (2 * z)) };
}
function camCut(i) {
  let k = -1;
  for (let n = 0; n < camBeats.length; n++) if (camBeats[n].f <= i) k = n;
  if (k < 0) return WIDE;
  const to = camTarget(camBeats[k], i);
  const from = camTarget(camBeats[k - 1], i);
  const e = easeOut(clamp((i - camBeats[k].f + 1) / CAM_FRAMES, 0, 1));
  return { z: from.z + (to.z - from.z) * e, cx: from.cx + (to.cx - from.cx) * e, cy: from.cy + (to.cy - from.cy) * e };
}

// THE CAMERA NEVER STANDS STILL. A pose card holds for seconds and its breath is 3.6 px: measured 2026-12-06 on
// the fixture, ffmpeg freezedetect at -60 dB read 0.4 to 1.2 s of every held pose as a frozen picture, and so would
// an eye. The hand-made grammar is held poses under a moving camera: a slow push in and out, a pure function of i,
// always at or above the cut's zoom so the set still covers the frame. A truly frozen stretch is then a render
// fault (lib/rep/gates/holds.ts), and a dead tableau is the data rule there: no beat for three seconds.
// Zoom and pan run a quarter turn apart, so the picture is never at both turning points at once: a push alone
// stood still for 0.4 s at each end of its swing (measured, same gate).
const DRIFT_BASE = 1.05;
const DRIFT_ZOOM = 0.03;
const DRIFT_PAN = 10;
const DRIFT_S = 9;
function camera(i) {
  const c = camCut(i);
  const a = (2 * Math.PI * i) / (FPS * DRIFT_S);
  const z = c.z * (DRIFT_BASE + DRIFT_ZOOM * Math.sin(a));
  const cx = c.cx + (DRIFT_PAN / c.z) * Math.cos(a);
  return { z, cx: clamp(cx, W / (2 * z), W - W / (2 * z)), cy: clamp(c.cy, H / (2 * z), H - H / (2 * z)) };
}

function drawCast(i) {
  const on = [];
  for (const who of beatsOf.keys()) {
    const b = current(who, i);
    if (b) on.push(b);
  }
  // Back to front by the feet: a figure lower in the frame stands nearer. The id breaks a tie the same way every frame.
  on.sort((a, b) => a.mark.y - b.mark.y || (a.who < b.who ? -1 : 1));
  for (const b of on) {
    const img = cards.get(`${b.who}/${b.card}`);
    const d = i - b.f;
    const [sx, sy] = b.swap && d < SNAP.length ? SNAP[d] : [1, 1];
    const breath = 1 + BREATH * Math.sin(2 * Math.PI * ((i / FPS) * BREATH_HZ + phaseOf(b.who)));
    const s = b.mark.scale;
    ctx.save();
    ctx.translate(b.mark.x, b.mark.y);
    ctx.scale(s * sx, s * sy * breath);
    ctx.drawImage(img, -img.width / 2, -img.height);
    ctx.restore();
  }
}

/** Words wrapped to `max` px at the current font. */
function wrap(text, max) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line === "" ? word : `${line} ${word}`;
    if (line !== "" && ctx.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line !== "") lines.push(line);
  return lines;
}

function drawCaption(s) {
  const box = { x: W * SAFE, y: H * (2 / 3), w: W * (1 - 2 * SAFE), h: H * (1 - SAFE) - H * (2 / 3) };
  // 56 px unless the line needs more room than the bottom third has; never under 44, the floor at 1080 wide.
  let size = CAP_SIZE;
  let lines = [];
  for (; size >= CAP_MIN; size -= 4) {
    ctx.font = `700 ${size}px ${CAP_FONT}`;
    lines = wrap(s.text, box.w - 2 * CAP_PAD);
    if (lines.length * size * 1.22 + 2 * CAP_PAD <= box.h) break;
  }
  size = Math.max(size, CAP_MIN);
  ctx.font = `700 ${size}px ${CAP_FONT}`;
  const lh = Math.round(size * 1.22);
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const w = Math.min(box.w, Math.ceil(textW) + 2 * CAP_PAD);
  const h = lines.length * lh + 2 * CAP_PAD;
  const x = Math.round(W / 2 - w / 2);
  const y = Math.round(clamp(CAP_CENTRE_Y - h / 2, box.y, box.y + box.h - h));
  ctx.fillStyle = "rgba(10,10,16,0.84)";
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fill();
  const name = names.get(s.who);
  if (name) {
    ctx.font = `700 ${TAG_SIZE}px ${CAP_FONT}`;
    const tw = Math.ceil(ctx.measureText(name).width) + 32;
    ctx.fillStyle = `hsl(${Math.round(phaseOf(s.who) * 360)} 70% 62%)`;
    ctx.beginPath();
    ctx.roundRect(x, y - TAG_SIZE - 22, tw, TAG_SIZE + 16, 10);
    ctx.fill();
    ctx.fillStyle = "#0b0b10";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(name, x + 16, y - TAG_SIZE / 2 - 13);
    ctx.font = `700 ${size}px ${CAP_FONT}`;
  }
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((l, n) => ctx.fillText(l, W / 2, y + CAP_PAD + lh * (n + 0.5)));
}

function renderFrameAt(n) {
  const i = clamp(Math.floor(n), 0, frames - 1);
  const speaker = saying(i);
  const cam = camera(i);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#0b0b10";
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(cam.z, 0, 0, cam.z, W / 2 - cam.cx * cam.z, H / 2 - cam.cy * cam.z);
  for (const p of plates) ctx.drawImage(p, 0, 0, W, H);
  drawCast(i);
  // The caption is on the glass, not in the set: a cut-in must not scale it out of its safe box.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (captionsOn && speaker) drawCaption(speaker);
}

window.renderFrameAt = renderFrameAt;
window.REEL_READY = load();
