// The /games real side: the games root (GAMES_STORE_DIR, else foundry-out/games) read folder by folder through the
// store's door. A picture's bytes are looked up in the kernel blob store beside the store file, without opening it:
// a game imported read-only from another device holds shas whose bytes may live only there.
import { statSync } from "node:fs";

import { FoundryError } from "@/lib/foundry/runStore";
import { gameCasting, type GameCasting } from "@/lib/games/castRead";
import { listGames, ownedOf, readGame } from "@/lib/games/store";
import { blobRootOf, kernel, storeLocation } from "@/lib/kernelStore";
import { NARRATOR, type Game } from "@gt/domain/game";
import type { ShellStyle } from "@gt/domain/gameLook";
import { blobStore } from "@gt/kernel/blob";

import { shellIn } from "./look.ts";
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

/** The game, or undefined for one that does not exist. */
async function held(slug: string): Promise<Game | undefined> {
  try {
    return await readGame(slug);
  } catch (e) {
    if (e instanceof FoundryError && e.status === 404) return undefined;
    throw e;
  }
}

async function room(slug: string): Promise<RoomView | undefined> {
  const g = await held(slug);
  return g === undefined ? undefined : buildRoom(g, "real", presentHere(), await ownedOf(g));
}

async function shell(slug: string, id: string): Promise<ShellStyle | undefined> {
  const g = await held(slug);
  return g === undefined ? undefined : shellIn(g, id);
}

async function casting(slug: string, roleId: string): Promise<GameCasting | undefined> {
  const g = await held(slug);
  if (g === undefined || (roleId !== NARRATOR && !g.roles.some((r) => r.id === roleId))) return undefined;
  const k = kernel();
  if (!k.ok) throw k.error;
  const c = gameCasting(k.value.store, g, roleId);
  if (!c.ok) throw c.error;
  return c.value;
}

export const realGames: GamesPort = { listGames: list, room, shell, casting };
