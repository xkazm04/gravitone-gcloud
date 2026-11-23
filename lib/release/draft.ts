// THE RELEASE DRAFT, THE PURE HALF (spark audio-distribution; moved here by spark studio-to-release WP1): one owned
// model for the whole wizard (registry wizard-flows: "one model owns every step"). The page holds it in a reducer for
// the optimistic view; the SAME pure `applyEdit` is what the store runs on the stored record (./store.ts), so the
// screen and the store can never disagree about what an edit does. It lives in lib/ because the store is here and
// lib/ may not import app/; app/(studio)/audio/_release/draft.ts re-exports it. Pure and zod-free (client components
// import it): ids and clocks come in on the event.
import type { MasterRef, Release, ReleaseChannelId, ReleaseTrack, RightsRecord, ShelfTake, Sleeve, Split } from "@gt/domain/release";

export interface DraftState {
  readonly releases: readonly Release[];
  readonly openId: string | null;
}

export type ReleaseFields = Partial<Pick<Release, "title" | "version" | "artist" | "label" | "releaseDate" | "language" | "genre" | "upc" | "sleevePrompt">>;
export type TrackFields = Partial<Pick<ReleaseTrack, "title" | "version" | "isrc" | "explicit" | "lyrics" | "songwriters" | "credits" | "ai" | "rights">>;

export type DraftEvent =
  | { readonly type: "open"; readonly id: string | null }
  | { readonly type: "create"; readonly id: string; readonly artist: string; readonly takes: readonly ShelfTake[] }
  | { readonly type: "patch"; readonly id: string; readonly fields: ReleaseFields }
  | { readonly type: "patchTrack"; readonly id: string; readonly index: number; readonly fields: TrackFields }
  | { readonly type: "addTrack"; readonly id: string; readonly take: ShelfTrackTake }
  | { readonly type: "removeTrack"; readonly id: string; readonly index: number }
  | { readonly type: "moveTrack"; readonly id: string; readonly from: number; readonly to: number }
  | { readonly type: "sleeve"; readonly id: string; readonly sleeve: Sleeve | null }
  | { readonly type: "toggleChannel"; readonly id: string; readonly channel: ReleaseChannelId }
  | { readonly type: "splits"; readonly id: string; readonly splits: readonly Split[] }
  | { readonly type: "schedule"; readonly id: string };

export const initialDraft = (releases: readonly Release[], openId: string | null): DraftState => ({
  releases,
  openId: openId !== null && releases.some((r) => r.id === openId) ? openId : null,
});

const NO_MASTER: MasterRef = { state: "none", recipe: null, takeId: null, audioHref: null, before: null, after: null, error: null };

/** Spark audio-compose-unify S2: a take filed from a cover (origin `cover`, lib/sound/cover/continue.ts) - the cover
 *  it came from, and whether that cover's source song is a third party's, uncleared. */
export type ShelfCover = { readonly coverId: string; readonly thirdParty?: boolean };

/**
 * A cover take's rights, seeded (spark audio-compose-unify S2). Every cover descends from the YuE2 weights, licensed
 * CC BY-NC 4.0 (lib/sound/cover/rights.ts), so the licence is `cc-by-nc` and the release review warns
 * `rights-nc-licence` - a warning, never a refusal (the owner's warn-only ruling, 2026-11-07). The winner is YuE2's
 * own render on this machine; a remix keeps its vendor (suno). The reference names the cover, and an uncleared
 * third-party source says so in it: the record holds the facts, not a clearance.
 */
export function coverTrackRights(rights: RightsRecord, provider: string, cover: ShelfCover): RightsRecord {
  const local = provider === "local";
  const reference = `cover:${cover.coverId}${cover.thirdParty === true ? " (third-party source, uncleared)" : ""}`;
  return { ...rights, vendor: local ? "yue2" : rights.vendor, model: local ? "YuE2" : rights.model, reference, licence: "cc-by-nc" };
}

/** A shelf take as a track is made from it: the card, and its cover when it was filed from one. The page sends the card
 *  alone; the store reads the take again and adds the cover (./store.ts). */
export type ShelfTrackTake = ShelfTake & { readonly cover?: ShelfCover };

/** A shelf take as a release track: nothing about it is known beyond what the take carries. */
export function trackOf(take: ShelfTrackTake): ReleaseTrack {
  const rights: RightsRecord = { vendor: take.provider === "local" ? null : take.provider, model: null, planTier: null, generatedAt: null, briefDigest: null, reference: null, licence: "unknown" };
  return {
    takeId: take.takeId,
    title: take.title,
    version: null,
    isrc: null,
    explicit: false,
    lyrics: null,
    durationS: take.durationS,
    audioHref: take.audioHref,
    songwriters: [],
    credits: [],
    ai: { lyrics: false, music: true, audio: "all", persona: null },
    rights: take.cover === undefined ? rights : coverTrackRights(rights, take.provider, take.cover),
    master: NO_MASTER,
  };
}

/** A fresh release from picked takes; its title is the first track's until someone types one. */
export function releaseOf(id: string, artist: string, takes: readonly ShelfTake[]): Release {
  return {
    id,
    title: takes[0]?.title ?? "",
    version: null,
    artist,
    label: null,
    releaseDate: null,
    language: "en",
    genre: { primary: null, secondary: null },
    upc: null,
    tracks: takes.map(trackOf),
    sleeve: null,
    sleevePrompt: null,
    channels: [],
    splits: [],
    status: "draft",
  };
}

const move = <T,>(xs: readonly T[], from: number, to: number): T[] => {
  const out = [...xs];
  const [x] = out.splice(from, 1);
  if (x !== undefined) out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
};

function edit(s: DraftState, id: string, f: (r: Release) => Release): DraftState {
  return { ...s, releases: s.releases.map((r) => (r.id === id ? f(r) : r)) };
}

const editTrack = (r: Release, index: number, f: (t: ReleaseTrack) => ReleaseTrack): Release => ({ ...r, tracks: r.tracks.map((t, i) => (i === index ? f(t) : t)) });

/** The events that change a stored release; `open` and `create` are the page's own (create is an act of its own). */
export type ReleaseEdit = Exclude<DraftEvent, { readonly type: "open" } | { readonly type: "create" }>;

/** One edit applied to one release - the reducer's arm for it, callable by the server on the stored record. */
export function applyEdit(r: Release, e: ReleaseEdit): Release {
  return reduceDraft({ releases: [r], openId: r.id }, e).releases[0] ?? r;
}

export const isReleaseEdit = (e: DraftEvent): e is ReleaseEdit => e.type !== "open" && e.type !== "create";

export function reduceDraft(s: DraftState, e: DraftEvent): DraftState {
  switch (e.type) {
    case "open":
      return { ...s, openId: e.id };
    case "create":
      return { releases: [releaseOf(e.id, e.artist, e.takes), ...s.releases], openId: e.id };
    case "patch":
      return edit(s, e.id, (r) => ({ ...r, ...e.fields }));
    case "patchTrack":
      return edit(s, e.id, (r) => editTrack(r, e.index, (t) => ({ ...t, ...e.fields })));
    case "addTrack":
      return edit(s, e.id, (r) => (r.tracks.some((t) => t.takeId === e.take.takeId) ? r : { ...r, tracks: [...r.tracks, trackOf(e.take)] }));
    case "removeTrack":
      return edit(s, e.id, (r) => ({ ...r, tracks: r.tracks.filter((_, i) => i !== e.index) }));
    case "moveTrack":
      return edit(s, e.id, (r) => ({ ...r, tracks: move(r.tracks, e.from, e.to) }));
    case "sleeve":
      return edit(s, e.id, (r) => ({ ...r, sleeve: e.sleeve }));
    case "toggleChannel":
      return edit(s, e.id, (r) => ({ ...r, channels: r.channels.includes(e.channel) ? r.channels.filter((c) => c !== e.channel) : [...r.channels, e.channel] }));
    case "splits":
      return edit(s, e.id, (r) => ({ ...r, splits: e.splits }));
    case "schedule":
      return edit(s, e.id, (r) => ({ ...r, status: "scheduled" }));
  }
}

/**
 * A track's take swapped for another version of it (spark audio-compose-unify S2: the master the person kept, from the
 * release wizard's Tracks step). The track keeps its place and everything a person wrote on it - title, version, ISRC,
 * credits, rights - and takes the new version's audio, length and take id. Unchanged when `from` is not on the release
 * or `to` already is (a track is on a release once).
 */
export function swapTrack(r: Release, from: string, to: ShelfTake): Release {
  if (!r.tracks.some((t) => t.takeId === from) || r.tracks.some((t) => t.takeId === to.takeId)) return r;
  return { ...r, tracks: r.tracks.map((t) => (t.takeId === from ? { ...t, takeId: to.takeId, audioHref: to.audioHref, durationS: to.durationS } : t)) };
}
