// The master stage on the fixture side (`GRAVITONE_PRODUCE_SIDE=fixture`): one MasterView per state, so the stage's
// look is drawn and photographed without a store, a job or python. Pure data; safe on both sides.

import type { MasterTrack, MasterView } from "./view.ts";

const SOURCE: MasterTrack = {
  takeId: "take-fixture-src",
  title: "Glass Harbour",
  durationS: 297,
  href: "/api/sound/takes/take-fixture-src/file",
  loudness: { lufs: -16.8, dbtp: -1.9, basis: "integrated, whole file" },
};

const MASTER: MasterTrack = {
  takeId: "take-fixture-master",
  title: "Glass Harbour",
  durationS: 297,
  href: "/api/sound/takes/take-fixture-master/file",
  loudness: { lufs: -14.1, dbtp: -1.0, basis: "integrated, whole file" },
};

const BASE = { source: SOURCE, session: null, release: null, matched: null } as const;

export const MASTER_FIXTURE_STATES = ["none", "running", "failed", "done-genre", "done-misu", "kept"] as const;
export type MasterFixtureState = (typeof MASTER_FIXTURE_STATES)[number];

export const MASTER_FIXTURES: Readonly<Record<MasterFixtureState, MasterView>> = {
  none: { ...BASE, reference: { kind: "genre", genre: "dream pop", n: 7 }, state: { kind: "none" } },
  running: {
    ...BASE,
    reference: { kind: "genre", genre: "dream pop", n: 7 },
    state: { kind: "running", runId: "run-fixture-master", startedAt: "2026-11-22T19:40:00.000Z" },
  },
  failed: {
    ...BASE,
    reference: { kind: "misu", reason: "under three local files" },
    state: { kind: "failed", runId: "run-fixture-master", error: "sidecar master: ffmpeg exited 1 (Invalid data found when processing input)" },
  },
  "done-genre": {
    ...BASE,
    reference: { kind: "genre", genre: "dream pop", n: 7 },
    state: { kind: "done", master: MASTER, recipe: "tone-1" },
    matched: { sourceDb: 0, masterDb: -2.7 },
  },
  "done-misu": {
    ...BASE,
    reference: { kind: "misu", reason: "no house genre" },
    state: { kind: "done", master: { ...MASTER, loudness: { lufs: -13.6, dbtp: -1.0, basis: "integrated, whole file" } }, recipe: "tone-1" },
    matched: { sourceDb: 0, masterDb: -3.2 },
  },
  kept: {
    ...BASE,
    reference: { kind: "genre", genre: "dream pop", n: 7 },
    state: { kind: "done", master: MASTER, recipe: "tone-1" },
    matched: { sourceDb: 0, masterDb: -2.7 },
    kept: "master",
  },
};

/** The fixture for a state name (an unknown or absent one is "none"). */
export function masterFixture(state: string | null | undefined): MasterView {
  return (MASTER_FIXTURE_STATES as readonly string[]).includes(state ?? "") ? MASTER_FIXTURES[state as MasterFixtureState] : MASTER_FIXTURES.none;
}
