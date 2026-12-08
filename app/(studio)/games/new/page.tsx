// /games/new - a decision story from its working title to the owner's pick among three concepts (spark games S2 WP6b).
// A static segment, so it wins over `[slug]`. Without `?slug=` it is the title form; with it, the concepts step of that
// game: the agent's three concepts as cards (or the three slots while none is written), the direction composer and
// the conversation so far. A game whose concept is picked already belongs to its room, and goes there - unless the
// address asks for its look step (`&step=look`, S3 WP-L4; the pick lands there): the art and HUD styles, the asks for
// three, a sample on a receipt and the owner's picks, read with the room's live read (its jobs and answered asks).
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import { gameThread } from "../../../../lib/games/relay.ts";
import { kernel } from "../../../../lib/kernelStore.ts";
import { ContextColumn } from "../../_shell/ContextColumn.tsx";
import { dropHudAction, pickArtAction, pickHudAction, pickShellAction, readShellAction, saveTweakAction, sayAction } from "../[slug]/_actions/acts.ts";
import { askArtSampleAction, askOrnamentsAction, confirmAskAction } from "../[slug]/_actions/asks.ts";
import { roomLive } from "../[slug]/_live/read.ts";
import { serverGames } from "../_port/port.ts";
import type { GameRow, RoomView } from "../_port/types.ts";
import type { RoomLive } from "../[slug]/_live/types.ts";
import { gameHref } from "../_overview/facts.ts";
import { gamesRooms } from "../_overview/rooms.ts";
import o from "../_overview/overview.module.css";
import { createGameAction, pickConceptAction } from "./actions.ts";
import { ConceptsStep, type ThreadRow } from "./ConceptsStep.tsx";
import { LookStep, type LookStepActs } from "./LookStep.tsx";
import { NewGameForm } from "./NewGameForm.tsx";

export const metadata: Metadata = { title: "Gravitone · New game" };

const LOOK_ACTS: LookStepActs = { say: sayAction, pickHud: pickHudAction, pickArt: pickArtAction, pickShell: pickShellAction, readShell: readShellAction, saveTweak: saveTweakAction, dropHud: dropHudAction, askArtSample: askArtSampleAction, askOrnaments: askOrnamentsAction, confirm: confirmAskAction };

/** The game's conversation, oldest first; empty when the ledger cannot be read here. */
function threadOf(slug: string): readonly ThreadRow[] {
  const k = kernel();
  if (!k.ok) return [];
  const t = gameThread(k.value.store, slug);
  if (!t.ok) return [];
  const rows: ThreadRow[] = [...t.value.says.map((x): ThreadRow => ({ who: "you", id: x.turnId, text: x.text, at: x.at })), ...t.value.turns.map((x): ThreadRow => ({ who: "agent", id: x.turnId, text: x.text, at: x.at }))];
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

/** The jobs and the newest answered ask the look step reads (the room's live read, cut to what it draws). */
function liveOf(view: RoomView): { readonly jobs: RoomLive["jobs"]; readonly answered?: RoomLive["answered"] } {
  const live = roomLive(view.game, view.side);
  return { jobs: live.jobs, ...(live.answered === undefined ? {} : { answered: live.answered }) };
}

export default async function NewGamePage({ searchParams }: { readonly searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const search = await searchParams;
  const raw = search["slug"];
  const slug = typeof raw === "string" && raw !== "" ? raw : undefined;
  const lookStep = search["step"] === "look";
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
  const picked = view !== undefined && view.game.concepts.some((c) => c.picked === true);
  if (view !== undefined && picked && !lookStep) redirect(gameHref(view.game.slug));
  const owner = view?.readOnly === undefined ? undefined : (view.readOnly.ownerName ?? view.readOnly.owner);
  return (
    <div className={o.desk}>
      <ContextColumn rooms={gamesRooms("new", rows)} />
      <div className={o.work}>
        {failure !== undefined ? (
          <ErrorLine message={`games: ${failure}`} live />
        ) : view === undefined ? (
          <NewGameForm create={createGameAction} />
        ) : picked ? (
          <LookStep view={view} live={liveOf(view)} {...(owner === undefined ? {} : { owner })} acts={LOOK_ACTS} />
        ) : (
          <ConceptsStep slug={view.game.slug} title={view.game.title} concepts={view.game.concepts} thread={threadOf(view.game.slug)} {...(owner === undefined ? {} : { owner })} say={sayAction} pick={pickConceptAction} />
        )}
      </div>
    </div>
  );
}
