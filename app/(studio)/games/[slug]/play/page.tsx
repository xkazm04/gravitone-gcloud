// /games/<slug>/play - THE PLAY-THROUGH (spark games S2 WP6b): the game as a player meets it, from its start screen.
// A Server Component: the room is read through ../../_port (the fixture universe, or the games store with the
// pictures and takes this device holds), cut to what a player meets (./playView.ts), and handed to the client island.
// A game that does not exist is a 404; one whose game.json does not read draws the store's own sentence.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { serverGames } from "../../_port/port.ts";
import type { RoomView } from "../../_port/types.ts";
import { Play } from "./Play.tsx";
import { playView } from "./playView.ts";
import p from "./play.module.css";

export const metadata: Metadata = { title: "Gravitone · Play" };

export default async function PlayPage({ params }: { readonly params: Promise<{ readonly slug: string }> }) {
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
      <div className={p.desk}>
        <ErrorLine message={`game ${slug}: ${failure}`} live />
      </div>
    );
  }
  if (view === undefined) notFound();
  return <Play view={playView(view)} />;
}
