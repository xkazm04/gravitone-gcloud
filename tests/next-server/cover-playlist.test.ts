import { describe, expect, it } from "vitest";

import { listPlaylist, mergeListing, notReady, parsePlaylistUrl, sectionOf, trackFolder, type PlaylistTrack } from "@/lib/sound/cover/playlist";

const row = (n: number, videoId: string, extra: Partial<PlaylistTrack> = {}): PlaylistTrack => ({ n, videoId, title: `t${n}`, style: "", lyrics: "", ...extra });
const base = { url: "https://www.youtube.com/playlist?list=PLabcdefghij", listId: "PLabcdefghij", rights: "own" as const, listedAt: "2026-12-04T00:00:00Z" };

describe("parsePlaylistUrl", () => {
  it("takes a playlist link and a watch link carrying list=", () => {
    expect(parsePlaylistUrl("https://www.youtube.com/playlist?list=PLRpFESpVpkTU")).toEqual({ ok: true, value: { listId: "PLRpFESpVpkTU", url: "https://www.youtube.com/playlist?list=PLRpFESpVpkTU" } });
    const w = parsePlaylistUrl("https://music.youtube.com/watch?v=abcdefghijk&list=OLAK5uy_abcdef");
    expect(w.ok && w.value.listId).toBe("OLAK5uy_abcdef");
  });
  it("refuses another host, http, and a link with no list", () => {
    expect(parsePlaylistUrl("https://vimeo.com/playlist?list=PLabcdefghij").ok).toBe(false);
    expect(parsePlaylistUrl("http://www.youtube.com/playlist?list=PLabcdefghij").ok).toBe(false);
    expect(parsePlaylistUrl("https://www.youtube.com/watch?v=abcdefghijk").ok).toBe(false);
  });
});

describe("listPlaylist", () => {
  it("reads id, duration and title per line and skips noise", async () => {
    const stdout = Buffer.from("WARNING: x\nabcdefghijk\t120.5\tA - B\tC\nlmnopqrstuv\tNA\tPrivate\n");
    const r = await listPlaylist("u", { spawn: async () => ({ ok: true, stdout, stderr: "" }), ytdlp: "y" });
    expect(r.ok && r.value).toEqual([
      { n: 1, videoId: "abcdefghijk", title: "A - B\tC", durationS: 120.5 },
      { n: 2, videoId: "lmnopqrstuv", title: "Private" },
    ]);
  });
  it("answers yt-dlp's words when it fails", async () => {
    const r = await listPlaylist("u", { spawn: async () => ({ ok: false, error: "ERROR: playlist does not exist" }), ytdlp: "y" });
    expect(!r.ok && r.error.message).toBe("yt-dlp: ERROR: playlist does not exist");
  });
});

describe("mergeListing", () => {
  it("keeps a known track's style and cover, adds new ones blank, keeps a removed one at the end", () => {
    const prev = { ...base, tracks: [row(1, "aaaaaaaaaaa", { style: "lo-fi", coverId: "cov-1" }), row(2, "bbbbbbbbbbb", { style: "rock" })] };
    const m = mergeListing(prev, base, [
      { n: 1, videoId: "ccccccccccc", title: "new" },
      { n: 2, videoId: "aaaaaaaaaaa", title: "renamed", durationS: 99 },
    ]);
    expect(m.tracks.map((t) => [t.n, t.videoId, t.style, t.title])).toEqual([
      [1, "ccccccccccc", "", "new"],
      [1, "aaaaaaaaaaa", "lo-fi", "renamed"],
      [3, "bbbbbbbbbbb", "rock", "t2"],
    ]);
    expect(m.tracks[1]?.coverId).toBe("cov-1");
  });
});

describe("sectionOf and notReady", () => {
  it("is the whole song up to 360 s, else its first 360 s, and a row's own section wins", () => {
    expect(sectionOf(row(1, "x"), 200)).toEqual({ ok: true, value: { startS: 0, endS: 200 } });
    expect(sectionOf(row(1, "x"), 432)).toEqual({ ok: true, value: { startS: 0, endS: 360 } });
    expect(sectionOf(row(1, "x", { startS: 60, endS: 120 }), 432)).toEqual({ ok: true, value: { startS: 60, endS: 120 } });
    expect(sectionOf(row(1, "x", { startS: 0, endS: 5 }), 432).ok).toBe(false);
  });
  it("skips a track with no style", () => {
    expect(notReady(row(1, "x"))).toBe("no style");
    expect(notReady(row(1, "x", { style: "pop" }))).toBeUndefined();
  });
});

describe("trackFolder", () => {
  it("numbers the folder and strips what Windows refuses", () => {
    expect(trackFolder({ n: 7, title: 'A: "B" / C?. ' })).toBe("07 A B C");
  });
});
