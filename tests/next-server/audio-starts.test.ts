// COVER AND HUNT AS COMPOSE'S STARTS (spark audio-compose-unify S2): their rooms' rows and cards, the desks' own links
// and the studio's start cards all address `?s=compose&start=cover|hunt`; an old `?s=cover|hunt` lands there with every
// param it carried; the column marks the start's own row while its desk is drawn. A person's turn that carries a take
// draws it as a chip before the agent answers; a crowned music leaf continues in Compose, an sfx one does not.
import { describe, expect, it } from "vitest";

import { currentRoom, deskHref, legacyStartHref } from "../../app/(studio)/audio/_audio/desk.ts";
import { crownedTakes } from "../../app/(studio)/audio/_hunt/Continue.tsx";
import { huntHref } from "../../app/(studio)/audio/_hunt/url.ts";
import { STARTS } from "../../app/(studio)/audio/studio/_view/starters.ts";
import { takeChip } from "../../app/(studio)/audio/studio/_view/thread.ts";
import { parseStudioUrl } from "../../app/(studio)/audio/studio/url.ts";

describe("the starts' addresses", () => {
  it("the Cover and Hunt rows, and the start cards, open the start under compose", () => {
    expect(deskHref({ section: "cover", kind: "music" })).toBe("/audio?s=compose&start=cover");
    expect(deskHref({ section: "hunt", kind: "sfx" })).toBe("/audio?s=compose&start=hunt&kind=sfx");
    expect(deskHref({ section: "arrange", kind: "sfx" })).toBe("/audio?s=arrange&kind=sfx");
    expect(STARTS.find((x) => x.id === "cover")?.href).toBe("/audio?s=compose&start=cover");
    expect(STARTS.find((x) => x.id === "hunt")?.href).toBe("/audio?s=compose&start=hunt");
  });

  it("the hunt desk's links stay inside compose, the kind and the hunt kept", () => {
    expect(huntHref("music", null)).toBe("/audio?s=compose&start=hunt");
    expect(huntHref("sfx", "hn-efdbee99ac")).toBe("/audio?s=compose&start=hunt&kind=sfx&h=hn-efdbee99ac");
    expect(parseStudioUrl({ s: "compose", start: "hunt", h: "hn-1" }).start).toBe("hunt");
  });

  it("an old ?s=cover / ?s=hunt lands on the start with every param it carried; any other address is not one", () => {
    expect(legacyStartHref({ s: "cover", cover: "cov-0000000000a1", fixture: "picked" })).toBe("/audio?s=compose&start=cover&cover=cov-0000000000a1&fixture=picked");
    expect(legacyStartHref({ s: "hunt", kind: "sfx", h: "hn-efdbee99ac" })).toBe("/audio?s=compose&start=hunt&kind=sfx&h=hn-efdbee99ac");
    expect(legacyStartHref({ s: ["hunt", "cover"], h: ["hn-1", "hn-2"] })).toBe("/audio?s=compose&start=hunt&h=hn-1");
    expect(legacyStartHref({ s: "compose", start: "cover" })).toBeUndefined();
    expect(legacyStartHref({ s: "arrange" })).toBeUndefined();
    expect(legacyStartHref({})).toBeUndefined();
  });

  it("the column marks the start's row while its desk is drawn in make's place", () => {
    expect(currentRoom({ s: "compose", start: "cover" })).toBe("cover");
    expect(currentRoom({ s: "studio", start: "hunt", stage: "make" })).toBe("hunt");
    expect(currentRoom({ s: "compose", start: "hunt", stage: "package" })).toBe("compose");
    expect(currentRoom({ s: "compose" })).toBe("compose");
    expect(currentRoom({ s: "arrange", start: "cover" })).toBe("arrange");
  });
});

describe("a take a turn carries", () => {
  const facts = { "st-abc": { takeId: "st-abc", name: "paper-lanterns-cover-take2.mp3", durationS: 41.5, href: "/api/sound/takes/st-abc/file", measured: {} } };
  it("draws its name, length and file; a take this server lacks is named by its id, nothing to play", () => {
    expect(takeChip({ takeId: "st-abc" }, facts)).toEqual({ takeId: "st-abc", name: "paper-lanterns-cover-take2.mp3", durationS: 41.5, href: "/api/sound/takes/st-abc/file" });
    expect(takeChip({ takeId: "st-gone" }, facts)).toEqual({ takeId: "st-gone", name: "st-gone", durationS: null, href: null });
  });
  it("draws nothing for a turn with no take, or a verdict (its chips already name the file)", () => {
    expect(takeChip({}, facts)).toBeNull();
    expect(takeChip({ takeId: "st-abc", verdict: { promptId: "p1", clip: "a" } }, facts)).toBeNull();
  });
});

describe("a crowned hunt leaf", () => {
  const leaf = (id: string, winner: boolean, takeIds: readonly string[]) => ({ id, parentId: null, axis: "tempo", label: id, rationale: "", provider: "elevenlabs", technique: [], prompt: "", durationS: 30, state: "rendered" as const, takeIds, winner, error: null, negative: null, tempoBpm: null, key: null, loop: null });
  const take = (id: string, verdict: "unjudged" | "kept" | "rejected") => ({ id, title: id, src: null, peaks: [], lengthS: 30, lufs: null, verdict, stage: null });
  it("continues with the take its crown kept; an sfx hunt continues nothing", () => {
    const nodes = [leaf("slow", true, ["st-1", "st-2"]), leaf("fast", false, ["st-3"]), leaf("bare", true, [])];
    const takes = { "st-1": take("st-1", "kept"), "st-2": take("st-2", "unjudged"), "st-3": take("st-3", "kept") };
    expect(crownedTakes({ kind: "music", nodes, takes }).map((c) => [c.leaf.id, c.takeId])).toEqual([["slow", "st-1"]]);
    expect(crownedTakes({ kind: "music", nodes: [leaf("slow", true, ["st-2"])], takes }).map((c) => c.takeId)).toEqual(["st-2"]);
    expect(crownedTakes({ kind: "sfx", nodes, takes })).toEqual([]);
  });
});
