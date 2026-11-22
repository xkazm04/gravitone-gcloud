// WHAT IS IN EACH ROOM NOW - prototype fixture (spark audio-compose-unify P0). WP1 replaces this with the page's
// reads; every state below is one the room can reach (a count, the newest piece of work, or honest absence).
import type { Section } from "../_audio/desk.ts";

export type RoomState =
  | { readonly kind: "count"; readonly value: number; readonly label: string }
  | { readonly kind: "latest"; readonly title: string; readonly meta: string }
  | { readonly kind: "none"; readonly label: string };

export const FIXTURE_STATES: Readonly<Record<Exclude<Section, "overview">, RoomState>> = {
  compose: { kind: "latest", title: "Night drive", meta: "3 answers · 2 h ago" },
  cover: { kind: "count", value: 2, label: "judging" },
  hunt: { kind: "count", value: 1, label: "open hunt" },
  arrange: { kind: "count", value: 4, label: "final" },
  songlab: { kind: "count", value: 3, label: "open matches" },
  rubric: { kind: "count", value: 6, label: "unscored" },
  strengths: { kind: "count", value: 3, label: "providers" },
  lessons: { kind: "count", value: 5, label: "signed" },
  batch: { kind: "none", label: "no batch yet" },
  release: { kind: "latest", title: "Stay Here", meta: "single · draft" },
};
