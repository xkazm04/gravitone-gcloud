"use client";

// PLAYER VARIANT B (spark games S3, /prototype): a stub over the shared player state until this variant's builder
// gives it a direction. Everything a direction may draw arrives in the one props type (../../types.ts); this folder
// is the variant's own.
import { StubPlayer } from "../../StubPlayer.tsx";
import type { PlayerProps } from "../../types.ts";

export function PlayerB(props: PlayerProps) {
  return <StubPlayer {...props} />;
}
