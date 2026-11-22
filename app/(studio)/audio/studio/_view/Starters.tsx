"use client";
// TODO(prototype, 2026-11-22): consolidate - the empty Make's three starter looks behind the throwaway switcher.
// Drawn where "no answer yet" stood (./View.tsx): before the first answer, the ways into a song.
import { LookSwitch, useLook } from "../../_proto/look.tsx";
import type { VariantProps } from "../_host/types.ts";
import { StartersChain } from "./StartersChain.tsx";
import { StartersConsole } from "./StartersConsole.tsx";
import { StartersLiner } from "./StartersLiner.tsx";
import s from "./starters.module.css";

export function Starters({ start }: { readonly start: VariantProps["start"] }) {
  const look = useLook();
  return (
    <div className={s.starters} data-component="StudioStarters">
      <LookSwitch />
      {look === "a" && <StartersConsole start={start} />}
      {look === "b" && <StartersChain start={start} />}
      {look === "c" && <StartersLiner start={start} />}
    </div>
  );
}
