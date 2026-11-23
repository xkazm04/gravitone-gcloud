// A GAME'S LOOK AS THE ROOM READS IT (spark games S3), for both sides, and THE ONE PLACE its rule lives: the game's
// own `look` when it holds one (`source: "game"`), else the fixture proposals (./fixtureLook.ts) MARKED
// `source: "fixture"` - so a surface can say that what it shows is a stand-in, never the agent's answer. The owner's
// acts (lib/games/look.ts) start from `shownLook`, so the first pick on a game that holds no look writes down the
// stand-ins it was made among, and from then on the game reads `game`.
//
// WHOSE EACH ITEM IS (`origin`): a stand-in stays a stand-in once written down - it is tagged `fixture` on its own
// strip and input until the agent's proposals replace it; only an item whose origin is `agent` or `owner` drops the
// tag (`standInOf`). The game's own look (`art-own`, the picked concept's words) is the agent's.
//
// The first art style of a fixture look is the game's ACTUAL look - the picked concept's words - with one pictured
// screen as its sample (the start when it is drawn, else the first drawn screen): that picture exists. The others
// carry no sample: nothing was drawn for them. A sample's picture is resolved like any other (`present`).
import type { Game } from "@gt/domain/game";
import { HUD_ORNAMENT_SLOTS, OWN_ART, type ArtStyle, type GameLook, type HudStyle } from "@gt/domain/gameLook";
import { holdsLook } from "@gt/domain/gameLookActs";

import { FIXTURE_LOOKS } from "./fixtureLook.ts";
import { pictureUrl, type HudOrnamentUrls, type RoomArt, type RoomHud, type RoomLook, type RoomPicture } from "./types.ts";

/** The screen shown first of a game's pictures, and its shown variant's blob: the start, else the first drawn. */
function sampleOf(g: Game): { readonly screenId: string; readonly sha: string } | undefined {
  const drawn = (id: string | undefined): { readonly screenId: string; readonly sha: string } | undefined => {
    const s = g.screens.find((x) => x.id === id);
    const v = s?.image?.variants.find((x) => x.id === s.image?.picked) ?? s?.image?.variants[0];
    return s === undefined || v === undefined ? undefined : { screenId: s.id, sha: v.blobSha };
  };
  return drawn(g.start) ?? g.screens.map((s) => drawn(s.id)).find((x) => x !== undefined);
}

/** The game's own look as an art style, sampled on a screen already drawn. */
export function ownArt(g: Game): ArtStyle | undefined {
  const concept = g.concepts.find((c) => c.picked === true) ?? g.concepts[0];
  if (concept === undefined) return undefined;
  const sample = sampleOf(g);
  return { id: OWN_ART, name: concept.title, origin: "agent", look: concept.look, ...(sample === undefined ? {} : { sampleScreenId: sample.screenId, sampleSha: sample.sha }) };
}

/** Whether the game holds a look of its own: a proposal of either kind (the rule is the domain's, shared with the jobs
 *  that land a sample or an ornament on a look the game has not written down yet). */
export { holdsLook };

/** The look as the room shows it, and whose: the game's own, else the fixture's stand-ins (no picks). */
export function shownLook(g: Game): { readonly source: RoomLook["source"]; readonly look: GameLook } {
  if (holdsLook(g)) return { source: "game", look: g.look ?? {} };
  const own = ownArt(g);
  const proposed = FIXTURE_LOOKS[g.slug];
  return { source: "fixture", look: { hud: proposed?.hud ?? [], art: [...(own === undefined ? [] : [own]), ...(proposed?.art ?? [])] } };
}

/** The rule for the `fixture` tag, per item: an item is a stand-in unless its origin is the agent's or the owner's. */
export const isStandIn = (x: { readonly origin: ArtStyle["origin"] }): boolean => x.origin !== "agent" && x.origin !== "owner";

/** The ids the desk tags `fixture`, HUD and art apart. */
export function standInOf(l: GameLook): RoomLook["standIn"] {
  return { hud: (l.hud ?? []).filter(isStandIn).map((h) => h.id), art: (l.art ?? []).filter(isStandIn).map((a) => a.id) };
}

export function lookOf(g: Game, picture: (sha: string) => RoomPicture): RoomLook {
  const withSample = (a: ArtStyle): RoomArt => (a.sampleSha === undefined ? a : { ...a, sample: picture(a.sampleSha) });
  // A HUD's ornaments (S3 WP-L3) resolved like any picture: a slot whose bytes are not here is left out, so the frame
  // draws its parametric part there rather than a broken image.
  const withOrnaments = (h: HudStyle): RoomHud => {
    const urls: Record<string, string> = {};
    for (const slot of HUD_ORNAMENT_SLOTS) {
      const sha = h.ornaments?.[slot]?.blobSha;
      const url = sha === undefined ? undefined : pictureUrl(picture(sha), 640);
      if (url !== undefined) urls[slot] = url;
    }
    return Object.keys(urls).length === 0 ? h : { ...h, ornamentUrls: urls as HudOrnamentUrls };
  };
  const { source, look } = shownLook(g);
  return {
    source,
    standIn: standInOf(look),
    hud: (look.hud ?? []).map(withOrnaments),
    art: (look.art ?? []).map(withSample),
    ...(look.pickedHud === undefined ? {} : { pickedHud: look.pickedHud }),
    ...(look.pickedArt === undefined ? {} : { pickedArt: look.pickedArt }),
  };
}
