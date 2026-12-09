import { describe, expect, it } from "vitest";

import { ocTitle, REDDIT_TITLE_MAX, redditPack, sourceComment, topicSubs, type RedditInput } from "../../lib/reel/reddit.ts";

// THE REDDIT PACK (lib/reel/reddit.ts): words for a post the operator makes by hand. Its promises: the [OC]
// tag once, a title Reddit takes, a source comment that names the specific page, its licence and the tool, a
// landscape file for r/dataisbeautiful, and no pack at all for a reel with no video or no named source.

const INPUT: RedditInput = {
  slug: "empires",
  title: "The Largest Empires in History, 3000 BC to 1920, by Land Area",
  unit: "million km2 of dry land",
  tags: ["largest empires", "history map"],
  source: { name: "Wikipedia, \"List of largest empires\"", url: "https://en.wikipedia.org/wiki/List_of_largest_empires", licence: "CC BY-SA 4.0", underlying: ["Taagepera (1978)"] },
  videos: [
    { face: "desktop", file: "film/release-desktop.mp4", seconds: 120, bytes: 48_870_710, orientation: "landscape" },
    { face: "phone", file: "film/release-phone.mp4", seconds: 60, orientation: "vertical" },
  ],
  music: true,
};

describe("reddit pack", () => {
  it("tags the title [OC] once, at the end, inside Reddit's limit", () => {
    expect(ocTitle("Goals [oc] per match")).toBe("Goals per match [OC]");
    const long = ocTitle("x".repeat(400));
    expect(long.length).toBeLessThanOrEqual(REDDIT_TITLE_MAX);
    expect(long.endsWith(" [OC]")).toBe(true);
  });

  it("names the specific page, its licence, the works it cites, the tool and the music", () => {
    const c = sourceComment(INPUT);
    expect(c).toContain("https://en.wikipedia.org/wiki/List_of_largest_empires (CC BY-SA 4.0)");
    expect(c).toContain("- Taagepera (1978)");
    expect(c).toContain("Tool:");
    expect(c).toContain("Suno");
    expect(sourceComment({ ...INPUT, music: false })).not.toContain("Suno");
  });

  it("matches topic communities on whole words only", () => {
    expect(topicSubs(INPUT)).toEqual(["r/MapPorn"]);
    expect(topicSubs({ title: "Formula 1 wins by driver", unit: "wins", tags: [] })).toEqual(["r/formula1"]);
    // "ai" inside "Spain" or "paint" is not a hit.
    expect(topicSubs({ title: "Paint sales in Spain", unit: "litres", tags: [] })).toEqual([]);
  });

  it("posts the landscape file to r/dataisbeautiful and the vertical one to topic communities", () => {
    const pack = redditPack(INPUT);
    if (typeof pack === "string") throw new Error(pack);
    expect(pack.posts[0]).toMatchObject({ subreddit: "r/dataisbeautiful", file: "film/release-desktop.mp4", title: `${INPUT.title} [OC]` });
    expect(pack.posts.slice(1).every((p) => p.file === "film/release-phone.mp4")).toBe(true);
    expect(pack.markdown).toContain(pack.sourceComment);
    expect(pack.markdown).toContain("48.9 MB");
  });

  it("refuses a reel with no video, or a source with no page or licence", () => {
    expect(redditPack({ ...INPUT, videos: [] })).toMatch(/no finished video/);
    expect(redditPack({ ...INPUT, source: { ...INPUT.source, url: " " } })).toMatch(/no url/);
    expect(redditPack({ ...INPUT, source: { ...INPUT.source, licence: "" } })).toMatch(/no licence/);
  });
});
