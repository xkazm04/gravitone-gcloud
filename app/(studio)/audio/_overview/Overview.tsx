// THE AUDIO DESK'S OVERVIEW (design baseline P4, 2026-11-17; owner: "a first overview page, with kept chat interface
// but quick navigation cards in main content so user can pick which module to use or whether to rather use AI
// chat"). The rooms as cards in the column's own groups and order; the composer under them is the studio's own,
// and a message sent from it opens the conversation in compose (../studio/_host/StudioHost.tsx `cover`). The rooms
// are the column's model (../../_shell/navModel.ts), so the cards and the column cannot disagree; what comes out of
// each room (./outcomes.ts) and what is in it now (./states.ts) are the overview's own (spark audio-compose-unify).
import type { Rooms } from "../../_shell/navModel.ts";
import type { RoomGroupData } from "./card.ts";
import { OverviewConsole } from "./OverviewConsole.tsx";
import { OUTCOMES } from "./outcomes.ts";
import { FIXTURE_STATES } from "./states.ts";
import s from "./overview.module.css";

const known = (id: string): id is keyof typeof OUTCOMES => Object.hasOwn(OUTCOMES, id);

export function Overview({ rooms }: { readonly rooms: Rooms }) {
  const groups: RoomGroupData[] = rooms.groups
    .filter((g) => g.label !== null && g.items.length > 0)
    .map((g) => ({
      id: g.id,
      label: g.label ?? g.id,
      items: g.items.map((r) => ({
        id: r.id,
        label: r.label,
        href: r.href,
        ...(r.glyph !== undefined ? { glyph: r.glyph } : {}),
        outcome: known(r.id) ? OUTCOMES[r.id] : null,
        // The rooms whose count the page reads keep it; the rest show the prototype's fixture state (WP1 reads them).
        state: r.tally !== undefined ? { kind: "count" as const, value: r.tally.value, label: r.tally.label } : known(r.id) ? FIXTURE_STATES[r.id] : null,
      })),
    }));
  return (
    <div className={s.overview} data-component="AudioOverview">
      <OverviewConsole groups={groups} />
    </div>
  );
}
