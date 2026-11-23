// A GAME'S LOOK AS THE ROOM READS IT (spark games S3 P0), for both sides: the game's own `look` when it holds one,
// else the fixture proposals (./fixtureLook.ts) MARKED `source: "fixture"` - so a surface can say that what it shows
// is a stand-in, never the agent's answer. The door does not admit `look` yet, so today every game reads `fixture`.
//
// The first art style of a fixture look is the game's ACTUAL look - the picked concept's words - with one pictured
// screen as its sample (the start when it is drawn, else the first drawn screen): that picture exists. The others
// carry no sample: nothing was drawn for them. A sample's picture is resolved like any other (`present`).
import type { Game } from "@gt/domain/game";
import type { ArtStyle } from "@gt/domain/gameLook";

import { FIXTURE_LOOKS } from "./fixtureLook.ts";
import type { RoomArt, RoomLook, RoomPicture } from "./types.ts";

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
  return { id: "art-own", name: concept.title, look: concept.look, ...(sample === undefined ? {} : { sampleScreenId: sample.screenId, sampleSha: sample.sha }) };
}

export function lookOf(g: Game, picture: (sha: string) => RoomPicture): RoomLook {
  const withSample = (a: ArtStyle): RoomArt => (a.sampleSha === undefined ? a : { ...a, sample: picture(a.sampleSha) });
  const held = g.look;
  if (held !== undefined && ((held.hud?.length ?? 0) > 0 || (held.art?.length ?? 0) > 0)) {
    return {
      source: "game",
      hud: held.hud ?? [],
      art: (held.art ?? []).map(withSample),
      ...(held.pickedHud === undefined ? {} : { pickedHud: held.pickedHud }),
      ...(held.pickedArt === undefined ? {} : { pickedArt: held.pickedArt }),
    };
  }
  const own = ownArt(g);
  const proposed = FIXTURE_LOOKS[g.slug];
  return { source: "fixture", hud: proposed?.hud ?? [], art: [...(own === undefined ? [] : [own]), ...(proposed?.art ?? [])].map(withSample) };
}
