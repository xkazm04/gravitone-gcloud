"use client";
// TODO(prototype, 2026-11-22): consolidate - the overview's three looks behind the throwaway switcher.
import { LookSwitch, useLook } from "../_proto/look.tsx";
import type { RoomGroupData } from "./card.ts";
import { OverviewChain } from "./OverviewChain.tsx";
import { OverviewConsole } from "./OverviewConsole.tsx";
import { OverviewLiner } from "./OverviewLiner.tsx";
import s from "./overview.module.css";

export function OverviewLooks({ groups }: { readonly groups: readonly RoomGroupData[] }) {
  const look = useLook();
  return (
    <div className={s.overview} data-component="AudioOverview">
      <LookSwitch />
      {look === "a" && <OverviewConsole groups={groups} />}
      {look === "b" && <OverviewChain groups={groups} />}
      {look === "c" && <OverviewLiner groups={groups} />}
    </div>
  );
}
