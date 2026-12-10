import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { FrameView } from "@gt/player/components/frame.ts";

import type { RoomHud } from "../../app/(studio)/games/_port/types.ts";
import { PlayFrame } from "../../app/(studio)/games/[slug]/_player/PlayFrame.tsx";

// THE STUDIO'S PLAY FRAME at a choice (owner, 2026-12-09): the line being answered stays above the choices, and a choice's number
// key shows once the player's hand is on a keyboard, on any target - not only on the desktop one.

const view = (o: Partial<FrameView<RoomHud>> = {}): FrameView<RoomHud> => ({
  asked: { textSize: 1, contrast: "normal" },
  device: "tv",
  form: "landscape",
  stage: null,
  pictured: true,
  screenId: "s-22",
  title: "The Green-Tiled Room",
  full: true,
  choices: [
    { id: "lie", label: "Lie", key: 1 },
    { id: "half", label: "Half-truth", key: 2 },
  ],
  keyed: false,
  paused: false,
  still: true,
  stranded: false,
  bare: false,
  choose: () => undefined,
  again: () => undefined,
  toTitle: () => undefined,
  ...o,
});
const html = (o: Partial<FrameView<RoomHud>> = {}): string => renderToStaticMarkup(h(PlayFrame, { v: view(o), absent: "" }));

describe("the play frame at a choice", () => {
  it("keeps the line being answered above the choices, by its speaker", () => {
    const out = html({ recall: { speaker: "Inspector Hale", text: "That's exactly who they hand it to." } });
    expect(out).toContain("That&#x27;s exactly who they hand it to.");
    expect(out.indexOf("Inspector Hale")).toBeLessThan(out.indexOf("Half-truth"));
    expect(html()).not.toContain("exactly who");
  });
  it("shows the number keys on a TV once the hand is on a keyboard, and not before", () => {
    const key = /<span class="[^"]*key[^"]*">1<\/span>/;
    expect(html({ keyed: true })).toMatch(key);
    expect(html()).not.toMatch(key);
    expect(html({ device: "desktop" })).toMatch(key);
  });
});
