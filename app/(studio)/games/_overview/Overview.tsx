// /games - every decision story, in one of three directions behind the switch (spark games wave 1: "/games UI surfaces
// as 3 directions behind ?view="; one wins and the others are deleted when it is picked): posters, the pipeline, the
// atlas. The view is the address's (`?view=`), so each is a link and a capture. The head counts the owner's acts that
// wait across every game, and the lead game's start picture lights the room.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { RoomLight } from "@gt/ui/components/roomlight/RoomLight.tsx";
import { TabRail } from "@gt/ui/components/tabrail/TabRail.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import type { AtlasShape } from "./atlasShape.ts";
import { Atlas } from "./Atlas.tsx";
import type { OverviewGame } from "./facts.ts";
import { Pipeline } from "./Pipeline.tsx";
import { Posters } from "./Posters.tsx";
import o from "./overview.module.css";

export const VIEWS = ["posters", "pipeline", "atlas"] as const;
export type OverviewView = (typeof VIEWS)[number];

export const viewOf = (raw: string | string[] | undefined): OverviewView => VIEWS.find((v) => v === raw) ?? "posters";

const LABEL: Readonly<Record<OverviewView, string>> = { posters: "Posters", pipeline: "Pipeline", atlas: "Atlas" };

export function Overview({ games, shapes, view }: { readonly games: readonly OverviewGame[]; readonly shapes: readonly AtlasShape[]; readonly view: OverviewView }) {
  const yours = games.reduce((a, g) => a + g.yours.length, 0);
  const playable = games.filter((g) => g.stage === "playable").length;
  const sleeve = games.find((g) => g.cover !== undefined)?.cover ?? null;
  return (
    <div className={o.page}>
      <RoomLight kind={yours > 0 ? "warn" : "neutral"} sleeve={sleeve === null ? null : `${sleeve}&w=640`} />
      <header className={o.head}>
        <h1 className={o.title}>Games</h1>
        <span className={o.tallies}>
          <Tally value={yours} label="yours" />
          <Tally value={playable} of={games.length} label="playable" />
        </span>
        <span className={o.headEnd}>
          <TabRail label="view" mode="games" current={view} tabs={VIEWS.map((v) => ({ id: v, label: LABEL[v], href: v === "posters" ? "/games" : `/games?view=${v}` }))} />
          <Button label="new game" tone="cyan" href="/games/new" />
        </span>
      </header>
      <div className={o.body} data-view={view}>
        {games.length === 0 ? (
          <Empty label="no games yet" action={{ label: "new game", href: "/games/new", tone: "cyan" }} />
        ) : view === "pipeline" ? (
          <Pipeline games={games} />
        ) : view === "atlas" ? (
          <Atlas shapes={shapes} />
        ) : (
          <Posters games={games} />
        )}
      </div>
    </div>
  );
}
