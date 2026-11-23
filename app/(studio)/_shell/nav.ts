// THE STUDIO'S SECTIONS - one closed list the header draws and the kit reads (app-shell
// navigation-model: one registry carries label, order and reachability; active state is
// derived from the URL, never stored).
//
// The prototype's header (shell.js `NAV`) listed nine entries with Board, Runs and Calendar
// beside the pages; in the rebuild those are a sheet over the Floor, a Projects view and the
// Floor's rail (plan §2.1), so the header names pages only. Kit moves to the right edge as
// the prototype's `.kit-link` did.
//
// `built: false` draws a disabled link, never a dead one. A section whose route does not
// exist yet must not be a destination: a 404 behind a nav entry is the "hidden entry with a
// reachable destination" app-shell entitlement-gating forbids, from the other side. The
// Floor (Phase 3, `/floor`, plan §8.6) and the Ledger (Phase 2) flipped to `built: true` in
// the changes that shipped their pages. Every section is a (studio) route since Phase 6 wave C
// retired v1's pages, so none is a link out of this world any more.

import { SCOUT_PILE_SOURCES } from "./facts.ts";

export type Section = {
  readonly id: "floor" | "projects" | "runs" | "scout" | "reels" | "games" | "library" | "audio" | "ledger" | "kit";
  readonly label: string;
  readonly href: string;
  readonly built: boolean;
  /** Draws a separator before this entry (the prototype's `["sep"]` rows). */
  readonly group: "hub" | "work" | "record" | "system";
};

export const SECTIONS: readonly Section[] = [
  { id: "floor", label: "Floor", href: "/floor", built: true, group: "hub" },
  { id: "projects", label: "Projects", href: "/projects", built: true, group: "work" },
  // Runs is a Projects view (plan §2.1) the prototype's header also named on its own; it is
  // built in Phase 2 at /projects/runs while /projects is still v1's list.
  { id: "runs", label: "Runs", href: "/projects/runs", built: true, group: "work" },
  // The Scout module (operator, 2026-10-23: "add item in header menu to access the route"): /scout is the
  // decision graph over every night and seed batch, linking the packets waiting for triage (../scout/page.tsx).
  { id: "scout", label: "Scout", href: "/scout", built: true, group: "work" },
  // The reel studio (spark reel-studio, owner 2026-11-18: "new /reels route, own nav section"): a stat reel from a
  // question to its Calendar slot - the films, their review and the steps that move them (../reels/page.tsx).
  { id: "reels", label: "Reels", href: "/reels", built: true, group: "work" },
  // The game studio (spark games, the operator: "new route /games with game project management"): a decision story
  // from three concepts to a playable game - its screens, pictures, cast and lines (../games/page.tsx).
  { id: "games", label: "Games", href: "/games", built: true, group: "work" },
  { id: "library", label: "Library", href: "/library", built: true, group: "record" },
  { id: "audio", label: "Audio", href: "/audio", built: true, group: "record" },
  { id: "ledger", label: "Ledger", href: "/ledger", built: true, group: "record" },
  { id: "kit", label: "Kit", href: "/kit", built: true, group: "system" },
];

/** A scout night's or seed batch's packet address: the sources are facts.ts SCOUT_PILE_SOURCES, the one set. */
const SCOUT_PACKET = new RegExp(`^/board/pkt(:|%3A)(${[...SCOUT_PILE_SOURCES].join("|")})(:|%3A)`);

/** The section a pathname is in: the longest href that prefixes it on a segment boundary. */
export function sectionOf(pathname: string): Section["id"] | null {
  // A scout night's packet and a seed batch's live on the Board's address, and are the Scout section's pages.
  if (SCOUT_PACKET.test(pathname)) return "scout";
  let best: Section | null = null;
  for (const s of SECTIONS) {
    const hit = pathname === s.href || pathname.startsWith(`${s.href}/`);
    if (hit && (best === null || s.href.length > best.href.length)) best = s;
  }
  return best?.id ?? null;
}
