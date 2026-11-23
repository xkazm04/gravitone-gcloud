// THE ROOM'S CONTENT KEYS (the owner, 2026-11-23: "the full timeline tree is re-rendering each couple of seconds ... it
// should stay stable"). Every re-read of the server (the live feed, the backstop, an act's refresh) hands the client
// island a freshly deserialised RoomView and RoomLive: new objects with the same content. The room keeps the objects
// it already holds while the key is unchanged (../_room/steady.ts), so the model, the ribbon's canvas and the stage's
// cards are rebuilt only when the game itself moved.
//
// The key is the game's `updatedAt` and a digest of the whole serialised read: the view also carries what the game's
// stamp does not move (a picture's bytes reaching this device, a read-only owner, the validator's findings), so the
// stamp alone would hold a stale view. The read is built in one fixed order on the server, so equal content
// serialises equally.
import { createHash } from "node:crypto";

import type { RoomView } from "../../_port/types.ts";
import type { RoomLive } from "./types.ts";

export type RoomKeys = { readonly view: string; readonly live: string };

const digest = (v: unknown): string => createHash("sha1").update(JSON.stringify(v)).digest("base64url");

export const roomKeys = (view: RoomView, live: RoomLive): RoomKeys => ({ view: `${view.game.updatedAt}:${digest(view)}`, live: digest(live) });
