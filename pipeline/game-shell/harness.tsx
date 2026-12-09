// THE PAGE THE CHECK DRAWS ON (spark game-engine WP-B3): the real player, mounted as a web build mounts it, with a game half way
// through (packages/player sample.ts) and a store that keeps nothing. Bundled by ./browser.mts; ./measure.mts asks it what
// only the browser knows. It takes nothing away from the player: every item is brought to hand by the focus, every step is
// a key pressed by the browser.
import type { HudStyle } from "@gt/domain/gameLook";
import { HUD_FONT_FACTS } from "@gt/domain/gameLook";
import { ok } from "@gt/domain/errors";
import { DEFAULT_PREFS, type Prefs } from "@gt/domain/gameSave";
import type { ShellPage } from "@gt/domain/gameShell";
import { createRoot, type Root } from "react-dom/client";

import { GamePlayer } from "../../packages/player/src/components/GamePlayer.tsx";
import type { PlayerGame } from "../../packages/player/src/game.ts";
import type { MediaResolver } from "../../packages/player/src/media.ts";
import { Player } from "../../packages/player/src/player.ts";
import { sampleOf, type Sample } from "../../packages/player/src/shell/sample.ts";
import { prefRows } from "../../packages/player/src/shell/prefs.ts";
import type { Device } from "../../packages/player/src/shell/skin.ts";
import { testStore, type SaveStore } from "../../packages/player/src/state/store.ts";
import { ASIDE, asideOf, hitOf, overprinting, scrollersOf, seenPart, textsOf, type Hit, type Sideways, type Words } from "./dom.ts";

export type Setup = { readonly game: PlayerGame; readonly hud?: HudStyle; readonly device: Device; readonly size: number; readonly sheet?: string; /** The proof's alone: without the guard a sheet can move what must stand still. */ readonly unguarded?: boolean };
export type PageFacts = { readonly items: readonly { readonly name: string; readonly like: string }[]; readonly back: boolean };
export type InHand = { readonly at: number; readonly name: string; readonly press: Hit; readonly words: readonly Words[]; readonly item: DOMRectReadOnly };
/** Whose words: what must be read of the item in hand, what may lie over it, the buttons, the entries not in hand. */
export type Whose = "measured" | "others" | keyof typeof ASIDE;
/** What words are painted with: as drawn, nothing, or a key colour. */
export type Fill = "drawn" | "none" | "#ff00ff" | "#00ff00";

const media: MediaResolver = (sha, _kind, width) => `/blob/${sha}${width === undefined ? "" : `?w=${width}`}`;
const faces = (id: keyof typeof HUD_FONT_FACTS): string => `"${HUD_FONT_FACTS[id].name}", ${HUD_FONT_FACTS[id].kind === "sans" || HUD_FONT_FACTS[id].kind === "condensed" ? "sans-serif" : "serif"}`;

let mounted: Root | undefined;
let sample: Sample | undefined;
let player: Player | undefined;
let prefs: Prefs = DEFAULT_PREFS;

function shell(): HTMLElement {
  for (const host of document.querySelectorAll("#glass *")) {
    const found = host.shadowRoot?.querySelector<HTMLElement>(".shell");
    if (found) return found;
  }
  throw new Error("the player drew no page");
}
const roots = (): ShadowRoot => {
  const r = shell().getRootNode();
  if (!(r instanceof ShadowRoot)) throw new Error("the page stands in no shadow root");
  return r;
};
const presses = (): readonly HTMLElement[] => [...shell().querySelectorAll<HTMLElement>(".press")];
const itemOf = (el: Element): HTMLElement => el.closest<HTMLElement>(".item") ?? shell();
const frames = (n: number): Promise<void> => new Promise((done) => requestAnimationFrame(() => (n <= 1 ? done() : void frames(n - 1).then(done))));
const running = (): readonly Animation[] => roots().getAnimations().filter((a) => a.playState === "running" && Number(a.effect?.getComputedTiming().activeDuration ?? 0) > 1);

const places = (): string => [...shell().querySelectorAll(".name, .press, .item[data-in] .label")].map((e) => e.getBoundingClientRect()).map((r) => `${Math.round(r.x * 4)} ${Math.round(r.y * 4)} ${Math.round(r.width * 4)}`).join();

/** Pictures decoded, faces in, and everything that comes to an end at its end. */
async function settle(): Promise<void> {
  await frames(2);
  const until = performance.now() + 1500;
  while (running().length > 0 && performance.now() < until) await frames(2);
  const glass = new DOMRect(0, 0, innerWidth, innerHeight);
  const near = [...shell().querySelectorAll("img")].filter((i) => i.getClientRects().length > 0 && seenPart(i, glass).width > 0);
  // A lazy picture the browser thinks is not near never comes, and decode() waits for it for ever.
  for (const i of near) i.loading = "eager";
  // drop: a picture with no bytes here leaves its place empty, as it would in the game; the CLI counts them (Stage.lost).
  await Promise.allSettled(near.map((i) => i.decode()));
  await document.fonts.ready;
  // A face or a picture that came in late moves the list, and the list then centres itself: at rest is where nothing has moved.
  for (let was = "", now = places(), same = 0; same < 2 && performance.now() < until + 3000; was = now, now = places()) {
    same = was === now ? same + 1 : 0;
    await frames(1);
  }
}

const harness = {
  async open(s: Setup, page: ShellPage): Promise<PageFacts> {
    mounted?.unmount();
    sample ??= sampleOf(s.game);
    const had = sample;
    prefs = { ...DEFAULT_PREFS, motion: "reduced", textSize: s.size };
    const kept = testStore();
    const store: SaveStore = { ...kept, read: async () => ok({ saves: had.saves, profile: had.profile, prefs, refused: [] }) };
    const mine = new Player({ game: s.game, store, ...(page === "title" || had.play === undefined ? {} : { from: had.play }) });
    player = mine;
    const glass = document.getElementById("glass");
    if (glass === null) throw new Error("no glass");
    mounted = createRoot(glass);
    mounted.render(<GamePlayer player={mine} device={s.device} hud={s.hud} faces={faces} media={media} sheet={s.sheet} frame={(v) => <div style={{ position: "absolute", inset: 0 }}>{v.stage}</div>} />);
    for (let i = 0; i < 300 && !mine.snapshot().ready; i += 1) await frames(1);
    if (!mine.snapshot().ready) throw new Error("the player never read its store");
    if (page !== "title") mine.open(page);
    await frames(3);
    if (s.unguarded === true) [...roots().querySelectorAll("style")].at(-1)?.remove();
    await settle();
    const el = shell();
    if (el.dataset["page"] !== page) throw new Error(`asked for ${page}, the player drew ${el.dataset["page"]}`);
    return {
      back: page !== "title" && page !== "menu",
      items: presses().map((p) => ({ name: p.getAttribute("aria-label") ?? "", like: ["blank", "kind", "none"].map((k) => itemOf(p).dataset[k] ?? "-").join(" ") })),
    };
  },

  /** Bring an item to hand, as the focus does. */
  async hold(i: number): Promise<void> {
    presses()[i]?.focus({ preventScroll: true });
    await settle();
  },
  /** The item in hand after a key; a preference the key moved is put back. */
  async afterKey(): Promise<number> {
    await frames(2);
    for (const row of prefRows(prefs, player?.snapshot().game)) player?.setPref(row.id, row.at);
    await frames(1);
    return presses().findIndex((p) => itemOf(p).dataset["in"] !== undefined);
  },
  inHand(): InHand {
    const at = presses().findIndex((p) => itemOf(p).dataset["in"] !== undefined);
    const press = presses()[at];
    if (press === undefined) throw new Error("no item is in hand");
    const item = itemOf(press);
    return { at, name: press.getAttribute("aria-label") ?? "", press: hitOf(press, roots()), words: textsOf(shell(), item), item: item.getBoundingClientRect() };
  },
  back(): Hit | undefined {
    const b = [...shell().querySelectorAll(".cues button")].at(-1);
    return b === undefined ? undefined : hitOf(b, roots());
  },
  aside: (which: keyof typeof ASIDE): readonly Words[] => asideOf(shell(), which),
  sideways: (): readonly Sideways[] => scrollersOf(shell()),
  moving: (): readonly string[] => running().map((a) => (a.effect instanceof KeyframeEffect ? `.${a.effect.target?.className ?? ""}${a.effect.pseudoElement ?? ""}` : "an animation")),

  /** How many other words stand where the measured ones do, by their boxes: whether any shows there is for the pixels. */
  others: (): number => overprinting(shell()).length,
  fill(how: Fill, whose: Whose = "measured"): void {
    const all = whose === "others" ? overprinting(shell()) : shell().querySelectorAll<HTMLElement>(whose === "measured" ? ".name, .item[data-in] .label, .item[data-in] .value" : ASIDE[whose]);
    for (const el of all) {
      for (const p of ["-webkit-text-fill-color", "-webkit-text-stroke-color", "background", "transition"]) el.style.removeProperty(p);
      if (how === "drawn") continue;
      // Words cut out of their own background are painted by it: that ground is their ink.
      const cut = getComputedStyle(el).backgroundClip.includes("text");
      const outlined = parseFloat(getComputedStyle(el).webkitTextStrokeWidth) > 0;
      const ink = how === "none" ? "transparent" : how;
      el.style.setProperty("transition", "none", "important");
      if (cut) el.style.setProperty("background", "none", "important");
      el.style.setProperty("-webkit-text-fill-color", ink, "important");
      if (outlined) el.style.setProperty("-webkit-text-stroke-color", ink, "important");
    }
  },
  /** Item `i` by itself on the game's ground, with or without what the sheet draws under every item, so a change of it is a
   *  change of it; undefined = all back. */
  async alone(i: number | undefined, deco = true): Promise<DOMRectReadOnly | undefined> {
    const keep = i === undefined ? undefined : presses()[i];
    const mine = keep === undefined ? undefined : itemOf(keep);
    for (const el of shell().querySelectorAll<HTMLElement>(".scene, .deco, .head, .now, .cues, .item")) {
      if (mine === undefined || el === mine || (deco && el.matches(".deco"))) el.style.removeProperty("opacity");
      else el.style.setProperty("opacity", "0", "important");
    }
    await frames(2);
    return mine?.getBoundingClientRect();
  },
};
export type Harness = typeof harness;
declare global {
  interface Window {
    gtShell: Harness;
  }
}
window.gtShell = harness;
