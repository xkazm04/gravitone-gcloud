import "server-only";

// THE SCRIPTED MIX (spark audio-control WP3): the mix lane's fixture side for the slate's two productions that have a cut -
// Sigil Run (cutting, its cut waiting on the Board: two lines, one placed effect, a score bed, the picture a remix would
// re-lay) and The Archivist (done: one line under a song track, its remix refused). The stored mix goes through the real
// door (@gt/domain/production.mix), so the fixture cannot drift from the wire.
//
// PICTURE is the repo's one fixture film (public/fixtures/reels/film-desktop.mp4, 6.0 s, no audio track), the one the
// reels' fixture side already serves. No fixture audio exists in the repo: every clip's href is a blob address the
// fixture side does not hold, so a press of play on this side fails with the server's own answer, as it should.

import { parseAt } from "@gt/domain/door";
import { err, ok, type Result } from "@gt/domain/errors";
import { productionMixSchema, type MixPlan, type MixPlanClip, type ProductionMix } from "@gt/domain/production.mix";

import type { SfxCandidate } from "./contract.ts";

const NOW = "2026-11-09T09:00:00Z";
const blob = (n: number, mime = "audio/mpeg"): string => `/api/blob/${String(n).repeat(64).slice(0, 64)}?type=${encodeURIComponent(mime)}`;

/** The bus the dub lay applies when nothing is set (lib/cut/narrationMix.ts DUCK and EXPORT_LOUDNORM, productionCutActs SCORE_BED_DB). */
const AUTO_BUS = { duck: { ratio: 8, attackMs: 20, releaseMs: 300 }, bedDb: -14, loudness: { lufs: -14, tpDb: -1.5 } } as const;

const SIGIL_MIX: ProductionMix = must(
  parseAt("fixture mix", productionMixSchema, {
    clips: [
      { id: "line:archer", kind: "line", roleId: "archer", offsetMs: 120, gainDb: -3 },
      { id: "sfx:1", kind: "sfx", takeId: "sfx-door-slam", startS: 2.4, preset: "natural" },
    ],
    bus: { bedDb: -11 },
    updatedAt: NOW,
    updatedBy: "operator",
  }),
);

const line = (roleId: string, name: string, n: number, startS: number, durS: number, extra: Partial<MixPlanClip> = {}): MixPlanClip => ({ id: `line:${roleId}`, kind: "line", name, href: blob(n), startS, trimS: 0.18, durS, autoGainDb: -2.5, gainDb: 0, pan: 0, offsetMs: 0, mute: false, preset: "scene", ...extra });

const SIGIL: MixPlan = {
  productionId: "prdn:sigil-run",
  clips: [
    line("archer", "The archer", 1, 0.92, 1.9, { gainDb: -3, offsetMs: 120 }),
    line("harbourmaster", "The harbourmaster", 2, 3.1, 2.2, { autoGainDb: 1.5 }),
    { id: "sfx:1", kind: "sfx", name: "heavy wooden door slams, stone hall", href: blob(3), startS: 2.4, trimS: 0, durS: 0.9, autoGainDb: -4, gainDb: 0, pan: 0, offsetMs: 0, mute: false, preset: "natural" },
  ],
  bus: { ...AUTO_BUS, bedDb: -11 },
  music: { href: blob(4), kind: "bed" },
  picture: { href: "/fixtures/reels/film-desktop.mp4", durationS: 6, cutId: "cut-1" },
  mix: SIGIL_MIX,
};

const ARCHIVIST: MixPlan = {
  productionId: "prdn:archivist",
  clips: [line("harbourmaster", "The harbourmaster", 5, 1.4, 2.6)],
  bus: AUTO_BUS,
  music: { href: blob(6), kind: "track" },
  remixRefusal: "production: prdn:archivist is done; a remix re-lays a cut while the production is cutting",
};

const PLANS: Readonly<Record<string, MixPlan>> = { [SIGIL.productionId]: SIGIL, [ARCHIVIST.productionId]: ARCHIVIST };

/** The scripted plan of a production, or the door's not-found sentence. */
export function fixtureMixPlan(id: string): Result<MixPlan> {
  const plan = PLANS[id];
  return plan === undefined ? err("not-found", `production: no mix plan for ${id} on the fixture side`) : ok(plan);
}

/** The sound store's newest effects, as the fixture side holds them. */
export function fixtureSfx(): readonly SfxCandidate[] {
  return [
    { takeId: "sfx-door-slam", prompt: "heavy wooden door slams, stone hall", durS: 0.9, href: blob(3), at: NOW },
    { takeId: "sfx-rain-eaves", prompt: "steady rain off a tin roof, night", durS: 8, href: blob(7), at: NOW },
    { takeId: "sfx-bowstring", prompt: "a bowstring drawn slow, then released", durS: 1.4, href: blob(8), at: NOW },
  ];
}

function must<T>(r: Result<T>): T {
  if (!r.ok) throw r.error;
  return r.value;
}
