// THE STUDIO SECTION'S ADDRESS (spark audio-agent-studio): `/audio?s=studio&session=<id>
// [&agent=offline][&source=fixture]`. The studio has one view (stage S2 retired the layout switcher),
// so the URL carries only the conversation, the offline preview and where the turns come from: the
// ledger (live, the default) or the scripted sessions. An unknown value reads as the default, never a 404.
//
// Spark suno-api: Suno's sign-in comes back to `/audio?suno=connected` or `/audio?suno=error&reason=<its
// sentence>` (app/api/suno/callback/route.ts). The reason is read here, shown once, and never carried
// into the next href: it is the answer to one sign-in, not a place.

import type { TrackRef } from "@gt/domain/track";

export type StudioSource = "live" | "fixture";

// Spark studio-to-release: one surface, three stages - make (the conversation), package (the release's steps beside
// it), release (its review and Calendar slots). `stage` and the open release `r` live in the URL, so a reload and
// the back button carry them. The packaging layout is the dock (the owner's pick, 2026-11-17, over a split).
// Spark audio-compose-unify S2: `master` between make and package - a take mastered into a new version, judged
// before/after by ear, the kept one carried on (`take` names it; ./_master/).
export const STUDIO_STAGES = ["make", "master", "package", "release"] as const;
export type StudioStage = (typeof STUDIO_STAGES)[number];

export type StudioUrl = {
  readonly session: string | null;
  readonly offline: boolean;
  readonly source: StudioSource;
  /** Suno's sign-in refused, in its own words (absent: no sign-in came back, or it went). */
  readonly sunoError?: string;
  /** Absent: make. */
  readonly stage?: StudioStage;
  /** The release open in package / release (`rel-` + 12 hex); absent or null: none. */
  readonly release?: string | null;
  /** Spark audio-compose-unify WP3b: a track to remake (`remake=take:<id>` | `clip:<id>`), seeded once as the first
   *  turn of a new conversation. Never carried into the next href: it is an arrival, not a place. */
  readonly remake?: TrackRef;
  /** Spark audio-compose-unify S2: a start open in make's place - the cover desk or the hunt desk. A place: kept. */
  readonly start?: StudioStart;
  /** S2: a take to continue with (`continue=take:<id>&from=cover|hunt|suno`), seeded once as the first turn of a
   *  new conversation, like `remake`. An arrival: never carried into the next href. */
  readonly continueWith?: { readonly takeId: string; readonly from: ContinueFrom };
  /** S2: the take the master stage works on (`take=<id>`). A place while stage=master: kept. */
  readonly take?: string;
};

export const STUDIO_STARTS = ["cover", "hunt"] as const;
export type StudioStart = (typeof STUDIO_STARTS)[number];
export const CONTINUE_FROM = ["cover", "hunt", "suno"] as const;
export type ContinueFrom = (typeof CONTINUE_FROM)[number];

const REMAKE_RE = /^(take|clip):([A-Za-z0-9_-]{1,80})$/;

/** The studio's address for a remake: compose, a fresh thread, the track named (spark audio-compose-unify WP3b). */
export const remakeHref = (ref: TrackRef): string => `/audio?${new URLSearchParams({ s: "compose", remake: `${ref.store}:${ref.id}` }).toString()}`;

const TAKE_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

/** S2: a take continued in Compose - a new thread whose first turn names it (from a cover, a hunt or suno.com). */
export const continueHref = (takeId: string, from: ContinueFrom): string =>
  `/audio?${new URLSearchParams({ s: "compose", continue: `take:${takeId}`, from }).toString()}`;

/** S2: the master stage on one take, inside a conversation and (from the release wizard) a release when given. */
export const masterHref = (u: { readonly take: string; readonly session?: string | null; readonly release?: string | null }): string => {
  const p = new URLSearchParams({ s: "studio", stage: "master", take: u.take });
  if (u.session !== undefined && u.session !== null) p.set("session", u.session);
  if (u.release !== undefined && u.release !== null) p.set("r", u.release);
  return `/audio?${p.toString()}`;
};

/** S2: a start's address under compose (the old `?s=cover` / `?s=hunt` land here, their own params kept). */
export const startHref = (start: StudioStart, extra: Readonly<Record<string, string>> = {}): string =>
  `/audio?${new URLSearchParams({ s: "compose", start, ...extra }).toString()}`;

function remakeOf(v: string | undefined): TrackRef | undefined {
  const m = REMAKE_RE.exec(v ?? "");
  return m === null ? undefined : { store: m[1] === "clip" ? "clip" : "take", id: m[2] ?? "" };
}

/** The most of a sign-in refusal the page shows (Suno's sentences are short). */
export const SUNO_REASON_MAX = 500;

const one = (v: string | readonly string[] | undefined): string | undefined => (typeof v === "string" ? v : v?.[0]);

export function parseStudioUrl(q: Readonly<Record<string, string | readonly string[] | undefined>>): StudioUrl {
  const session = one(q["session"]);
  const remake = remakeOf(one(q["remake"]));
  const start = STUDIO_STARTS.find((x) => x === one(q["start"]));
  const cont = /^take:(.+)$/.exec(one(q["continue"]) ?? "")?.[1];
  const from = CONTINUE_FROM.find((x) => x === one(q["from"])) ?? "suno";
  const take = one(q["take"]);
  const reason = one(q["suno"]) === "error" ? (one(q["reason"]) ?? "").trim().slice(0, SUNO_REASON_MAX) || "suno refused the sign-in" : undefined;
  return {
    session: session !== undefined && session !== "" ? session : null,
    offline: one(q["agent"]) === "offline",
    source: one(q["source"]) === "fixture" ? "fixture" : "live",
    stage: STUDIO_STAGES.find((x) => x === one(q["stage"])) ?? "make",
    release: /^rel-[0-9a-f]{12}$/.test(one(q["r"]) ?? "") ? (one(q["r"]) ?? null) : null,
    ...(reason !== undefined ? { sunoError: reason } : {}),
    ...(remake !== undefined ? { remake } : {}),
    ...(start !== undefined ? { start } : {}),
    ...(cont !== undefined && TAKE_ID_RE.test(cont) ? { continueWith: { takeId: cont, from } } : {}),
    ...(take !== undefined && TAKE_ID_RE.test(take) ? { take } : {}),
  };
}

export function studioHref(u: StudioUrl): string {
  const p = new URLSearchParams({ s: "studio" });
  if (u.session !== null) p.set("session", u.session);
  if (u.offline) p.set("agent", "offline");
  if (u.source === "fixture") p.set("source", "fixture");
  if (u.stage !== undefined && u.stage !== "make") p.set("stage", u.stage);
  if (u.release !== undefined && u.release !== null) p.set("r", u.release);
  if (u.start !== undefined) p.set("start", u.start);
  if (u.stage === "master" && u.take !== undefined) p.set("take", u.take);
  return `/audio?${p.toString()}`;
}
