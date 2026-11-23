// THE GAMES' CONTEXT COLUMN, as the shell's model (../../_shell/navModel.ts Rooms): the overview and a new game as
// rooms, then every game the side holds, each one link to its room with its screens counted.
import type { NavItem, Rooms } from "../../_shell/navModel.ts";
import type { GameStage } from "@gt/domain/game";

import { workHref } from "./facts.ts";

export type ColumnGame = { readonly slug: string; readonly title: string; readonly stage: GameStage; readonly screens: number };

export function gamesRooms(at: "all" | "new", games: readonly ColumnGame[]): Rooms {
  const base: NavItem[] = [
    { id: "all", label: "Games", href: "/games", glyph: "overview", current: at === "all" },
    { id: "new", label: "New", href: "/games/new", glyph: "compose", current: at === "new" },
  ];
  const list = games.map((g): NavItem => ({ id: g.slug, label: g.title, href: workHref(g), glyph: "graph", current: false, ...(g.screens > 0 ? { tally: { value: g.screens, label: "screens" } } : {}) }));
  return {
    title: "Games",
    rooms: base,
    groups: [{ id: "games", label: null, items: base }, ...(list.length === 0 ? [] : [{ id: "list", label: "Games", items: list }])],
    stages: null,
    kinds: null,
  };
}
