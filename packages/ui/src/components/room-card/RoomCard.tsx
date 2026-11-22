// A ROOM'S CARD (spark audio-compose-unify WP1; prototype audio-entry, the owner's pick 2026-11-22: Console). A glass
// tile that opens a room: its mark and word leading, the line of what comes out of it in body text, and what is in
// it now in a foot under a hairline, like a channel strip's readout. The audio desk's overview draws one per room.
//
// The outcome line is the WORK's subject ("A reference song becomes five covers"), held to twelve words: a literal by
// the type (../hint/words.ts `TwelveWords`), a computed string by the caller's test through `hintWords`. There is no
// other text slot - a card that needs a paragraph is a room with a bad line (CLAUDE.md, "a container with a slot for
// a paragraph will be handed a paragraph").
//
// The foot is the caller's (a count, the newest work, an honest absence); absent, the card draws no foot and no
// hairline, and the outcome line takes the height, so a room whose read failed leaves no hole in the grid.
//
// A link the kit cannot route: @gt/ui does not import next/link, so the card is a plain anchor (a full load), and a
// caller that routes client-side passes `onOpen` - called on a plain click only (../link/plain.ts), a modified or
// middle click stays the browser's. With no `onOpen` the anchor carries no handler, so a server component may draw it.
import type { MouseEvent, ReactNode } from "react";

import { RoomGlyph, type RoomGlyphName } from "../glyph/RoomGlyph.tsx";
import type { TwelveWords } from "../hint/words.ts";
import { plainClick } from "../link/plain.ts";
import s from "./RoomCard.module.css";

export type RoomCardProps<S extends string> = {
  readonly href: string;
  readonly name: string;
  readonly glyph?: RoomGlyphName;
  /** What comes out of the room, the work its subject; at most twelve words. */
  readonly outcome: S;
  /** What is in the room now; absent: no foot. */
  readonly state?: ReactNode;
  /** A plain click, for a caller that routes client-side. */
  readonly onOpen?: (href: string) => void;
  /** `data-room`: the caller's id for the room (tests and the dev inspector find a card by it). */
  readonly room?: string;
} & TwelveWords<S>;

export function RoomCard<const S extends string>({ href, name, glyph, outcome, state, onOpen, room }: RoomCardProps<S>) {
  return (
    <a
      className={s.card}
      href={href}
      data-component="RoomCard"
      data-room={room}
      {...(onOpen !== undefined
        ? {
            onClick: (e: MouseEvent<HTMLAnchorElement>) => {
              if (!plainClick(e)) return;
              e.preventDefault();
              onOpen(href);
            },
          }
        : {})}
    >
      <span className={s.top}>
        {glyph !== undefined && <RoomGlyph name={glyph} className={s.mark} />}
        <span className={s.name}>{name}</span>
      </span>
      {outcome.trim() !== "" && <span className={s.outcome}>{outcome}</span>}
      {state !== undefined && state !== null && <span className={s.foot}>{state}</span>}
    </a>
  );
}
