// THE TRACK MENU AND THE EDIT MODAL'S RULES (spark audio-compose-unify WP3b), pure: the keyboard's two context-menu
// doors, the arrows walking the items, the menu kept inside the viewport, Edit and Delete in that order on every
// list; the draft's patch carrying only what changed (an emptied field clears), the draft's refusals in the field's
// terms, the house-genre choices; and the Undo receipt running its restore once, saying a refusal, offering no second.

import { afterEach, describe, expect, it, vi } from "vitest";

import { TRACK_LIMITS, type TrackFacts } from "@gt/domain/track";

import { draftOf, draftProblem, houseOptions, isEmptyPatch, NEW_GENRE, NO_GENRE, patchOf } from "../../src/components/track-editor/draft.ts";
import { opensMenu, placeMenu, stepItem, trackItems, withMaster, withSuno } from "../../src/components/track-menu/menu.ts";
import { pressUndo, showUndo, UNDO_MS, undoNote } from "../../src/components/track-menu/undo.ts";

const FACTS: TrackFacts = { title: "Night Drive", style: "warm tape synths", houseGenre: "synthwave", releaseGenre: "Electronic" };

describe("the menu's keys and place", () => {
  it("opens on the ContextMenu key and on Shift+F10, and on nothing else", () => {
    expect(opensMenu({ key: "ContextMenu", shiftKey: false })).toBe(true);
    expect(opensMenu({ key: "F10", shiftKey: true })).toBe(true);
    expect(opensMenu({ key: "F10", shiftKey: false })).toBe(false);
    expect(opensMenu({ key: "F10", shiftKey: true, ctrlKey: true })).toBe(false);
    expect(opensMenu({ key: "Enter", shiftKey: false })).toBe(false);
  });

  it("walks the items with the arrows, wrapping, and jumps with Home and End", () => {
    expect(stepItem(-1, "ArrowDown", 2)).toBe(0);
    expect(stepItem(0, "ArrowDown", 2)).toBe(1);
    expect(stepItem(1, "ArrowDown", 2)).toBe(0);
    expect(stepItem(0, "ArrowUp", 2)).toBe(1);
    expect(stepItem(1, "Home", 3)).toBe(0);
    expect(stepItem(0, "End", 3)).toBe(2);
    expect(stepItem(0, "a", 3)).toBeNull();
    expect(stepItem(0, "ArrowDown", 0)).toBeNull();
  });

  it("opens at the pointer, pulled back inside the viewport by its own size", () => {
    expect(placeMenu({ x: 100, y: 100 }, { w: 160, h: 80 }, { w: 1000, h: 800 })).toEqual({ left: 100, top: 100 });
    expect(placeMenu({ x: 990, y: 790 }, { w: 160, h: 80 }, { w: 1000, h: 800 })).toEqual({ left: 832, top: 712 });
    expect(placeMenu({ x: -5, y: 2 }, { w: 160, h: 80 }, { w: 1000, h: 800 })).toEqual({ left: 8, top: 8 });
  });

  it("offers Edit then Delete, Delete in the rose", () => {
    const seen: string[] = [];
    const items = trackItems({ onEdit: () => seen.push("edit"), onDelete: () => seen.push("delete") });
    expect(items.map((i) => [i.id, i.label, i.tone ?? "neutral"])).toEqual([["edit", "Edit", "neutral"], ["delete", "Delete", "rose"]]);
    for (const i of items) i.onSelect();
    expect(seen).toEqual(["edit", "delete"]);
  });

  it("offers Master before Delete when the track has a take to master, and only once", () => {
    const seen: string[] = [];
    const items = trackItems({ onEdit: () => seen.push("edit"), onDelete: () => seen.push("delete"), onMaster: () => seen.push("master") });
    expect(items.map((i) => [i.id, i.label, i.tone ?? "neutral"])).toEqual([["edit", "Edit", "neutral"], ["master", "Master", "cyan"], ["delete", "Delete", "rose"]]);
    for (const i of items) i.onSelect();
    expect(seen).toEqual(["edit", "master", "delete"]);
    expect(withMaster(items, () => seen.push("again")).map((i) => i.id)).toEqual(["edit", "master", "delete"]);
    expect(withMaster([items[0]!, items[2]!], undefined).map((i) => i.id)).toEqual(["edit", "delete"]);
  });
});

describe("Open in Suno", () => {
  it("leads the list when the track has a page there, once, and is absent when it has none", () => {
    const items = trackItems({ onEdit: () => undefined, onDelete: () => undefined });
    const url = "https://suno.com/song/0d357cea-3362-4b7a-8114-7d889a4a400a";
    const led = withSuno(items, url);
    expect(led.map((i) => [i.id, i.label])).toEqual([["suno", "Open in Suno"], ["edit", "Edit"], ["delete", "Delete"]]);
    expect(withSuno(led, url).map((i) => i.id)).toEqual(["suno", "edit", "delete"]);
    expect(withSuno(items, null)).toBe(items);
    expect(withSuno(items, "")).toBe(items);
    const open = vi.fn();
    vi.stubGlobal("window", { open });
    led[0]!.onSelect();
    expect(open).toHaveBeenCalledWith(url, "_blank", "noopener,noreferrer");
    vi.unstubAllGlobals();
  });
});

describe("the draft", () => {
  it("starts from the record and sends nothing when nothing changed", () => {
    const d = draftOf(FACTS);
    expect(d).toEqual({ title: "Night Drive", house: "synthwave", freshHouse: "", release: "Electronic", style: "warm tape synths", structure: "", sunoUrl: "" });
    expect(isEmptyPatch(patchOf(FACTS, d))).toBe(true);
    // Whitespace around an unchanged value is no change.
    expect(isEmptyPatch(patchOf(FACTS, { ...d, title: " Night Drive ", style: "warm tape synths\n" }))).toBe(true);
  });

  it("sends only what changed, an emptied field as null, a new genre as typed", () => {
    const d = { ...draftOf(FACTS), style: "", structure: "[Intro]\n[Drop]", house: NEW_GENRE, freshHouse: " outrun ", release: NO_GENRE };
    expect(patchOf(FACTS, d)).toEqual({ style: null, structure: "[Intro]\n[Drop]", houseGenre: "outrun", releaseGenre: null });
    expect(patchOf(FACTS, { ...draftOf(FACTS), house: NO_GENRE })).toEqual({ houseGenre: null });
    expect(patchOf({ title: "x" }, { ...draftOf({ title: "x" }), release: "Pop" })).toEqual({ releaseGenre: "Pop" });
  });

  it("names what stops a send, in the field's terms", () => {
    const d = draftOf(FACTS);
    expect(draftProblem(d)).toBeNull();
    expect(draftProblem({ ...d, title: "  " })).toBe("title is empty");
    expect(draftProblem({ ...d, house: NEW_GENRE, freshHouse: " " })).toBe("new genre is empty");
    expect(draftProblem({ ...d, house: NEW_GENRE, freshHouse: "x".repeat(TRACK_LIMITS.houseGenreMax + 1) })).toBe(`new genre is over ${TRACK_LIMITS.houseGenreMax} characters`);
    expect(draftProblem({ ...d, style: "x".repeat(TRACK_LIMITS.style + 1) })).toBe(`style is over ${TRACK_LIMITS.style} characters`);
    expect(draftProblem({ ...d, structure: "x".repeat(TRACK_LIMITS.structure + 1) })).toBe(`structure is over ${TRACK_LIMITS.structure} characters`);
  });

  it("sends a take's link as typed, never a clip's own, and names a link that is not a Suno page", () => {
    const url = "https://suno.com/song/0d357cea-3362-4b7a-8114-7d889a4a400a";
    expect(patchOf(FACTS, { ...draftOf(FACTS), sunoUrl: ` ${url} ` })).toEqual({ sunoUrl: url });
    expect(patchOf({ ...FACTS, sunoUrl: url }, { ...draftOf(FACTS), sunoUrl: "" })).toEqual({ sunoUrl: null });
    const fixed: TrackFacts = { ...FACTS, sunoUrl: url, sunoUrlFixed: true };
    expect(isEmptyPatch(patchOf(fixed, { ...draftOf(fixed), sunoUrl: "https://suno.com/s/other123" }))).toBe(true);
    expect(draftProblem({ ...draftOf(FACTS), sunoUrl: "https://suno.com/s/AbCdEf12?sh=x" })).toBeNull();
    expect(draftProblem({ ...draftOf(FACTS), sunoUrl: "suno.com/song/abc" })).toBe("suno link is not https://suno.com/song/<id> or https://suno.com/s/<id>");
  });

  it("offers none, every known house genre, the track's own when unknown, then a new one", () => {
    expect(houseOptions(["ambient", "synthwave"], "synthwave").map((o) => o.value)).toEqual([NO_GENRE, "ambient", "synthwave", NEW_GENRE]);
    expect(houseOptions(["ambient", "synthwave"], "outrun").map((o) => o.value)).toEqual([NO_GENRE, "ambient", "outrun", "synthwave", NEW_GENRE]);
  });
});

describe("the Undo receipt", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("offers Undo for UNDO_MS, then closes", () => {
    vi.useFakeTimers();
    showUndo("Night Drive · archived", async () => null);
    expect(undoNote()).toMatchObject({ open: true, message: "Night Drive · archived" });
    expect(undoNote().undo).toBeDefined();
    vi.advanceTimersByTime(UNDO_MS + 1);
    expect(undoNote().open).toBe(false);
  });

  it("runs the restore once and closes on success", async () => {
    let runs = 0;
    showUndo("a · archived", async () => {
      runs++;
      return null;
    });
    const first = pressUndo();
    const second = pressUndo();
    await Promise.all([first, second]);
    expect(runs).toBe(1);
    expect(undoNote().open).toBe(false);
  });

  it("says a refused restore verbatim, without a second offer", async () => {
    showUndo("a · archived", async () => "a · not restored · no take st-x");
    await pressUndo();
    expect(undoNote()).toMatchObject({ open: true, message: "a · not restored · no take st-x" });
    expect(undoNote().undo).toBeUndefined();
  });
});
