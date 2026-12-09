// WHICH SUNO SONG A LOCAL TAKE IS (lib/sound/suno/links.ts planSunoLinks), pure: a title naming exactly one live clip
// links it (its page, and its lyrics box as structure when the take holds none); a title shared by versions links only
// when the take's measured length names one of them; nothing recorded is overwritten; an archived clip is no match.

import { describe, expect, it } from "vitest";

import { linkTitleKey, planSunoLinks } from "../../lib/sound/suno/links.ts";
import type { SoundTake } from "../../lib/sound/types.ts";
import type { SunoClip } from "../../lib/suno/types.ts";

const take = (id: string, title: string, over: Partial<SoundTake> = {}): SoundTake =>
  ({ id, kind: "music", title, provider: "local", origin: "import", durationS: null, measured: null, ...over }) as SoundTake;
const clip = (id: string, title: string, over: Partial<SunoClip> = {}): SunoClip =>
  ({ id, songId: id, url: `https://suno.com/song/${id}`, title, durationS: 180, origin: "library", prompt: { style: "x" }, ...over }) as SunoClip;

describe("planSunoLinks", () => {
  it("links a title that names one clip, with its lyrics as structure", () => {
    const p = planSunoLinks([take("st-a", "Stay Here (1)")], [clip("c1", "stay here", { prompt: { style: "x", lyrics: "[Verse]\nwords" } })]);
    expect(p.link).toEqual([{ take: "st-a", title: "Stay Here (1)", sunoUrl: "https://suno.com/song/c1", structure: "[Verse]\nwords" }]);
    expect(linkTitleKey("Take It Slow — Elastic Bass Solo")).toBe("take it slow elastic bass solo");
  });

  it("leaves versions of one title to the person, unless the measured length names one", () => {
    const clips = [clip("c1", "Hypnotic", { durationS: 200 }), clip("c2", "Hypnotic", { durationS: 231.4 })];
    expect(planSunoLinks([take("st-a", "Hypnotic")], clips).ambiguous).toEqual([{ take: "st-a", title: "Hypnotic", urls: ["https://suno.com/song/c1", "https://suno.com/song/c2"] }]);
    const timed = planSunoLinks([take("st-a", "Hypnotic", { measured: { durationS: 230.6 } as SoundTake["measured"] })], clips);
    expect(timed.link.map((l) => l.sunoUrl)).toEqual(["https://suno.com/song/c2"]);
  });

  it("never overwrites a recorded link or structure, and skips archived clips, Suno takes and sfx", () => {
    const clips = [clip("c1", "Room", { prompt: { style: "x", lyrics: "[Hook]" } }), clip("c2", "Gone", { archivedAt: "2026-11-01T00:00:00.000Z" })];
    const p = planSunoLinks(
      [take("st-a", "Room", { structure: "[Mine]" }), take("st-b", "Room", { sunoUrl: "https://suno.com/s/keep1234" }), take("st-c", "Gone"), take("st-d", "Room", { provider: "suno" }), take("st-e", "Room", { kind: "sfx" })],
      clips,
    );
    expect(p.link).toEqual([{ take: "st-a", title: "Room", sunoUrl: "https://suno.com/song/c1" }]);
    expect(p.unmatched).toEqual([{ take: "st-c", title: "Gone" }]);
  });
});
