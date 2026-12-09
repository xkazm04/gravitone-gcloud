// SONG TREES, A FIXTURE - a seeded, deterministic library at the real store's scale (scout
// 2026-11-23: 24 takes + 133 Suno clips, 21 titles on 2-3 clips). ~30 songs of 1-12 tracks and
// ~25 loose tracks, some with a same-title suggestion and some with none, and three loose
// same-title pairs that suggest each other. Honest states only:
// most tracks are unscored, some are partly scored, a few are rejected, a few have no audio.
// `srcPool` lends the served fixture takes' audio so Play works in the prototype.
import { briefCheck } from "@gt/ui/components/audio/brief.ts";
import { readRubric, type Ratings } from "@gt/ui/components/audio/rubric.ts";

import type { LooseTrack, SongTree, SongTreeView, Suggestion, TrackHow, TrackKey, TreeEdge, TreeTrack } from "./view.ts";

const TITLES = [
  "keep the window cracked", "wasteland drive", "stay here", "harbor glass", "low tide", "paper satellites", "night bus to nowhere",
  "copper rain", "the long way home", "salt and static", "glasshouse summer", "midnight inventory", "slow orbit", "radio silence",
  "ember season", "ghosts in the hallway", "cold coffee", "northbound", "fever dream lullaby", "dust on the dial", "parallel lines",
  "velvet alarm", "small hours", "lighthouse keeper", "rooftop weather", "borrowed thunder", "after the flood", "neon prayer",
  "quiet machine", "kite string", "orchard fire", "blue hour", "tin can phone", "far from shore",
];
const PAIRS = ["porch light", "static bloom", "glass elevator"];
const GENRES = ["synthwave", "dream pop", "indie folk", "lo-fi", "darkwave", "city pop", null] as const;
const PROVIDERS = ["suno", "suno", "suno", "local", "elevenlabs"] as const;
const DIMS = ["melody", "instrument_choice", "instrument_quality"] as const;
const UNASKED = briefCheck("music", { tempoBpm: null, key: null, durationS: null }, null);

/** mulberry32: the same seed draws the same library every time. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function songTreeFixture(srcPool: readonly string[] = [], seed = 2026_11_23): SongTreeView {
  const r = rng(seed);
  const pickOf = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const tracks: Record<TrackKey, TreeTrack> = {};
  let n = 0;
  const day0 = Date.parse("2026-09-01T10:00:00Z");

  const make = (title: string, genre: string | null, dayOffset: number, provider?: string): TreeTrack => {
    n++;
    const prov = provider ?? pickOf(PROVIDERS);
    const store = prov === "suno" ? "clip" : "take";
    const id = `${store === "clip" ? "sc" : "tk"}-${n.toString(16).padStart(6, "0")}`;
    const key = `${store}:${id}`;
    const roll = r();
    const ratings: Record<string, number | null> = {};
    if (roll < 0.45) for (const d of DIMS) ratings[d] = 3 + Math.floor(r() * 8);
    else if (roll < 0.6) ratings[DIMS[Math.floor(r() * 3)] as string] = 2 + Math.floor(r() * 9);
    const verdict = r() < 0.1 ? "rejected" : "kept";
    const src = srcPool.length === 0 || r() < 0.08 ? null : (srcPool[n % srcPool.length] as string);
    const t: TreeTrack = {
      key,
      ref: { store, id },
      id: key,
      title,
      provider: prov,
      verdict,
      genre,
      createdAt: new Date(day0 + dayOffset * 86_400_000 + Math.floor(r() * 80_000_000)).toISOString(),
      durationS: r() < 0.1 ? null : 95 + Math.floor(r() * 180),
      src,
      // A fixture clip's page: the shape of a real one, no rng drawn (the seeded library stays the same).
      sunoUrl: store === "clip" ? `https://suno.com/song/00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}` : null,
      ratings: ratings as Ratings,
      rubric: readRubric({ kind: "music", loop: null, verdict, ratings: ratings as Ratings }),
      brief: UNASKED,
    };
    tracks[key] = t;
    return t;
  };

  const songs: SongTree[] = [];
  const songCount = 30;
  for (let i = 0; i < songCount; i++) {
    const title = TITLES[i] as string;
    const genre = pickOf(GENRES);
    let day = Math.floor(r() * 60);
    const root = make(title, genre, day, "suno");
    const edges: TreeEdge[] = [];
    const members: TreeTrack[] = [root];
    // A long tail: most songs are 1-4 tracks, a few are deep families of 8-12.
    const size = r() < 0.2 ? 8 + Math.floor(r() * 5) : 1 + Math.floor(r() * 4);
    while (members.length < size) {
      const parent = members[Math.floor(r() * members.length)] as TreeTrack;
      const roll = r();
      const how: Exclude<TrackHow, "root"> = roll < 0.35 ? "version" : roll < 0.55 ? "master" : roll < 0.78 ? "remake" : "cover";
      day += 1 + Math.floor(r() * 6);
      const child = make(how === "cover" ? `${title} (cover)` : title, genre, day, how === "master" ? "local" : how === "remake" ? "suno" : undefined);
      edges.push({ child: child.key, parent: parent.key, how, by: "link" });
      members.push(child);
    }
    // Stored-shaped ids (st-<12hex>): a fixture match crosses the same door as a real one.
    songs.push({ id: `st-${(i + 1).toString(16).padStart(12, "0")}`, title, genre, root: root.key, edges });
  }

  // Loose: same-title clips the read only suggests, and tracks with nothing to go on.
  const loose: LooseTrack[] = [];
  for (let i = 0; i < 26; i++) {
    const titled = i < 16;
    const song = titled ? (songs[Math.floor(r() * songs.length)] as SongTree) : null;
    const title = song !== null ? song.title : (TITLES[songCount + (i % (TITLES.length - songCount))] as string) + (i >= 20 ? ` ${i - 19}` : "");
    const t = make(title, song?.genre ?? pickOf(GENRES), 40 + Math.floor(r() * 40), "suno");
    const suggestions: Suggestion[] =
      song === null
        ? []
        : [{ song: song.id, parent: song.root, how: r() < 0.6 ? "remake" : "version", why: "same title" }];
    if (song !== null && r() < 0.25) {
      const other = songs[(songs.indexOf(song) + 3) % songs.length] as SongTree;
      if (other.genre === song.genre) suggestions.push({ song: other.id, parent: other.root, how: "cover", why: "same style" });
    }
    loose.push({ key: t.key, suggestions });
  }
  // Loose pairs of one title and no song: each suggests the other as the root of a song not yet stored
  // (`derived:<peer>`, lib/sound/songTrees.ts) - every track on the real store today is loose this way.
  for (const title of PAIRS) {
    const genre = pickOf(GENRES);
    const a = make(title, genre, 70 + Math.floor(r() * 10), "suno");
    const b = make(title, genre, 72 + Math.floor(r() * 10), "suno");
    const peer = (k: TrackKey): Suggestion => ({ song: `derived:${k}`, parent: k, how: "remake", why: "same title" });
    loose.push({ key: a.key, suggestions: [peer(b.key)] }, { key: b.key, suggestions: [peer(a.key)] });
  }
  return { tracks, songs, loose };
}
