"use client";

// LOOK VARIANT B (spark games S3, /prototype): a stub over the shared Look state until this variant's builder gives
// it a direction. Everything a direction may draw arrives in the one props type (../../types.ts); this folder is the
// variant's own.
import { StubLook } from "../../StubLook.tsx";
import type { LookProps } from "../../types.ts";

export function LookB(props: LookProps) {
  return <StubLook {...props} />;
}
