import { SHELL_ATTRIBUTES, SHELL_AT_RULES, SHELL_FUNCTIONS, SHELL_PSEUDO, SHELL_PSEUDO_ELEMENTS, SHELL_SELECTOR_FUNCTIONS } from "./gameShell.css.ts";
import { SHELL_MAX, SHELL_STATES, SHELL_TREE, SHELL_VARS, type ShellNode } from "./gameShell.ts";

// HOW A SHELL IS WRITTEN, for the model that writes one. Every class, attribute, property, function and limit below is
// read from what the player draws (./gameShell.ts) and what the door admits (./gameShell.css.ts), so the text cannot teach a
// name the door refuses. The sentences are the rules no list can say.

const treeLines = (n: ShellNode, depth = 0): readonly string[] => [
  `${"  ".repeat(depth)}.${n.cls}${n.many === true ? " (many)" : ""}${n.on === undefined ? "" : ` [${n.on.join(" ")}]`}: ${n.holds}`,
  ...(n.within ?? []).flatMap((x) => treeLines(x, depth + 1)),
];

const stateLines = (el: keyof typeof SHELL_STATES): readonly string[] =>
  Object.entries(SHELL_STATES[el]).map(([name, holds]) => {
    const values = SHELL_ATTRIBUTES.get(name);
    return `.${el}[${name}${values === undefined ? "" : "=..."}]: ${[...(typeof holds === "string" ? [holds] : []), ...(values === undefined ? [] : [values.join(" | ")])].join(": ")}`;
  });

const varLines = (el: keyof typeof SHELL_VARS): readonly string[] => Object.entries(SHELL_VARS[el]).map(([name, holds]) => `${name} (.${el}): ${holds}`);

/** A small whole sheet the door admits. */
export const SHELL_EXAMPLE = `@keyframes rise { from { opacity: 0; transform: translateY(3cqh) } to { opacity: 1; transform: none } }
.head { position: absolute; left: 5cqw; top: 6cqh }
.name { font-family: var(--display); font-size: calc(9 * var(--u)); color: var(--light) }
.item[data-in] .press::after { content: ""; position: absolute; inset: 0; border: calc(.4 * var(--u)) solid var(--accent) }
.shell[data-page="title"] .item { animation: rise .4s calc(var(--i) * 60ms) both }
.shell[data-form="portrait"] .items { flex-direction: column }
.shell[data-still] .item { animation: none }`;

export function shellGuide(): string {
  return [
    `A shell is one stylesheet over the pages the player draws around the story. Send {name, idea, css}: idea up to ${SHELL_MAX.idea} characters, css up to ${SHELL_MAX.css}.`,
    "",
    "THE TREE (the same on every page; [pages] = only there)",
    ...treeLines(SHELL_TREE),
    "Also .deco-1, .deco-2, .deco-3 in .deco, and .step in .steps ([data-on] = where the preference stands).",
    "",
    "STATES",
    ...stateLines("shell"),
    ...stateLines("item"),
    "",
    "PROPERTIES THE ENGINE SETS (read them, never set them; name your own anything else)",
    ...varLines("shell"),
    ...varLines("item"),
    "Lengths in --u, cqw and cqh.",
    "",
    "WHAT LIES UNDER THE SHEET",
    "The engine's plain shell, whole, in a lower layer: any rule here wins over it whatever its selector, and what is not set here still shows. It gives .shell padding and a column, .items a row that scrolls sideways, and hides .note, .pic, .here, .lit and .steps on some pages. Clear a part with all: unset, then give it its display.",
    ".pic, .here and .lit are pictures: give each a width, a height and object-fit.",
    "An ending not met and an empty slot ([data-blank]) may have no words: draw them a mark, or the page looks empty.",
    ".cues holds buttons, each a mark (the key or pad button) and a word; on a phone only the way back. It stands on a dark ground and takes its colour from .shell: a sheet with dark text sets .cues its own.",
    "",
    "HOW IT IS STEERED",
    "An arrow goes to the nearest item that way, by where the items' .press boxes stand on the glass, so every item needs a place of its own there, turned, stacked or folded as it may be. On prefs the arrows along the list walk it and the two across it change the value: lay prefs out as one column or one row, never a grid.",
    "",
    "WHAT THE DOOR ADMITS (anything else is refused with its line)",
    `At-rules: ${SHELL_AT_RULES.map((x) => `@${x}`).join(" ")}`,
    `Functions: ${SHELL_FUNCTIONS.join(" ")}`,
    `Selectors: the classes and attributes above, *, & in a nested rule, ${[...SHELL_PSEUDO, ...SHELL_SELECTOR_FUNCTIONS.map((x) => `${x}()`)].map((x) => `:${x}`).join(" ")} ${SHELL_PSEUDO_ELEMENTS.map((x) => `::${x}`).join(" ")}. No tags, no ids.`,
    "No backslash and no < anywhere, comments included. Outside strings and comments, ASCII only.",
    "Words are the engine's. content is \"\", none, normal or one string of marks; a string has no letter or digit, in a custom property too. Free strings: font names, grid areas, font features, path().",
    "var() reads the engine's properties and the ones this sheet sets, no other. --display and --body only in font-family and font.",
    "",
    "EXAMPLE",
    SHELL_EXAMPLE,
  ].join("\n");
}
