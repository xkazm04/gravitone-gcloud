// /games - the game studio's overview (spark games S2 WP6b): every decision story the side holds, in the direction the
// address names (./_overview). A Server Component: the games are read here through ./_port (the fixture universe, or
// the games root folder by folder) and reduced to what the views draw; only the atlas's ribbons cross to the client.
// A read that fails draws the store's own sentence.
import type { Metadata } from "next";
import { connection } from "next/server";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { ContextColumn } from "../_shell/ContextColumn.tsx";
import { serverGames } from "./_port/port.ts";
import type { RoomView } from "./_port/types.ts";
import { atlasShape } from "./_overview/atlasShape.ts";
import { byOwnerNeed, byPicture, overviewGame } from "./_overview/facts.ts";
import { Overview, viewOf } from "./_overview/Overview.tsx";
import { gamesRooms } from "./_overview/rooms.ts";
import o from "./_overview/overview.module.css";

export const metadata: Metadata = { title: "Gravitone · Games" };

async function readRooms(): Promise<readonly RoomView[]> {
  const port = serverGames();
  const rows = await port.listGames();
  const rooms = await Promise.all(rows.map((g) => port.room(g.slug)));
  return rooms.filter((r): r is RoomView => r !== undefined);
}

export default async function GamesPage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const view = viewOf((await searchParams)["view"]);
  let rooms: readonly RoomView[] | undefined;
  let failure: string | undefined;
  try {
    rooms = await readRooms();
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  const games = rooms?.map(overviewGame) ?? [];
  const ordered = [...games].sort(view === "pipeline" ? byOwnerNeed : byPicture);
  return (
    <div className={o.desk}>
      <ContextColumn rooms={gamesRooms("all", games)} />
      <div className={o.work}>
        {rooms === undefined ? <ErrorLine message={`games: ${failure ?? "unreadable"}`} live /> : <Overview games={ordered} shapes={view === "atlas" ? rooms.map(atlasShape) : []} view={view} />}
      </div>
    </div>
  );
}
