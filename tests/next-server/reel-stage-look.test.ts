// ONE REEL VOCABULARY (WP-A, 2026-11-22): /reels and /scout/canvas read the same folders, so they spell a stage with
// the same label and hue (lib/reel/stageLook.ts) and count them with the same tally. A reel the older CLI cut path
// made (a plan and a cut record, no film) is its own stage, `cut`, that waits on nobody - before this it read as
// "data, yours" because the stage machine knew only the film model.
import { describe, expect, it } from "vitest";

import { FILM_STAGES, filmStageOf } from "../../lib/reel/film.ts";
import { STAGE_LOOK, tallyReels, WALK } from "../../lib/reel/stageLook.ts";
import type { ReelVerdicts } from "../../lib/reel/store.ts";
import type { ReelState } from "../../lib/reel/types.ts";
import { FIXTURE_REELS } from "../../app/(studio)/reels/_port/fixtureData.ts";
import { openStepOf, stepState } from "../../app/(studio)/reels/[slug]/_steps/view.ts";
import { REEL_PLACE, reelHead, reelLook, reelTally } from "../../app/(studio)/scout/canvas/_canvas/scene/reels.ts";

const NONE: ReelVerdicts = { v: 1, stops: {} };
const IDEA = { title: "Every Formula One win, race by race", hook: "Who has won the most Formula One races?", path: "Farina, Fangio, Clark, Prost, Schumacher, Hamilton" };
const legacy = (stage: "briefed" | "proofed" | "cut"): ReelState => ({
  v: 1,
  slug: "f1-wins",
  stage: "planned",
  idea: IDEA,
  tableSha: "7".repeat(64),
  cuts: { short: { stage, frames: 1800, dataSha: "3".repeat(64) } },
  updatedAt: "2026-11-17T09:15:06.844Z",
});

describe("a legacy cut reel", () => {
  it("is at `cut`, not at its data, whichever cut stage the older pipeline reached", () => {
    for (const s of ["briefed", "proofed", "cut"] as const) expect(filmStageOf(legacy(s), NONE), s).toBe("cut");
    // The same reel without its cut record is a table waiting on the data stop.
    expect(filmStageOf({ ...legacy("cut"), cuts: {} }, NONE)).toBe("data");
  });

  it("waits on nobody, sits outside the walk, and is spelled for what it is", () => {
    expect(STAGE_LOOK.cut).toMatchObject({ label: "older cut", yours: false, standing: "aside" });
    expect(WALK).not.toContain("cut");
  });

  it("opens no step on its page and its data step reads done", () => {
    const d = FIXTURE_REELS.find((r) => r.stage === "cut");
    if (d === undefined) throw new Error("no cut reel in the fixture");
    expect(openStepOf("cut")).toBeUndefined();
    expect(stepState("data", d)).toBe("done");
  });
});

describe("the shared stage look", () => {
  it("covers every FilmStage with a label, and no two stages share one", () => {
    expect(Object.keys(STAGE_LOOK).sort()).toEqual([...FILM_STAGES].sort());
    const labels = FILM_STAGES.map((s) => STAGE_LOOK[s].label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("the canvas places every stage, and its words are /reels' labels", () => {
    for (const s of FILM_STAGES) {
      expect(REEL_PLACE[s], s).toBeDefined();
      expect(reelLook({ reel: { slug: "x", title: "X", hook: "h", stage: s, strip: [], updatedAt: "2026-11-22" } })?.word).toBe(STAGE_LOOK[s].label);
    }
    // The operator's turn is the canvas's waiting state, and nothing else is.
    for (const s of FILM_STAGES) expect(REEL_PLACE[s].state === "made", s).toBe(STAGE_LOOK[s].yours);
    expect(REEL_PLACE.cut.state).not.toBe("made");
  });
});

describe("tallyReels", () => {
  const rows = (...stages: (typeof FILM_STAGES)[number][]) => stages.map((stage) => ({ stage }));

  it("counts the operator's turn, the released and the cuts", () => {
    expect(tallyReels(rows("data", "review", "review", "sound", "release", "released", "cut", "cut", "idea", "dropped"))).toEqual({ total: 10, yours: 5, released: 1, archived: 0, cut: 2, dropped: 1 });
    expect(tallyReels([{ stage: "released", archivedBytes: 1e9 }]).archived).toBe(1);
    expect(tallyReels([])).toEqual({ total: 0, yours: 0, released: 0, archived: 0, cut: 0, dropped: 0 });
  });

  it("the canvas reels river head reads the same numbers /reels' head does", () => {
    const items = FIXTURE_REELS.map((r) => ({ reel: { slug: r.slug, title: r.title, hook: r.hook, stage: r.stage, strip: r.strip, updatedAt: r.updatedAt } }));
    const canvas = reelTally({ items } as unknown as Parameters<typeof reelTally>[0]);
    expect(canvas).toEqual(tallyReels(FIXTURE_REELS.map((r) => ({ stage: r.stage }))));
    expect(canvas.yours).toBe(4);
    expect(reelHead(canvas)).toBe("4 yours");
    expect(reelHead({ ...canvas, yours: 0 })).toBe(`${canvas.released}/${canvas.total} released`);
  });
});
