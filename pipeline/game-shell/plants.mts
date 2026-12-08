// THE INSTRUMENT'S OWN PROOF (spark game-engine WP-B3): one broken stylesheet per kind of finding, over the plain menus. Each must
// come back red with its own kind and no other - a check that cries two things for one fault sends an agent to fix the wrong
// one, and a check that never goes red says nothing when it is green.
import type { Kind } from "../../lib/games/shellCheck.ts";
import type { ShellPage } from "../../packages/domain/src/gameShell.ts";
import type { Device } from "./browser.mts";

export type Plant = { readonly kind: Kind; readonly page: ShellPage; readonly device: Device; readonly css: string; /** The guard holds this fault off, so it can only be planted without it. */ readonly unguarded?: true };

const on = (page: ShellPage, css: string): string => `.shell[data-page="${page}"] { ${css} }`;

export const PLANTS: readonly Plant[] = [
  // Two entries in one place: the arrows go from place to place, so the second is never come to.
  { kind: "reach", page: "title", device: "tv", css: on("title", "& .item:nth-child(2), & .item:nth-child(3) { position: absolute; left: 24cqw; width: 20cqw } & .items { position: relative; height: calc(9 * var(--u)) } & .item[data-in] { z-index: 2 } & .press { width: 100% } & .item:nth-child(n+4) { position: relative; left: 22cqw }") },
  { kind: "back", page: "load", device: "tv", css: on("load", "& .cues { transform: translateX(120cqw) }") },
  { kind: "glass", page: "title", device: "tv", css: on("title", "& .note { display: none } & .items { overflow: visible } & .item[data-in] .press { transform: translateY(-200cqh) } & .item[data-in] .words { display: block; transform: translateY(200cqh) }") },
  { kind: "touch", page: "title", device: "phone", css: on("title", "& .item { height: calc(13 * var(--u)) } & .item[data-in] .press { height: calc(5 * var(--u)) }") },
  { kind: "covered", page: "title", device: "desktop", css: on("title", "& .deco { z-index: 9; pointer-events: auto }") },
  { kind: "unpainted", page: "title", device: "tv", css: on("title", "& .item[data-in] .label { max-width: calc(11 * var(--u)); overflow: hidden }") },
  { kind: "overprint", page: "title", device: "tv", css: on("title", "& .item[data-in] .note { bottom: calc(6cqh + 2.6 * var(--u)); left: calc(5.4cqw + 2 * var(--u)); animation: none }") },
  { kind: "type", page: "title", device: "tv", css: on("title", "& .item .label { font-size: calc(1 * var(--u)); line-height: calc(4.32 * var(--u)) }") },
  { kind: "contrast", page: "title", device: "tv", css: on("title", "& .item[data-in] .label { color: color-mix(in srgb, var(--plate-text) 35%, var(--plate)) }") },
  // Words nobody holds: the buttons' own, and an entry beside the one in hand.
  { kind: "contrast", page: "load", device: "tv", css: on("load", "& .cues { color: var(--dark) }") },
  { kind: "unpainted", page: "title", device: "tv", css: on("title", "& .item:not([data-in]) .label { max-width: calc(11 * var(--u)); overflow: hidden }") },
  { kind: "in-hand", page: "title", device: "tv", css: on("title", "& .item[data-in] .label { color: inherit; background: none; box-shadow: none } & .note { visibility: hidden }") },
  { kind: "sideways", page: "title", device: "tv", css: on("title", "& .items::after { content: \"\"; flex: none; width: 240cqw }") },
  { kind: "motion", page: "title", device: "tv", css: `@keyframes sway { from { transform: none } to { transform: translateX(2cqw) } } ${on("title", "& .deco-1 { display: block; animation: sway 2s infinite alternate }")}`, unguarded: true },
];
