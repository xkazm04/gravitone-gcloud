// WHAT THE PLAYER READS (spark games S2 WP6b; the player over the room since S3 P0): the game cut down to what a
// player meets - each screen's picture, what happens, its lines in order with the take each plays, its choices with
// their `when` and `sets`, its ending - with every picture and take resolved to an address on this device or to
// nothing. Pure: the room builds it from the RoomView it already holds; the variants' prompts, refs and drift stay behind.
//
// A TAKE'S ADDRESS is the blob route without a type (a take is mpeg from the vendor, wav from a dry run; the browser
// reads which). The fixture side holds no bytes, so its takes have none; on the real side a take whose bytes are not
// here fails to load and the player reads the line as text.
import { NARRATOR, type Assign, type Choice, type Ending, type Flag, type Route } from "@gt/domain/game";
import { playedTake } from "@gt/domain/gameRoom";

import { pictureUrl, type RoomView } from "../../_port/types.ts";

export type PlayLine = {
  readonly id: string;
  /** A role id, or NARRATOR. */
  readonly roleId: string;
  readonly speaker: string;
  readonly narrator: boolean;
  readonly text: string;
  readonly direction?: string;
  /** Whether the line has a take at all; `take` is its address, when its bytes can be asked for here. */
  readonly taken: boolean;
  readonly take?: string;
};

export type PlayScreen = {
  readonly id: string;
  readonly title: string;
  readonly happens: string;
  readonly place: string;
  /** Roles on screen, the foreground first. */
  readonly roleIds: readonly string[];
  readonly beat: number;
  readonly act: number;
  /** The picture's blob address (Plate asks its width); absent when not drawn or not here. */
  readonly picture?: string;
  readonly drawn: boolean;
  readonly lines: readonly PlayLine[];
  readonly choices: readonly Choice[];
  readonly ending?: Ending;
  readonly sets?: readonly Assign[];
  readonly next?: readonly Route[];
};

export type PlayView = {
  readonly slug: string;
  readonly title: string;
  readonly side: RoomView["side"];
  readonly start?: string;
  readonly flags: readonly Flag[];
  readonly screens: readonly PlayScreen[];
  /** Beats on the longest path. */
  readonly longest: number;
  /** Where a picture whose bytes are not here was drawn. */
  readonly elsewhere: string;
  readonly owner?: string;
};

const takeUrl = (sha: string): string | undefined => (/^[0-9a-f]{64}$/.test(sha) ? `/api/blob/${sha}` : undefined);

export function playView(v: RoomView): PlayView {
  const g = v.game;
  const role = new Map(g.roles.map((r) => [r.id, r.name]));
  const place = new Map(g.locations.map((l) => [l.id, l.name]));
  const room = new Map(v.screens.map((s) => [s.id, s]));
  const owner = v.readOnly === undefined ? undefined : (v.readOnly.ownerName ?? v.readOnly.owner);
  const screens = g.screens.map((s): PlayScreen => {
    const r = room.get(s.id);
    const pic = pictureUrl(r?.picture);
    const lines = s.lines.map((l): PlayLine => {
      const t = playedTake(l);
      const take = v.side === "real" && t !== undefined ? takeUrl(t.blobSha) : undefined;
      return {
        id: l.id,
        roleId: l.roleId,
        speaker: l.roleId === NARRATOR ? "Narrator" : (role.get(l.roleId) ?? l.roleId),
        narrator: l.roleId === NARRATOR,
        text: l.text,
        ...(l.direction === undefined ? {} : { direction: l.direction }),
        taken: t !== undefined,
        ...(take === undefined ? {} : { take }),
      };
    });
    return {
      id: s.id,
      title: s.title,
      happens: s.happens,
      place: place.get(s.locationId) ?? s.locationId,
      roleIds: s.roleIds,
      beat: r?.beat ?? 0,
      act: r?.act ?? 1,
      ...(pic === undefined ? {} : { picture: pic }),
      drawn: r?.picture !== undefined,
      lines,
      choices: s.choices,
      ...(s.ending === undefined ? {} : { ending: s.ending }),
      ...(s.sets === undefined ? {} : { sets: s.sets }),
      ...(s.next === undefined ? {} : { next: s.next }),
    };
  });
  return {
    slug: g.slug,
    title: g.title,
    side: v.side,
    ...(g.start === undefined ? {} : { start: g.start }),
    flags: g.flags,
    screens,
    longest: v.longest,
    elsewhere: owner === undefined ? "not on this device" : `drawn on ${owner}`,
    ...(owner === undefined ? {} : { owner }),
  };
}
