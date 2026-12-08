import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SHELL_PAGES } from "@gt/domain/gameShell";
import { parseGameSave } from "@gt/domain/gameSave.schema";

import { ShellStill } from "../src/components/ShellStill.tsx";
import { standing } from "../src/game.ts";
import { pageView } from "../src/shell/pages.ts";
import { sampleInput, sampleOf } from "../src/shell/sample.ts";
import { GAME } from "./fixtureGame.ts";

// THE GAME A MENU IS JUDGED ON BEFORE ANYBODY HAS PLAYED IT: real saves of this story, the same every time, with something on
// every page.

describe("a game half way through", () => {
  const s = sampleOf(GAME);

  it("stands on a spoken line past the first scene and before an end", () => {
    const here = standing(GAME, s.play);
    expect(here?.line).toBeDefined();
    expect(here?.screen.id).not.toBe(GAME.start);
    expect(here?.screen.ending).toBeUndefined();
  });

  it("holds saves the store's own door takes, each of a scene the story has", () => {
    expect(s.saves.length).toBeGreaterThan(2);
    for (const save of s.saves) expect(parseGameSave(save).ok, save.slot).toBe(true);
    expect(new Set(s.saves.map((x) => x.slot)).size).toBe(s.saves.length);
    expect(s.saves.every((x) => GAME.screens.some((g) => g.id === x.screenId))).toBe(true);
  });

  it("is the same game each time it is asked", () => expect(sampleOf(GAME)).toEqual(s));

  it("gives every page something to steer", () => {
    const input = sampleInput(GAME, () => undefined, s);
    for (const page of SHELL_PAGES) expect(pageView(page, input).items.length, page).toBeGreaterThan(0);
  });

  it("answers a game with no scene at all", () => expect(sampleOf({ ...GAME, screens: [] })).toMatchObject({ saves: [] }));
});

it("a page to look at is inert, so nothing in it takes the focus or a press", () => {
  const view = pageView("title", sampleInput(GAME, () => undefined));
  expect(renderToStaticMarkup(createElement(ShellStill, { view, device: "tv", faces: () => "serif", still: true }))).toMatch(/^<div [^>]*inert=""/);
});
