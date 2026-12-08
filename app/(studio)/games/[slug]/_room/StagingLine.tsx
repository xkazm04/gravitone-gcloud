"use client";

// A SCREEN'S STAGING AS THE ROOM READS IT (spark game-engine WP-E), one value a chip: its own, and after them what its location
// gives it, outlined. Changing it is the staging desk's (./StagingDesk.tsx), one press away; this file is in the room's
// first load and holds none of it.
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import type { Line } from "@gt/domain/game";
import type { StagingField } from "@gt/domain/gameOwned";

import { poseOf } from "./model.ts";
import { Picture, SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import p from "./parts.module.css";

// In the desk's order. Written here and not read from gameOwned.ts, which is the desk's and would come into the first load.
const SHOWN = ["enter", "motion", "mood", "weather", "music", "sfx"] as const satisfies readonly StagingField[];

export function StagingLine({ id, page = false }: { readonly id: string; readonly page?: boolean }) {
  const { m, dispatch } = useRoom();
  const g = m.view.game;
  const s = m.screen.get(id);
  if (s === undefined) return null;
  const place = g.locations.find((l) => l.id === s.locationId);
  const word = (v: string): string => g.tracks?.find((t) => t.id === v)?.name ?? v;
  const t = s.staging ?? {};
  const own = SHOWN.flatMap((f) => (t[f] === undefined ? [] : [{ f, v: t[f], mine: m.view.owned.includes(`screen/${id}/${f}`) }]));
  const given = (["weather", "music"] as const).flatMap((f) => (t[f] !== undefined || place?.[f] === undefined ? [] : [{ f, v: place[f] }]));
  return (
    <>
      <SectionLabel variant={page ? "page" : "panel"} text="Staging" />
      <div className={p.staged} data-role="staging-line">
        {own.map((x) => (
          <Chip key={x.f} label={x.f === "music" && x.v === "none" ? "silence" : word(x.v)} tone={x.mine ? "cyan" : "neutral"} casing="lower" name={`${x.f}: ${word(x.v)}${x.mine ? ", yours" : ""}`} />
        ))}
        {given.map((x) => (
          <Chip key={x.f} label={word(x.v)} ghost casing="lower" name={`${x.f}: ${word(x.v)}, from ${place?.name ?? "the location"}`} />
        ))}
        {own.length + given.length === 0 && <span className={p.unstaged}>cut · still</span>}
        <Button label="Stage" size="sm" shortcut={{ mode: page ? "gamepage" : "games", verb: "stage" }} onPress={() => dispatch({ type: "desk", open: true })} />
      </div>
    </>
  );
}

/** The portrait beside a line, or that its pose is not drawn and which one plays. */
export function PoseOf({ line }: { readonly line: Line }) {
  const { m } = useRoom();
  const { pose, plays, missing } = poseOf(m.view.game, line);
  if (plays === undefined && line.pose === undefined) return null;
  return (
    <span className={p.pose} data-role="line-pose">
      {plays !== undefined && <Picture pic={m.view.portraits[line.roleId]?.find((x) => x.pose === plays)?.picture} width={320} alt={`${m.roleName(line.roleId)}, ${plays}`} className={p.posePic} />}
      <Chip label={pose} casing="lower" />
      {missing !== undefined && <Chip label={missing} tone="amber" casing="lower" />}
    </span>
  );
}
