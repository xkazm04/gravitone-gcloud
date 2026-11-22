// One overview card's data, the same for every look (prototype audio-entry).
import type { RoomGlyphName } from "@gt/ui/components/glyph/RoomGlyph.tsx";

import type { RoomState } from "./states.ts";

export type RoomCardData = {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly glyph?: RoomGlyphName;
  readonly outcome: string | null;
  readonly state: RoomState | null;
};
export type RoomGroupData = { readonly id: string; readonly label: string; readonly items: readonly RoomCardData[] };
