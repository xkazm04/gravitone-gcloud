"use client";

// THE DOORS BETWEEN A CLAIM AND ITS USES (tiger S1). A beat's card chip and a figure's citation
// open the card in Research (`?card=<id>`), a card's picture use opens its unit in Frames
// (`?unit=<id>`); the page hands what was asked for down through PartFocus, and the editor selects
// it. A project whose recipe plans no such part has no door: the chip stays a plain chip.
import { createContext, useContext, type ReactNode } from "react";

import type { PartKind, PartTab } from "@gt/domain/partView";

type Focus = { readonly card: string | null; readonly unit: string | null };
const PartFocus = createContext<Focus>({ card: null, unit: null });

/** The card a `?card=` address asked Research to open, or null. */
export const useCardFocus = (): string | null => useContext(PartFocus).card;
/** The picture unit a `?unit=` address asked Frames to open, or null. */
export const useUnitFocus = (): string | null => useContext(PartFocus).unit;

export function PartFocusProvider({ card, unit, children }: Focus & { readonly children: ReactNode }) {
  return <PartFocus.Provider value={{ card, unit }}>{children}</PartFocus.Provider>;
}

/** The address of this project's part of `kind`, or null when the recipe plans none. */
export function partHref(view: { readonly projectId: string; readonly tabs: readonly PartTab[] }, kind: PartKind, query?: Readonly<Record<string, string>>): string | null {
  const tab = view.tabs.find((t) => t.kind === kind && t.editor);
  if (tab === undefined) return null;
  const q = query === undefined ? "" : `?${new URLSearchParams(query).toString()}`;
  return `/projects/${encodeURIComponent(view.projectId)}/${encodeURIComponent(tab.key)}${q}`;
}

/** A card opened in Research. */
export const cardHref = (view: { readonly projectId: string; readonly tabs: readonly PartTab[] }, cardId: string): string | null => partHref(view, "research", { card: cardId });
