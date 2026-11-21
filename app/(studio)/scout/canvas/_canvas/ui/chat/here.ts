// WHERE THE PERSON STANDS WHEN THEY SEND (spark canvas-agent): the view only the browser holds, as the `here` of
// their turn (the /audio `mix` precedent) - the level and the camera, what is selected (by its scene key), whether
// its sheet is open, the lens, and the surface over the map with the production a street shows.

import { placeKey } from "../../../_agent/place.ts";
import type { Here, PlaceRef } from "../../../_agent/kinds.ts";
import type { Hit } from "../../scene/types.ts";
import type { CanvasStore } from "../../store.ts";
import { levelOf } from "../../tables.ts";

/** A selection's place: a weir stands for its scope; a station or a note's flag has no key. */
function selKey(h: Hit | null): PlaceRef | null {
  if (h === null || h.type === "station" || h.type === "note") return null;
  return placeKey(h.type === "block" ? h.scope : h);
}

export function hereOf(st: CanvasStore): Here {
  const { cam, surface } = st.ui;
  return {
    level: levelOf(cam.z),
    cam: { x: Math.round(cam.x), y: Math.round(cam.y), z: Math.round(cam.z * 1000) / 1000 },
    sel: selKey(st.ui.sel),
    sheet: st.ui.sheetOpen,
    lens: st.ui.lens,
    ...(surface === null ? {} : { surface: surface.kind }),
    ...(surface?.kind === "street" ? { production: surface.production } : {}),
  };
}
