// THE REDDIT PACK - what one finished reel needs to be posted to Reddit BY HAND (spark reel-reddit, 2026-11-23).
//
// Why by hand: since the Responsible Builder Policy, Reddit's Data API needs an approval a personal script is
// unlikely to get, its video upload is undocumented, and the communities that matter (r/dataisbeautiful first)
// expect the author to post [OC] themselves and answer in the thread. So this module writes words, never a
// request: a title per subreddit, the source comment r/dataisbeautiful requires as the FIRST top-level comment
// on an [OC] post (data source and tool), and which file to attach.
//
// Pure: the caller (pipeline/reel/reddit.mts) reads the reel's folder and hands the facts in. The subreddit
// table below names communities, not their rules: rules move, so the pack tells the operator to read the
// sidebar. The one rule stated is r/dataisbeautiful's [OC] rule, read from its wiki (rule 3) on 2026-11-23.
// A URL belongs in the source comment here - Reddit's rule asks for the specific page - unlike a YouTube
// description, where the owner keeps them out.

/** One file the operator can attach. */
export interface RedditVideo {
  /** "phone" | "desktop" for a film, "short" | "long" for a CLI cut. */
  readonly face: string;
  /** Path relative to the reel's folder. */
  readonly file: string;
  readonly seconds: number;
  readonly bytes?: number;
  readonly orientation: "vertical" | "landscape";
}

export interface RedditSource {
  readonly name: string;
  readonly url: string;
  readonly licence: string;
  /** Works the source itself cites, when the table records them. */
  readonly underlying?: readonly string[];
}

export interface RedditInput {
  readonly slug: string;
  /** The release title (publish.json), else the idea's. */
  readonly title: string;
  readonly unit: string;
  readonly tags: readonly string[];
  readonly source: RedditSource;
  readonly videos: readonly RedditVideo[];
  /** True when a Suno bed is laid under the picture. */
  readonly music: boolean;
}

export interface RedditPost {
  readonly subreddit: string;
  readonly title: string;
  /** Relative path of the file to attach. */
  readonly file: string;
  /** What to check before posting, one line. */
  readonly check: string;
}

export interface RedditPack {
  readonly posts: readonly RedditPost[];
  /** The first top-level comment, verbatim. */
  readonly sourceComment: string;
  readonly markdown: string;
}

/** Reddit's title limit. */
export const REDDIT_TITLE_MAX = 300;
const OC = "[OC]";

/** Topic communities by the words a reel's title, tags and unit carry. A hit is a lead to read, not a verdict. */
const TOPICS: readonly { readonly sub: string; readonly words: readonly string[] }[] = [
  { sub: "r/soccer", words: ["world cup", "football", "soccer", "fifa", "premier league", "goals", "uefa"] },
  { sub: "r/formula1", words: ["formula 1", "formula one", "f1", "grand prix"] },
  { sub: "r/eurovision", words: ["eurovision"] },
  { sub: "r/MapPorn", words: ["map", "empire", "empires", "territory", "border", "dynasty"] },
  { sub: "r/boxoffice", words: ["box office", "gross", "movie", "film"] },
  { sub: "r/gaming", words: ["video game", "game sales", "console", "nintendo", "playstation", "xbox"] },
  { sub: "r/energy", words: ["electricity", "energy", "power", "twh", "solar", "wind", "coal"] },
  { sub: "r/geography", words: ["population", "country", "countries", "city", "cities"] },
  { sub: "r/wikipedia", words: ["wikipedia", "page views", "lookups"] },
  { sub: "r/television", words: ["tv", "television", "streaming", "series"] },
  { sub: "r/artificial", words: ["ai", "chatgpt", "llm", "artificial intelligence"] },
];
const TOPIC_MAX = 3;

const hasWord = (text: string, word: string): boolean => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text);

/** The topic subreddits a reel's words point at, at most three, in table order. */
export function topicSubs(input: Pick<RedditInput, "title" | "tags" | "unit">): string[] {
  const text = [input.title, input.unit, ...input.tags].join(" ").toLowerCase();
  return TOPICS.filter((t) => t.words.some((w) => hasWord(text, w))).map((t) => t.sub).slice(0, TOPIC_MAX);
}

/** A title Reddit takes: one line, the [OC] tag once at the end, under 300 characters. */
export function ocTitle(title: string): string {
  const bare = title.replace(/\[oc\]/gi, " ").replace(/\s+/g, " ").trim();
  return `${bare.slice(0, REDDIT_TITLE_MAX - OC.length - 1).trim()} ${OC}`;
}

export function sourceComment(input: Pick<RedditInput, "source" | "music">): string {
  const s = input.source;
  const lines = [`Source: ${s.name} - ${s.url} (${s.licence})`];
  if (s.underlying !== undefined && s.underlying.length > 0) lines.push("", "Underlying estimates:", ...s.underlying.map((u) => `- ${u}`));
  lines.push("", "Tool: a custom HTML/JavaScript page drawn frame by frame in headless Chrome, encoded with ffmpeg.");
  if (input.music) lines.push("Music: an original bed made with Suno.");
  return lines.join("\n");
}

const pick = (videos: readonly RedditVideo[], o: RedditVideo["orientation"]): RedditVideo | undefined => videos.find((v) => v.orientation === o);
const mb = (b: number | undefined): string => (b === undefined ? "" : ` · ${(b / 1_000_000).toFixed(1)} MB`);

/** The pack, or the sentence that says why there is none. */
export function redditPack(input: RedditInput): RedditPack | string {
  if (input.videos.length === 0) return `reel ${input.slug} has no finished video yet: cut it (or encode the film) first`;
  for (const k of ["name", "url", "licence"] as const) if (input.source[k].trim() === "") return `reel ${input.slug}: the table's source has no ${k}, and r/dataisbeautiful requires a specific source`;
  // Landscape reads on a desktop feed, where r/dataisbeautiful is mostly browsed; vertical suits the app feeds.
  const wide = pick(input.videos, "landscape") ?? (input.videos[0] as RedditVideo);
  const tall = pick(input.videos, "vertical") ?? wide;
  const title = ocTitle(input.title);
  const posts: RedditPost[] = [
    { subreddit: "r/dataisbeautiful", title, file: wide.file, check: "flair OC; the source comment below goes in as the FIRST top-level comment" },
    ...topicSubs(input).map((sub) => ({ subreddit: sub, title: input.title.trim(), file: tall.file, check: "read the sidebar: self-promotion and video rules differ per community" })),
  ];
  const comment = sourceComment(input);
  const markdown = [
    `# ${input.title.trim()} - Reddit`,
    "",
    "## Files",
    ...input.videos.map((v) => `- ${v.face}: \`${v.file}\` · ${v.orientation} · ${Math.round(v.seconds)} s${mb(v.bytes)}`),
    "",
    "## Posts",
    ...posts.flatMap((p) => ["", `### ${p.subreddit}`, "", `Title: ${p.title}`, "", `File: \`${p.file}\``, "", `Check: ${p.check}`]),
    "",
    "## Source comment",
    "",
    "```",
    comment,
    "```",
    "",
    "## In the thread",
    "",
    "- Reply to comments in the first hour; one post per community, a day apart.",
    "",
  ].join("\n");
  return { posts, sourceComment: comment, markdown };
}
