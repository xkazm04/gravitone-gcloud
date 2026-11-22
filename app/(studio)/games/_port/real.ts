// The /games real side: the games root (GAMES_STORE_DIR, else foundry-out/games) read folder by folder through the
// store's door. A picture's bytes are looked up in the kernel blob store beside the store file, without opening it:
// a game imported read-only from another device holds shas whose bytes may live only there.
import { statSync } from "node:fs";

import { FoundryError } from "@/lib/foundry/runStore";
import { listGames, readGame } from "@/lib/games/store";
import { blobRootOf, storeLocation } from "@/lib/kernelStore";
import { blobStore } from "@gt/kernel/blob";

import { buildRoom, rowOf, type Present } from "./room.ts";
import type { GameRow, GamesPort, RoomView } from "./types.ts";

function presentHere(): Present {
  const blobs = blobStore(blobRootOf({ location: storeLocation() }));
  const seen = new Map<string, boolean>();
  return (sha) => {
    const held = seen.get(sha);
    if (held !== undefined) return held;
    const at = blobs.pathOf({ sha256: sha, bytes: 0, mime: "image/png" });
    const here = at.ok && statSync(at.value, { throwIfNoEntry: false })?.isFile() === true;
    seen.set(sha, here);
    return here;
  };
}

async function list(): Promise<readonly GameRow[]> {
  const present = presentHere();
  const rows = await Promise.all((await listGames()).map(async (s) => rowOf(await readGame(s.slug), present)));
  return rows;
}

async function room(slug: string): Promise<RoomView | undefined> {
  try {
    return buildRoom(await readGame(slug), "real", presentHere());
  } catch (e) {
    if (e instanceof FoundryError && e.status === 404) return undefined;
    throw e;
  }
}

export const realGames: GamesPort = { listGames: list, room };
