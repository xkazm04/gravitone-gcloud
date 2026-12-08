// EVERY BROWSER-STORAGE KEY THE NEW WORLD WRITES. The list IS the store (@gt/ui/storage
// store.ts): a key not registered here cannot be written, so `evict("identity")` cannot miss
// one. A screen that needs a remembered choice adds its KeyDef here, in the same change,
// with its scope and its reason; there is no other door to localStorage in `(studio)`.
//
// v1 kept this list by hand beside 10 raw writers and a walk probe that nagged the two into
// agreement (lib/identityEviction.ts, tests/golden-path/identity-and-writes). Here the
// registration is the only write path, so the agreement is structural.

import { DEVICE_IDS } from "@gt/ui/components/device/devices.ts";
import { defineKey, type KeyDef } from "@gt/ui/storage/store";
// Hand-written, not zod: this file is in the shell's client bundle (see ./plain.ts).
import { nonEmptyString, oneOf } from "./plain.ts";

/**
 * Who this browser last saw signed in to the new world, by durable uid. Compared on every
 * shell mount (`identityFlip`), so an account switch that happened while the tab was
 * closed - another person signing in on this machine - still evicts the previous person's
 * keys before the first screen reads one.
 */
export const LAST_IDENTITY = defineKey({
  key: "gravitone.next.identity",
  scope: "device",
  schema: nonEmptyString,
  why: "the eviction trigger itself: it must outlive the identity it records, or no flip could ever be seen",
});

// `gravitone.next.ledger-seen` (the header's `ledger +N` mark) was registered here until
// 2026-10-24, when the badge left the header (./HeaderBar.tsx). A browser that wrote it keeps
// the stale integer; nothing reads it.

/** The target the games room previews on, and whether its limits are drawn. */
export const GAMES_TARGET = defineKey({ key: "gravitone.next.games.target", scope: "identity", schema: oneOf(DEVICE_IDS), why: "the games room opens on the device last previewed on" });
export const GAMES_LIMITS = defineKey({ key: "gravitone.next.games.limits", scope: "identity", schema: oneOf(["on", "off"]), why: "the games room keeps the device's limits drawn or not" });

export const KEYS: readonly KeyDef[] = [LAST_IDENTITY, GAMES_TARGET, GAMES_LIMITS];
