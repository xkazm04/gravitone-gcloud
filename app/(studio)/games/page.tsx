// /games - every decision story the side holds (spark games S2 WP7): a Server Component reading ./_port (the fixture
// universe, or the games root folder by folder) and drawing ./_list without a client island. A read that fails draws
// the store's own sentence. WP6 replaces the list with the overview's three directions.
import type { Metadata } from "next";
import { connection } from "next/server";

import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import { serverGames } from "./_port/port.ts";
import { readGameFacts, type GameFacts } from "./_list/facts.ts";
import { GameList } from "./_list/GameList.tsx";
import l from "./_list/list.module.css";

export const metadata: Metadata = { title: "Gravitone · Games" };

export default async function GamesPage() {
  await connection();
  let rows: readonly GameFacts[] | undefined;
  let failure: string | undefined;
  try {
    rows = await readGameFacts(serverGames());
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  return (
    <div className={l.page}>
      <header className={l.top}>
        <h1 className={l.heading}>Games</h1>
        {rows !== undefined && <Tally value={rows.filter((g) => g.stage === "playable").length} of={rows.length} label="playable" />}
      </header>
      <div className={l.body}>
        {rows === undefined ? <ErrorLine message={`games: ${failure ?? "unreadable"}`} live /> : rows.length === 0 ? <Empty label="no games yet" /> : <GameList rows={rows} />}
      </div>
    </div>
  );
}
