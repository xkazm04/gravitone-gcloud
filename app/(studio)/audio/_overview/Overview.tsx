// THE AUDIO DESK'S OVERVIEW (design baseline P4, 2026-11-17; owner: "a first overview page, with kept chat interface
// but quick navigation cards in main content so user can pick which module to use or whether to rather use AI
// chat"). The rooms as cards in the column's own groups and order; the composer under them is the studio's own,
// and a message sent from it opens the conversation in compose (../studio/_host/StudioHost.tsx `cover`). The rooms
// are the column's model (../../_shell/navModel.ts), so the cards and the column cannot disagree; what comes out of
// each room (./outcomes.ts) and what is in it now (./read.ts, spark audio-compose-unify WP1) are the overview's own.
// A room's state is its column tally when the page read one (arrange, song lab, rubric), else the overview's read;
// a room with neither has no foot.
import type { Rooms } from "../../_shell/navModel.ts";
import type { RoomGroupData } from "./card.ts";
import { OverviewConsole } from "./OverviewConsole.tsx";
import { OUTCOMES } from "./outcomes.ts";
import { ABSENT, type RoomState, type RoomStates } from "./roomState.ts";
import s from "./overview.module.css";

const known = (id: string): id is keyof typeof OUTCOMES => Object.hasOwn(OUTCOMES, id);

/** A column tally as a state: a zero is the room's absence in words, not a "0". */
function tallied(id: keyof typeof OUTCOMES, t: { readonly value: number; readonly label: string }): RoomState {
  return t.value === 0 ? { kind: "none", label: ABSENT[id] } : { kind: "count", value: t.value, label: t.label };
}

export async function Overview({ rooms, states: reading }: { readonly rooms: Rooms; readonly states: Promise<RoomStates> }) {
  const states = await reading;
  const groups: RoomGroupData[] = rooms.groups
    .filter((g) => g.label !== null && g.items.length > 0)
    .map((g) => ({
      id: g.id,
      label: g.label ?? g.id,
      items: g.items.flatMap((r) =>
        known(r.id)
          ? [
              {
                id: r.id,
                label: r.label,
                href: r.href,
                ...(r.glyph !== undefined ? { glyph: r.glyph } : {}),
                outcome: OUTCOMES[r.id],
                state: r.tally !== undefined ? tallied(r.id, r.tally) : (states[r.id] ?? null),
              },
            ]
          : [],
      ),
    }));
  return (
    <div className={s.overview} data-component="AudioOverview">
      <OverviewConsole groups={groups} />
    </div>
  );
}
