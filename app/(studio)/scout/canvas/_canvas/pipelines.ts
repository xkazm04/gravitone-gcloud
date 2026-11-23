// THE STUDIO'S CONTENT FAMILIES as the canvas draws them: each family's stations from idea to publish, the tool that
// runs each and whether it exists today (`exists: false` is drawn as planned). Read off the studio's real pipelines on
// 2026-11-19 (the contest's staged pipelines.json). `x` is a station's longitude, the order the record's stages run in
// (0 = seed ... 5 = output, 6.5 = the publishing coast); ./lanes/achieved.ts measures how far work got along it.
//
// SECTIONS are the one header every family shares: phases ordered by what each settles for the next (registry
// production-pipeline-phasing: what it is about, what it stands on, what will be seen, the render, the cut, the
// release). Every station is filed under one section, so a song's boards, a video's storyboard and a production's
// look all sit in the same column; a family with no station in a section leaves that column empty, which is the
// truth about that family, not a gap in the drawing.

export const SECTIONS = [
  { key: "idea", name: "Idea" },
  { key: "ground", name: "Ground" },
  { key: "plan", name: "Plan" },
  { key: "make", name: "Make" },
  { key: "cut", name: "Cut" },
  { key: "release", name: "Release" },
] as const;
export type SectionKey = (typeof SECTIONS)[number]["key"];

export type Station = { readonly id: string; readonly name: string; readonly tool: string; readonly exists: boolean; readonly x: number; readonly sec: SectionKey;
  /** Its word in a column header, where a section holds several stations. */
  readonly short: string;
};
export type FamilyKey = "song" | "video" | "reel" | "production" | "games";
export type Family = { readonly key: FamilyKey; readonly name: string; readonly engine: string; readonly volume: string; readonly stations: readonly Station[] };

const SHORT: Readonly<Record<string, string>> = { "song-seed": "Song idea", "suno-take": "Takes", pick: "Pick", master: "Master", timeline: "Timeline", "board-a": "Board A", "board-t": "Board T", "board-b": "Board B", derived: "Derived", idea: "Idea", outline: "Outline", seed: "Seed", keyframes: "Keyframes", clips: "Clips", film: "Film", deliver: "Deliver", publish: "Publish", storyboard: "Storyboard", cut: "Cut", table: "Source table", strip: "8 s strip", "reel-cut": "Full cut", track: "Track", look: "Look", cast: "Cast", concepts: "Concepts", screens: "Screens", art: "Pictures", lines: "Lines", playable: "Playable" };
const st = (id: string, name: string, tool: string, x: number, sec: SectionKey, exists = true): Station => ({ id, name, tool, exists, x, sec, short: SHORT[id] ?? name });

export const FAMILIES: Readonly<Record<FamilyKey, Family>> = {
  song: {
    key: "song",
    name: "Songs",
    engine: "Suno v6 + local mastering + the GPU film engine",
    volume: "3 imported takes · 5 finished music videos · one film paused at 1:46 of 3:22",
    stations: [
      st("song-seed", "Song idea / style prompt", "operator + scout seed", 0, "idea"),
      st("suno-take", "Generation (takes)", "Suno v6", 0.8, "ground"),
      st("pick", "Take picked", "operator", 1.5, "ground"),
      st("master", "Mastering", "local pedalboard sidecar", 2.1, "ground"),
      st("timeline", "Timeline map", "one Gemini call", 2.6, "plan"),
      st("board-a", "Board A · mood directions", "Leonardo GPT Image 2.5", 3, "plan"),
      st("board-t", "Board T · treatments", "three.js on the GPU", 3.35, "plan"),
      st("board-b", "Board B · story per section", "three.js", 3.7, "plan"),
      st("film", "Film · beat-grid shot plan", "three.js film engine", 4.4, "make"),
      st("deliver", "Deliver · 10-bit HEVC", "deliver.mts", 5.75, "release"),
      st("publish", "Publish", "YouTube upload via the publish tick", 6.5, "release"),
    ],
  },
  video: {
    key: "video",
    name: "Generated video",
    engine: "scout nights → Codex / Leonardo keyframes → MiniMax H3 / LTX-2.5 clips",
    volume: "seeds, ideas and 115 storyboards; channels F1, F2, S1, K1",
    stations: [
      st("seed", "Seed", "scout night", 0, "idea"),
      st("derived", "Derived seed", "scout night", 1, "idea"),
      st("idea", "Idea artboard", "scout night", 2, "idea"),
      st("outline", "Outline accepted", "operator", 2.5, "idea"),
      st("storyboard", "Storyboard · five frames", "Codex image_gen", 3, "plan"),
      st("keyframes", "Keyframes", "Leonardo GPT Image 2.5 / Codex", 4, "make"),
      st("clips", "Clips", "MiniMax H3 · LTX-2.5", 4.5, "make"),
      st("cut", "Cut with sound", "trailer cut.mts", 5, "cut"),
      st("deliver", "Deliver", "deliver.mts", 5.75, "release"),
      st("publish", "Publish", "YouTube upload via the publish tick", 6.5, "release"),
    ],
  },
  production: {
    key: "production",
    name: "Productions",
    engine: "a music clip as a graph: Codex keyframes from the Opus seat → MiniMax H3 takes → the cut",
    volume: "",
    stations: [
      st("track", "Track · timeline map", "one Gemini call", 0, "ground"),
      st("look", "Look · room plates", "Codex image_gen", 1, "plan"),
      st("cast", "Cast · character core", "kernel chr: record", 2, "plan"),
      st("keyframes", "Keyframes", "Codex image_gen", 3, "make"),
      st("clips", "Clips · takes", "MiniMax H3 Ref2VA", 4, "make"),
      st("cut", "Cut", "assemble.mts", 5, "cut"),
    ],
  },
  // A decision story's road (spark games S2 WP7): @gt/domain/game GAME_STAGES, one station each, in that order - a
  // game's stage is the first of them it has not cleared (gameStageOf). Filed under the sections in the same order:
  // the concepts settle what it is about, the outline (endings, flags) what the screens stand on, the screens what will
  // be seen, pictures, cast and lines are the making, and a playable game is the whole put together (the Cut column).
  games: {
    key: "games",
    name: "Games",
    engine: "a decision story: the game agent's screens → Codex pictures → cast voices → ElevenLabs lines",
    volume: "",
    stations: [
      st("concepts", "Concepts · one picked", "game agent · the owner picks", 0, "idea"),
      st("outline", "Outline · endings, flags", "game agent", 0.9, "ground"),
      st("screens", "Screens written", "game agent", 1.8, "plan"),
      st("art", "Pictures · picked", "Codex image_gen (game-art)", 2.7, "make"),
      st("cast", "Cast · voices", "the owner casts", 3.6, "make"),
      st("lines", "Lines voiced", "ElevenLabs (game-lines)", 4.5, "make"),
      st("playable", "Playable", "play-through", 5.4, "cut"),
    ],
  },
  reel: {
    key: "reel",
    name: "Data reels",
    engine: "a named public table, authored in code, rendered on the local GPU",
    volume: "channels D1 and D2",
    stations: [
      st("outline", "Outline accepted", "operator", 2, "idea"),
      st("table", "Named source table", "fetch + door", 2.5, "ground"),
      st("strip", "8 s strip on the Board", "GPU reel renderer", 4, "plan"),
      st("reel-cut", "Full reel cut", "GPU reel renderer", 5, "cut"),
      st("deliver", "Deliver", "deliver.mts", 5.75, "release"),
      st("publish", "Publish", "YouTube upload via the publish tick", 6.5, "release"),
    ],
  },
};

export const FAMILY_ORDER: readonly FamilyKey[] = ["song", "video", "reel"];
/** The basins drawn, north to south. The production basin (spark character-cores S1) is drawn only while a side holds a
 *  production, south of the reels; the games basin (spark games S2 WP7) only while it holds a game, southernmost. */
export const basinOrder = (has: { readonly productions: boolean; readonly games: boolean }): readonly FamilyKey[] => [
  ...FAMILY_ORDER,
  ...(has.productions ? (["production"] as const) : []),
  ...(has.games ? (["games"] as const) : []),
];

/** Where a station sits across the shared header, 0..1: inside its section's column, the section's stations evenly
 *  spaced in their order. */
const U = new Map<Station, number>();
for (const fam of Object.values(FAMILIES)) {
  SECTIONS.forEach((sec, k) => {
    const here = fam.stations.filter((s) => s.sec === sec.key);
    here.forEach((s, j) => U.set(s, (k + (j + 0.5) / here.length) / SECTIONS.length));
  });
}
export const stationU = (s: Station): number => U.get(s) ?? 0;

/** A longitude's place across the shared header, for one family: the furthest station at or before it (the same rule
 *  ./lanes/achieved.ts counts by). Before the family's first station: the start of the header. */
export function lonU(fam: FamilyKey, lon: number): number {
  let u = 0;
  for (const s of FAMILIES[fam].stations) if (s.x <= lon + 1e-6) u = stationU(s);
  return u;
}
