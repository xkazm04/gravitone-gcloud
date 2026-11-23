// /games/new - a decision story from its working title to the owner's pick among three concepts (spark games S2 WP6b).
// A static segment, so it wins over `[slug]`. Without `?slug=` it is the title form; with it, the concepts step of that
// game: the agent's three concepts as cards (or the three slots while none is written), the direction composer and
// the conversation so far. A game whose concept is picked already belongs to its room, and goes there.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { gameThread } from "../../../../lib/games/relay.ts";
import { kernel } from "../../../../lib/kernelStore.ts";
import { ContextColumn } from "../../_shell/ContextColumn.tsx";
import { sayAction } from "../[slug]/_actions/acts.ts";
import { serverGames } from "../_port/port.ts";
import type { GameRow, RoomView } from "../_port/types.ts";
import { gameHref } from "../_overview/facts.ts";
import { gamesRooms } from "../_overview/rooms.ts";
import o from "../_overview/overview.module.css";
import { createGameAction, pickConceptAction } from "./actions.ts";
import { ConceptsStep, type ThreadRow } from "./ConceptsStep.tsx";
import { NewGameForm } from "./NewGameForm.tsx";

export const metadata: Metadata = { title: "Gravitone · New game" };

/** The game's conversation, oldest first; empty when the ledger cannot be read here. */
function threadOf(slug: string): readonly ThreadRow[] {
  const k = kernel();
  if (!k.ok) return [];
  const t = gameThread(k.value.store, slug);
  if (!t.ok) return [];
  const rows: ThreadRow[] = [...t.value.says.map((x): ThreadRow => ({ who: "you", id: x.turnId, text: x.text, at: x.at })), ...t.value.turns.map((x): ThreadRow => ({ who: "agent", id: x.turnId, text: x.text, at: x.at }))];
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

export default async function NewGamePage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const raw = (await searchParams)["slug"];
  const slug = typeof raw === "string" && raw !== "" ? raw : undefined;
  const port = serverGames();
  let rows: readonly GameRow[] = [];
  let view: RoomView | undefined;
  let failure: string | undefined;
  try {
    rows = await port.listGames();
    if (slug !== undefined) view = await port.room(slug);
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  }
  if (slug !== undefined && failure === undefined && view === undefined) notFound();
  if (view !== undefined && view.game.concepts.some((c) => c.picked === true)) redirect(gameHref(view.game.slug));
  const owner = view?.readOnly === undefined ? undefined : (view.readOnly.ownerName ?? view.readOnly.owner);
  return (
    <div className={o.desk}>
      <ContextColumn rooms={gamesRooms("new", rows)} />
      <div className={o.work}>
        {failure !== undefined ? (
          <ErrorLine message={`games: ${failure}`} live />
        ) : view === undefined ? (
          <NewGameForm create={createGameAction} />
        ) : (
          <ConceptsStep slug={view.game.slug} title={view.game.title} concepts={view.game.concepts} thread={threadOf(view.game.slug)} {...(owner === undefined ? {} : { owner })} say={sayAction} pick={pickConceptAction} />
        )}
      </div>
    </div>
  );
}
