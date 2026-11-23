// The master stage on the fixture side (`GRAVITONE_PRODUCE_SIDE=fixture`): one MasterView per state, so the stage's
// look is drawn and photographed without a store, a job or python. Pure data; safe on both sides.

import type { MasterTrack, MasterView } from "./view.ts";

/** A song's envelope in 120 bars: verses, a lift into each chorus, a quiet bridge and a tail. `floor` lifts the quiet
 *  parts as tone-1's gain and EQ do; the server sends peaks of this shape (spark audio-compose-unify S3). */
function envelope(floor: number): readonly number[] {
  return Array.from({ length: 120 }, (_, i) => {
    const x = i / 119;
    const sec = x < 0.06 ? 0.25 : x < 0.3 ? 0.55 : x < 0.45 ? 0.9 : x < 0.62 ? 0.6 : x < 0.72 ? 0.35 : x < 0.92 ? 1 : 0.3;
    const beat = 0.85 + 0.15 * Math.abs(Math.sin(i * 1.7));
    const v = sec * beat;
    return Math.round((floor + (1 - floor) * v) * 1000) / 1000;
  });
}

const SOURCE: MasterTrack = {
  takeId: "take-fixture-src",
  title: "Glass Harbour",
  durationS: 297,
  href: "/api/sound/takes/take-fixture-src/file",
  loudness: { lufs: -16.8, dbtp: -1.9, basis: "integrated, whole file" },
  peaks: envelope(0),
};

const MASTER: MasterTrack = {
  takeId: "take-fixture-master",
  title: "Glass Harbour",
  durationS: 297,
  href: "/api/sound/takes/take-fixture-master/file",
  loudness: { lufs: -14.1, dbtp: -1.0, basis: "integrated, whole file" },
  peaks: envelope(0.25),
};

const BASE = { recipe: "tone-1", source: SOURCE, session: null, release: null, matched: null } as const;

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
