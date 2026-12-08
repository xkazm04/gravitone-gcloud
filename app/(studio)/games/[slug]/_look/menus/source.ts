// THE MENUS ON THE DESK (spark game-engine WP-B3), pure: every one the game holds with its channel number, the engine's plain
// one as channel 0, the round each came in, and the game their previews are drawn from. No stylesheet is in here (each is
// read alone, ./useMenus.ts) and nothing of @gt/player by value, so the room's first load carries neither.
import type { GameLook } from "@gt/domain/gameLook";
import type { ShellPage } from "@gt/domain/gameShell";
import type { PlayerGame, PlayerScreen } from "@gt/player/game";
import type { MediaResolver } from "@gt/player/media";

import { pictureUrl, type RoomLook, type RoomPicture, type RoomShells, type RoomView } from "../../../_port/types.ts";
import { stepScreens } from "../previewScreens.ts";

export type Menu = {
  /** Its channel: 0 the plain one, then as the game holds them. */
  readonly n: number;
  /** null: the engine's plain one, which is a pick of none. */
  readonly id: string | null;
  readonly name: string;
  readonly idea: string;
  readonly round?: number;
};

/** What packages/player/src/shells/base.css.ts draws. */
export const PLAIN_MENU: Menu = { n: 0, id: null, name: "Plain", idea: "The scene in hand fills the glass; its name stands large at the foot, over the row you steer along." };

export const menusOf = (s: RoomShells): readonly Menu[] => [PLAIN_MENU, ...s.held.map((x, i): Menu => ({ n: i + 1, id: x.id, name: x.name, idea: x.idea, ...(x.round === undefined ? {} : { round: x.round }) }))];

/** The menus in the rounds they came in, the plain one in none. */
export function roundsOf(menus: readonly Menu[]): readonly { readonly round: number; readonly menus: readonly Menu[] }[] {
  const by = new Map<number, Menu[]>();
  for (const m of menus) if (m.id !== null) by.set(m.round ?? 0, [...(by.get(m.round ?? 0) ?? []), m]);
  return [...by].sort(([a], [b]) => a - b).map(([round, held]) => ({ round, menus: held }));
}

/** What stands on the monitor: the owner's press, else the pick, else the first of the newest round, else the plain one. */
export function menuOnAir(menus: readonly Menu[], pressed: string | null | undefined, picked: string | undefined): Menu {
  const held = (id: string | null | undefined): Menu | undefined => (id === undefined ? undefined : menus.find((m) => m.id === id));
  return held(pressed) ?? held(picked) ?? roundsOf(menus).at(-1)?.menus[0] ?? PLAIN_MENU;
}

/** A look whose pick of a shell the pure act can make: it asks only which ids are held. */
export const shellsAsLook = (s: RoomShells): Pick<GameLook, "shell" | "pickedShell"> => ({ shell: s.held.map((x) => ({ ...x, css: "" })), ...(s.picked === undefined ? {} : { pickedShell: s.picked }) });

/* ── what the owner's words carry ────────────────────────────────────────── */

/** The menus on the monitor as the composer, which is narrow, names them, and as the agent reads it after the owner's words. */
export type OnMonitor = { readonly short: string; readonly words: string };

export function onMonitor(m: Menu, page: ShellPage, device: string): OnMonitor {
  const what = m.id === null ? "the plain menus" : `menus ${m.n} "${m.name}" (${m.id})`;
  return { short: `menus ${m.n}`, words: `[on the monitor: ${what}, ${page} page, ${device}]` };
}

/** A say's text: the owner's words, then what they were looking at. */
export const sayWith = (text: string, on: OnMonitor | undefined): string => (on === undefined ? text : `${text}\n${on.words}`);
/** What is left for the owner's words of the door's budget. */
export const sayRoom = (max: number, on: OnMonitor | undefined): number => (on === undefined ? max : max - on.words.length - 1);

/* ── the game a preview is drawn from ────────────────────────────────────── */

export type MenuSource = { readonly game: PlayerGame; readonly media: MediaResolver };

/** The blob a drawn art sample goes by where no screen is drawn yet; no real one is spelt like it. */
const SAMPLE = "art-sample";

/** A game with no screen stands on its concept, and one with nothing drawn wears its art style's sample, as the HUD's
 *  monitor does (../previewScreens.ts). */
export function menuSource(view: RoomView, look: RoomLook): MenuSource {
  const pictures = new Map<string, RoomPicture>(view.screens.flatMap((s) => s.variants.map((v) => [v.picture.sha, v.picture] as const)));
  const bare = pictures.size === 0 ? stepScreens(view, look) : undefined;
  const sample = bare === undefined ? undefined : [...bare.screens.values()].find((s) => !s.drawn && s.picture !== undefined)?.picture;
  const media: MediaResolver = (sha, kind, width) => {
    if (kind !== "picture") return undefined;
    if (sha === SAMPLE) return sample === undefined ? undefined : `${sample}${width !== undefined && width <= 320 ? "&w=320" : "&w=1280"}`;
    return pictureUrl(pictures.get(sha), width === undefined ? undefined : width <= 320 ? 320 : width <= 640 ? 640 : 1280);
  };
  if (bare === undefined) return { game: view.game, media };
  const worn = sample === undefined ? {} : { image: { variants: [{ id: SAMPLE, blobSha: SAMPLE, prompt: "", refs: [], at: view.game.updatedAt }] } };
  const own = view.game.screens.map((s): PlayerScreen => ({ ...s, ...worn }));
  const concept = [...bare.screens.values()].map((s): PlayerScreen => ({ id: s.id, title: s.title, locationId: "", lines: s.lines.map((l) => ({ id: l.id, roleId: l.roleId, text: l.text, takes: [] })), choices: [], ...worn }));
  return { game: { ...view.game, ...(own.length > 0 ? { screens: own, start: view.game.start ?? bare.start } : { screens: concept, start: bare.start }) }, media };
}
