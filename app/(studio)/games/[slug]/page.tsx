// /games/<slug> - THE PRODUCTION ROOM (spark games S2 WP5; contest games-story-tree-r2 entry C/1, the owner's pick).
// One decision-story game as a production: the agent bar, the ribbon of the whole game, the act stage and its
// inspector, the production page per screen (./_room).
//
// A Server Component: the room is read here through ../_port (the fixture universe, or the games store with the
// pictures this device holds) and handed whole to the room's client island; a game that does not exist is a 404,
// and one whose game.json does not read draws the store's own sentence.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { serverGames } from "../_port/port.ts";
import type { RoomView } from "../_port/types.ts";
import { Room } from "./_room/Room.tsx";
import r from "./_room/room.module.css";

export const metadata: Metadata = { title: "Gravitone · Game" };

export default async function GamePage({ params }: { readonly params: Promise<{ readonly slug: string }> }) {
  await connection();
  const { slug } = await params;
  let view: RoomView | undefined;
  let failure: string | undefined;
  try {
    view = await serverGames().room(decodeURIComponent(slug));
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (failure !== undefined) {
    return (
      <div className={r.desk}>
        <ErrorLine message={`game ${slug}: ${failure}`} live />
      </div>
    );
  }
  if (view === undefined) notFound();
  return <Room view={view} />;
}
