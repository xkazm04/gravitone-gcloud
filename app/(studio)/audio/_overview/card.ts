// One overview card's data (spark audio-compose-unify WP1): the room from the column's model, what comes out of it
// (./outcomes.ts) and what is in it now (./roomState.ts; null when its read failed - the card draws no foot).
import type { RoomGlyphName } from "@gt/ui/components/glyph/RoomGlyph.tsx";

import type { RoomState } from "./roomState.ts";

export type RoomCardData = {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly glyph?: RoomGlyphName;
  readonly outcome: string;
  readonly state: RoomState | null;
};
export type RoomGroupData = { readonly id: string; readonly label: string; readonly items: readonly RoomCardData[] };
