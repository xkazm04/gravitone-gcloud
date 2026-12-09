// A GAME'S SHELL (spark game-engine, owner 2026-12-08: "let LLM prototype and generate always custom"): everything around
// the story - the title, the pause, saves, history, preferences, endings, the gallery - drawn for THIS game by the model.
//
// THE ENGINE OWNS WHAT A PAGE IS, THE MODEL OWNS HOW IT LOOKS. @gt/player draws every page as the same small tree of
// elements (SHELL_TREE) with the words, pictures, focus, names for a screen reader and acts already in it. A ShellStyle (./gameLook.ts) is
// one stylesheet over that tree: it may place, cut, hide, stack and move anything, and it can neither run code, fetch, nor
// write a word. So a generated design cannot lose a save or a button's behaviour, the door can read it whole
// (./gameShell.css.ts), and it ships in a web build as it is. The owner's three prototypes set the range it must reach.
//
// What a stylesheet can still do wrong - cover a button, drop a label, set grey on grey - no parser sees. That is measured
// on the drawn pages (pipeline/game-shell.mts), and an agent measures before it proposes.

export const SHELL_PAGES = ["title", "menu", "load", "save", "history", "prefs", "endings", "gallery"] as const;
export type ShellPage = (typeof SHELL_PAGES)[number];

/** `css` in characters. `held` is how many shells a look keeps at once. */
export const SHELL_MAX = { css: 16_000, held: 9, idea: 200 } as const;

/** One element of the tree: its class, what it holds, and the pages it is on (absent = all). `many` repeats. */
export type ShellNode = { readonly cls: string; readonly holds: string; readonly on?: readonly ShellPage[]; readonly many?: true; readonly within?: readonly ShellNode[] };

const TILES: readonly ShellPage[] = ["load", "save", "endings", "gallery"];

/** The tree @gt/player draws, in order. An agent is handed this; a class not in it does not exist. */
export const SHELL_TREE: ShellNode = {
  cls: "shell",
  holds: "the whole frame",
  within: [
    { cls: "scene", holds: "the picture of the item in hand, else of the scene the play stands in; a change dissolves" },
    { cls: "deco", holds: "nothing: three empty elements (deco-1, deco-2, deco-3) to draw with" },
    { cls: "head", holds: "the heading", within: [{ cls: "name", holds: "the game's title on title, the page's name elsewhere" }, { cls: "count", holds: "how many, or seen / all" }] },
    { cls: "now", holds: "the line the play stands on", on: ["menu", "prefs"], within: [{ cls: "speaker", holds: "who says it" }, { cls: "text", holds: "the line" }] },
    {
      cls: "items",
      holds: "the list; scrolls the item in hand into view",
      within: [
        {
          cls: "item",
          holds: "one menu entry, slot, passage, ending, picture or preference",
          many: true,
          within: [
            {
              cls: "press",
              holds: "what takes the focus",
              within: [
                { cls: "pic", holds: "the item's own picture" },
                { cls: "here", holds: "the scene the play stands in, once per item, so one picture can be cut across them", on: ["menu", "prefs"] },
                { cls: "lit", holds: "the same scene again, over `here`", on: ["prefs"] },
                {
                  cls: "words",
                  holds: "the item's words",
                  within: [
                    { cls: "mark", holds: "a slot's name, an act", on: [...TILES, "history"] },
                    { cls: "label", holds: "its name" },
                    { cls: "note", holds: "a short fact beside the name" },
                    { cls: "said", holds: "a line: `speaker` and `text`", on: ["load", "save", "history"], many: true },
                    { cls: "chose", holds: "the choice taken there", on: ["history"] },
                    { cls: "fact", holds: "when it was saved, how long was played", on: ["load", "save"], many: true },
                    { cls: "value", holds: "what the preference stands at, in a word", on: ["prefs"] },
                  ],
                },
                { cls: "steps", holds: "one `step` per value the preference can take; the one it stands at has data-on", on: ["prefs"] },
              ],
            },
          ],
        },
      ],
    },
    { cls: "cues", holds: "the buttons this target uses; the way back is one of them" },
  ],
};

/** Attributes to select on, and the element that carries each. */
export const SHELL_STATES = {
  shell: { "data-page": SHELL_PAGES, "data-form": ["landscape", "portrait"], "data-device": ["tv", "desktop", "phone"], "data-still": "present when motion is off" },
  item: { "data-in": "the item in hand", "data-blank": "an empty slot, an ending not met", "data-kind": "an ending's kind", "data-none": "the preference stands at its first value" },
} as const;

/** Custom properties the engine sets. Lengths are the stylesheet's: use --u, cqw and cqh, so a page reads alike on a TV and
 *  in a thumbnail. Colours and faces are the picked HUD's, already paired to read on each other. */
export const SHELL_VARS = {
  shell: {
    "--u": "a hundredth of the frame's short side, times the player's text size",
    "--n": "how many items",
    "--at": "the index of the item in hand",
    "--display": "the HUD's display face",
    "--body": "the HUD's text face",
    "--light": "reads on --dark",
    "--dark": "the darkest ground",
    "--page": "a full page's ground",
    "--page-text": "reads on --page",
    "--accent": "marks, rules, the focus",
    "--plate": "a button's ground",
    "--box": "the player's text box opacity, 0 to 1; absent = the sheet's own",
    "--plate-text": "reads on --plate",
  },
  item: { "--i": "its index", "--off": "its index less --at", "--level": "a preference's value, 0 to 1" },
} as const;
