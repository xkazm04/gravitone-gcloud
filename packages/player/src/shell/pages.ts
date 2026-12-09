import type { EndingKind } from "@gt/domain/game";
import { actOf } from "@gt/domain/gameRoom";
import { reconcile } from "@gt/domain/gameReconcile";
import { historyOf, type Play } from "@gt/domain/gameRun";
import type { GameSave, Prefs, Profile } from "@gt/domain/gameSave";
import type { ShellPage } from "@gt/domain/gameShell";

import { coverOf, screenOf, speakerOf, standing, type PlayerGame, type PlayerScreen } from "../game.ts";
import type { MediaResolver } from "../media.ts";
import { pictureOf } from "../stage/preload.ts";
import { inOrder, kindOf, newestOf, slotIds } from "../state/slots.ts";
import { mechanicsOf, trustOf } from "../hud/counters.ts";
import { actWord, HUD_MENU, HUD_SAY, KIND_NAMES, MENU, PAGE_NAMES, playedWord, SAY, slotWord, TAKES, whenWord, type HudMenuId, type MenuId } from "../words.ts";
import { prefRows } from "./prefs.ts";

// WHAT IS ON A PAGE (spark game-engine WP-B2), pure: the words, pictures and states of every page as data, in the terms of
// SHELL_TREE. ./Shell.tsx draws it and knows no page; a stylesheet places it and knows no word.

export type Said = { readonly speaker?: string; readonly text: string };
export type ShellItem = {
  readonly id: string;
  /** What a screen reader says, whatever a stylesheet hides. */
  readonly name: string;
  readonly label: string;
  readonly pic?: string;
  readonly mark?: string;
  readonly note?: string;
  readonly said?: readonly Said[];
  readonly chose?: string;
  readonly facts?: readonly string[];
  /** A preference: its steps and the one it stands at. */
  readonly steps?: readonly string[];
  readonly on?: number;
  readonly blank?: true;
  readonly kind?: EndingKind;
};
export type PageView = {
  readonly page: ShellPage;
  readonly name: string;
  readonly count?: string;
  readonly now?: Said;
  /** The scene the play stands in; on the title page the cover's. */
  readonly here?: string;
  readonly items: readonly ShellItem[];
  /** The item in hand as the page opens. */
  readonly start: number;
  readonly ok?: string;
  /** Whether the way back stands among the cues: the title has none, and the pause has Resume. */
  readonly back: boolean;
};

export type PageInput = {
  readonly game: PlayerGame;
  readonly media: MediaResolver;
  readonly play?: Play | undefined;
  readonly saves: readonly GameSave[];
  /** Slots whose save this player cannot read. */
  readonly unread: readonly string[];
  readonly profile: Profile;
  readonly prefs: Prefs;
};

/** Files, not slots: an item on the save page and one on the load page. */
export const FILE_ITEM = "file";
/** As wide as an item is drawn at the most: a door two thirds of a full-size frame. */
const ITEM_PX = 1280;

const picOf = (i: PageInput, s: PlayerScreen | undefined, width?: number): { readonly pic?: string } => {
  const sha = s === undefined ? undefined : pictureOf(s);
  const pic = sha === undefined ? undefined : i.media(sha, "picture", width);
  return pic === undefined ? {} : { pic };
};
const small = (i: PageInput, s: PlayerScreen | undefined): { readonly pic?: string } => picOf(i, s, ITEM_PX);
const placeOf = (g: PlayerGame, s: PlayerScreen): string => g.locations.find((l) => l.id === s.locationId)?.name ?? "";
const joined = (...w: readonly (string | undefined)[]): string => w.filter((x) => x !== undefined && x !== "").join(", ");

/** The line a play stands on; with every line read, the last one. */
export function lineNow(g: PlayerGame, p: Play | undefined): Said | undefined {
  const at = standing(g, p);
  const l = at?.line ?? at?.lines.at(-1);
  if (l === undefined) return undefined;
  const speaker = speakerOf(g, l.roleId);
  return { ...(speaker === undefined ? {} : { speaker }), text: l.text };
}

/* ── one page each ───────────────────────────────────────────────────────── */

const entry = (id: MenuId, more: Omit<ShellItem, "id" | "name" | "label"> = {}): ShellItem => ({ id, label: MENU[id], name: joined(MENU[id], more.note), ...more });
/** An entry a mechanic adds (../hud): taken by the player's frame, never opened as a page of the shell. */
const hudEntry = (id: HudMenuId, more: Omit<ShellItem, "id" | "name" | "label"> = {}): ShellItem => ({ id, label: HUD_MENU[id], name: joined(HUD_MENU[id], more.note), ...more });
const note = (n: string | undefined): { readonly note?: string } => (n === undefined || n === "" ? {} : { note: n });

const endingsOf = (g: PlayerGame): readonly PlayerScreen[] => g.screens.filter((s) => s.ending !== undefined);
const seenOf = (i: PageInput): readonly PlayerScreen[] => {
  const seen = new Set(i.profile.screens);
  return i.game.screens.filter((s) => seen.has(s.id) && pictureOf(s) !== undefined);
};

function titleItems(i: PageInput): readonly ShellItem[] {
  const g = i.game;
  const newest = newestOf(i.saves);
  const held = i.play === undefined ? undefined : standing(g, i.play)?.screen;
  const on = held ?? (newest === undefined ? undefined : standing(g, reconcile(newest, g).play)?.screen);
  const cover = coverOf(g);
  const met = endingsOf(g).filter((s) => i.profile.endings.includes(s.id));
  const seen = seenOf(i);
  // Each entry its own picture: from what was seen, and before anything was, the story's first scenes.
  const opening = g.screens.filter((s) => pictureOf(s) !== undefined).slice(0, 6);
  const some = (share: number, first: number): PlayerScreen | undefined => seen[Math.floor(seen.length * share)] ?? opening[first] ?? cover;
  const own = inOrder(i.saves).filter((s) => kindOf(s.slot) === "hand").at(-1);
  return [
    ...(held === undefined && newest === undefined ? [] : [entry("continue", { ...note(on?.title), ...small(i, on ?? cover) })]),
    entry("new", { ...note(screenOf(g, g.start)?.title), ...small(i, screenOf(g, g.start)) }),
    entry("load", { ...note(i.saves.length === 0 ? undefined : String(i.saves.length)), ...small(i, screenOf(g, own?.screenId) ?? some(0.5, 1)) }),
    ...(endingsOf(g).length === 0 ? [] : [entry("endings", { note: `${met.length} / ${endingsOf(g).length}`, ...small(i, met.at(-1) ?? some(0.8, 2)) })]),
    ...(seen.length === 0 ? [] : [entry("gallery", { note: `${seen.length} / ${g.screens.length}`, ...small(i, some(0.33, 3)) })]),
    entry("prefs", small(i, some(0.66, 4))),
  ];
}

function menuItems(i: PageInput): readonly ShellItem[] {
  const g = i.game;
  const here = standing(g, i.play)?.screen;
  const before = screenOf(g, i.play?.walk.at(-2)?.screen);
  const newest = newestOf(i.saves);
  return [
    entry("resume", { ...note(here?.title), ...small(i, here) }),
    entry("save", small(i, here)),
    entry("load", { ...note(i.saves.length === 0 ? undefined : String(i.saves.length)), ...small(i, screenOf(g, newest?.screenId) ?? here) }),
    entry("history", { ...note(before?.title), ...small(i, before ?? here) }),
    ...(trustOf(g, i.play === undefined ? undefined : standing(g, i.play)?.step.flags).length === 0 ? [] : [hudEntry("trust", small(i, here))]),
    ...(mechanicsOf(g)?.flowchart === undefined ? [] : [hudEntry("routes", { note: `${i.profile.screens.length} / ${g.screens.length}`, ...small(i, here) })]),
    entry("prefs", small(i, here)),
    entry("title", small(i, coverOf(g))),
  ];
}

/** A save as it would load: read against the story as it is now, so what is shown is where it lands. */
function slotItem(i: PageInput, s: GameSave): ShellItem {
  const p = reconcile(s, i.game).play;
  const at = standing(i.game, p)?.screen;
  const mark = slotWord(s.slot, kindOf(s.slot));
  const line = lineNow(i.game, p);
  const when = whenWord(s.at);
  return {
    id: s.slot,
    mark,
    label: at?.title ?? s.screenId,
    name: joined(mark, at?.title ?? s.screenId, when),
    ...note(at === undefined ? undefined : [actWord(actOf(at.id)), placeOf(i.game, at)].filter((w) => w !== "").join(" · ")),
    ...small(i, at),
    ...(line === undefined ? {} : { said: [line] }),
    facts: [when, playedWord(s.playMs)],
  };
}

function saveItems(i: PageInput): readonly ShellItem[] {
  const held = new Map(i.saves.map((s) => [s.slot, s]));
  const slots = slotIds("hand").map((id): ShellItem => {
    const s = held.get(id);
    if (s !== undefined) return slotItem(i, s);
    return i.unread.includes(id) ? { id, mark: id, label: SAY.newer, name: joined(id, SAY.newer) } : { id, mark: id, label: "", name: joined(id, SAY.empty), blank: true };
  });
  return i.saves.length === 0 ? slots : [...slots, { id: FILE_ITEM, label: SAY.toFile, name: SAY.toFile, note: String(i.saves.length), ...small(i, coverOf(i.game)) }];
}

const endingItems = (i: PageInput): readonly ShellItem[] =>
  endingsOf(i.game).map((s): ShellItem =>
    s.ending !== undefined && i.profile.endings.includes(s.id)
      ? { id: s.id, mark: KIND_NAMES[s.ending.kind], label: s.ending.name, name: s.ending.name, kind: s.ending.kind, ...note(placeOf(i.game, s)), ...small(i, s) }
      : { id: s.id, label: "", name: SAY.notMet, blank: true },
  );

const galleryItems = (i: PageInput): readonly ShellItem[] => seenOf(i).map((s) => ({ id: s.id, mark: actWord(actOf(s.id)), label: s.title, name: s.title, ...note(placeOf(i.game, s)), ...small(i, s) }));

function historyItems(i: PageInput): readonly ShellItem[] {
  if (i.play === undefined) return [];
  const entries = historyOf(i.game, i.play);
  return i.play.walk.flatMap((st, step): readonly ShellItem[] => {
    const s = screenOf(i.game, st.screen);
    if (s === undefined) return [];
    const mine = entries.filter((e) => e.step === step);
    const said = mine.flatMap((e): readonly Said[] => {
      if (e.kind !== "line") return [];
      const speaker = speakerOf(i.game, e.roleId);
      return [{ ...(speaker === undefined ? {} : { speaker }), text: e.text }];
    });
    const chose = mine.find((e) => e.kind === "choice");
    return [{ id: String(step), mark: actWord(actOf(s.id)), label: s.title, name: s.title, ...note(placeOf(i.game, s)), ...small(i, s), said, ...(chose?.kind === "choice" ? { chose: chose.roll === undefined ? chose.label : `${chose.label} · ${chose.roll.ok ? HUD_SAY.success : HUD_SAY.failure}` } : {}) }];
  });
}

const prefItems = (i: PageInput): readonly ShellItem[] => prefRows(i.prefs, i.game).map((r) => ({ id: r.id, label: r.name, name: r.name, steps: r.steps, on: r.at }));

export function pageView(page: ShellPage, i: PageInput): PageView {
  const g = i.game;
  const items =
    page === "title" ? titleItems(i)
    : page === "menu" ? menuItems(i)
    : page === "load" ? [...inOrder(i.saves).map((s) => slotItem(i, s)), { id: FILE_ITEM, label: SAY.fromFile, name: SAY.fromFile, ...small(i, coverOf(g)) }]
    : page === "save" ? saveItems(i)
    : page === "history" ? historyItems(i)
    : page === "prefs" ? prefItems(i)
    : page === "endings" ? endingItems(i)
    : galleryItems(i);
  const seen = items.filter((x) => x.blank !== true && x.id !== FILE_ITEM).length;
  const count =
    page === "endings" || page === "save" ? `${seen} / ${items.filter((x) => x.id !== FILE_ITEM).length}`
    : page === "gallery" ? `${seen} / ${g.screens.length}`
    : page === "load" || page === "history" ? String(seen)
    : undefined;
  const now = page === "menu" || page === "prefs" ? lineNow(g, i.play) : undefined;
  const here = picOf(i, (page === "title" ? undefined : standing(g, i.play)?.screen) ?? coverOf(g)).pic;
  const ok = TAKES[page];
  return {
    page,
    name: page === "title" ? g.title : PAGE_NAMES[page],
    ...(count === undefined ? {} : { count }),
    ...(now === undefined ? {} : { now }),
    ...(here === undefined ? {} : { here }),
    items,
    start: page === "history" ? Math.max(0, items.length - 1) : 0,
    ...(ok === undefined ? {} : { ok }),
    back: page !== "title" && page !== "menu",
  };
}
