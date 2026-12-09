import { describe, expect, it } from "vitest";

import { startPlay, type Play } from "@gt/domain/gameRun";

import { recallAt, standing } from "../src/game.ts";
import { GAME } from "./fixtureGame.ts";

// THE LINE THE CHOICES ANSWER (owner, 2026-12-09: "keep visible last message before decision"): once every line of a screen is
// read and its choices are up, the last line stays in front of the player, named by its speaker.

const p0 = startPlay(GAME) as Play;
const at = (line: number) => standing(GAME, { ...p0, line });

describe("the line the choices answer", () => {
  it("is the screen's last line, by its speaker, once the choices are up", () => {
    expect(recallAt(GAME, at(2), 2)).toEqual({ speaker: "Mara", text: "It always is." });
  });
  it("is absent while a line is still told, or with nothing to choose", () => {
    expect(recallAt(GAME, at(1), 2)).toBeUndefined();
    expect(recallAt(GAME, at(2), 0)).toBeUndefined();
    expect(recallAt(GAME, undefined, 2)).toBeUndefined();
  });
});
