import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { advance, choose, startPlay, type Play } from "@gt/domain/gameRun";
import { DEFAULT_PREFS, emptyProfile } from "@gt/domain/gameSave";
import { SHELL_PAGES, SHELL_TREE, SHELL_VARS, type ShellNode, type ShellPage } from "@gt/domain/gameShell";
import { checkShellCss, SHELL_ATTRIBUTES } from "@gt/domain/gameShell.css";

import { Shell } from "../src/components/Shell.tsx";
import { pageView, type PageInput } from "../src/shell/pages.ts";
import { prefRows, withPref } from "../src/shell/prefs.ts";
import { contrastOf, DEVICES, skinOf } from "../src/shell/skin.ts";
import { DOORS_CSS } from "../src/shells/doors.css.ts";
import { saveOf } from "../src/state/slots.ts";
import { AT, GAME } from "./fixtureGame.ts";

// THE DRAWN PAGES AGAINST THE TREE A MODEL IS HANDED (@gt/domain/gameShell SHELL_TREE): nothing drawn that is not in it, nothing
// in it that is never drawn, on every page. A stylesheet is written against the tree without ever seeing a page.

type El = { readonly tag: string; readonly at: Readonly<Record<string, string>>; readonly kids: El[] };

/** React's own markup, which is whole and escaped, as elements. */
function elements(html: string): El {
  const root: El = { tag: "", at: {}, kids: [] };
  const open: El[] = [root];
  for (const m of html.matchAll(/<(\/?)([a-z0-9]+)((?:\s[a-zA-Z-]+(?:="[^"]*")?)*)\s*(\/?)>/g)) {
    if (m[1] === "/") {
      open.pop();
      continue;
    }
    const at = Object.fromEntries([...(m[3] ?? "").matchAll(/([a-zA-Z-]+)(?:="([^"]*)")?/g)].map((a) => [a[1] ?? "", a[2] ?? ""]));
    const el: El = { tag: m[2] ?? "", at, kids: [] };
    open.at(-1)?.kids.push(el);
    if (m[4] !== "/" && m[2] !== "img") open.push(el);
  }
  return root;
}

function made(): Play {
  let p = startPlay(GAME);
  if (p === undefined) throw new Error("the fixture has no start");
  for (let i = 0; i < 2; i++) p = advance(GAME, p);
  return choose(GAME, p, "run");
}
const PLAY = made();
const SAVE = saveOf(GAME, PLAY, "1", AT, 65_000);
const INPUT: PageInput = {
  game: GAME,
  media: (sha) => `/m/${sha.slice(0, 4)}`,
  play: PLAY,
  saves: SAVE === undefined ? [] : [SAVE],
  unread: [],
  profile: { ...emptyProfile("ferry"), screens: ["s-101", "s-102", "s-901"], endings: ["s-901"] },
  prefs: { ...DEFAULT_PREFS, duck: false },
};
const skin = skinOf(undefined, () => "serif", "landscape", DEFAULT_PREFS);
const none = (): void => undefined;
const drawn = (page: ShellPage, device: (typeof DEVICES)[number] = "desktop"): El => {
  const html = renderToStaticMarkup(createElement(Shell, { ref: { current: null }, view: pageView(page, INPUT), device, still: true, skin, live: true, acts: { hold: none, take: none, setPref: none, back: none } }));
  const shell = elements(html).kids.find((x) => x.at["class"] === "shell");
  if (shell === undefined) throw new Error(`no .shell on ${page}`);
  return shell;
};
const all = (el: El): readonly El[] => [el, ...el.kids.flatMap(all)];
const classed = (el: El, cls: string): readonly El[] => all(el).filter((x) => x.at["class"] === cls);

/** What `holds` says in words: elements the tree names inside a node. */
const INNER: Readonly<Record<string, readonly string[]>> = { deco: ["deco-1", "deco-2", "deco-3"], said: ["speaker", "text"], steps: ["step"] };
const within = (n: ShellNode): readonly ShellNode[] => n.within ?? (INNER[n.cls] ?? []).map((cls): ShellNode => ({ cls, holds: "", ...(cls === "step" ? { many: true as const } : {}) }));

/** Every way `el` is not what `n` says on this page. */
function wrong(el: El, n: ShellNode, page: ShellPage, met: Set<string>): readonly string[] {
  met.add(`${page} ${n.cls}`);
  const kids = within(n);
  const out: string[] = [];
  let last = -1;
  for (const k of el.kids) {
    const cls = k.at["class"];
    if (cls === undefined) {
      if (n.cls !== "scene" && n.cls !== "cues") out.push(`${page}: <${k.tag}> with no class in .${n.cls}`);
      continue;
    }
    const i = kids.findIndex((x) => x.cls === cls);
    const kid = kids[i];
    if (kid === undefined) out.push(`${page}: .${cls} in .${n.cls}`);
    else {
      if (kid.on !== undefined && !kid.on.includes(page)) out.push(`${page}: .${cls} is not on this page`);
      if (i < last || (i === last && kid.many !== true)) out.push(`${page}: .${cls} out of its order in .${n.cls}`);
      last = i;
      out.push(...wrong(k, kid, page, met));
    }
  }
  return out;
}
const nodes = (n: ShellNode): readonly ShellNode[] => [n, ...within(n).flatMap(nodes)];

describe("the drawn pages", () => {
  it("are the tree, in its order, with nothing beside it and nothing of it missing", () => {
    const met = new Set<string>();
    expect(SHELL_PAGES.flatMap((p) => DEVICES.flatMap((d) => wrong(drawn(p, d), SHELL_TREE, p, met)))).toEqual([]);
    const missing = nodes(SHELL_TREE).flatMap((n) => (n.on === undefined ? (SHELL_PAGES.some((p) => met.has(`${p} ${n.cls}`)) ? [] : [n.cls]) : n.on.filter((p) => !met.has(`${p} ${n.cls}`)).map((p) => `${p} ${n.cls}`)));
    expect(missing).toEqual([]);
  });

  it("carry the states and the properties a sheet may read", () => {
    const seen = new Set<string>();
    for (const p of SHELL_PAGES) {
      const el = drawn(p);
      for (const x of all(el)) {
        for (const [k, v] of Object.entries(x.at)) {
          if (!k.startsWith("data-") || k === "data-id") continue;
          seen.add(k);
          const may = SHELL_ATTRIBUTES.get(k);
          expect([k, SHELL_ATTRIBUTES.has(k), may === undefined ? v : may.includes(v)]).toEqual([k, true, may === undefined ? "" : true]);
        }
      }
      const vars = (x: El | undefined): readonly string[] => [...(x?.at["style"] ?? "").matchAll(/(--[a-z-]+):/g)].map((m) => m[1] ?? "").sort();
      // `--box` is the player's choice, drawn only once made (the default prefs here make none).
      expect(vars(el)).toEqual(Object.keys(SHELL_VARS.shell).filter((k) => k !== "--box").sort());
      expect(vars(classed(el, "item")[0])).toEqual(Object.keys(SHELL_VARS.item).filter((k) => k !== "--level" || p === "prefs").sort());
      expect(classed(el, "item").filter((x) => "data-in" in x.at)).toHaveLength(1);
    }
    expect([...SHELL_ATTRIBUTES.keys()].filter((k) => !seen.has(k))).toEqual([]);
  });

  it("name every item for a screen reader, whatever a sheet hides", () => {
    const unnamed = SHELL_PAGES.flatMap((p) => classed(drawn(p), "press").filter((x) => (x.at["aria-label"] ?? "") === "").map(() => p));
    expect(unnamed).toEqual([]);
    expect(classed(drawn("save"), "press").slice(0, 2).map((x) => x.at["aria-label"]?.split(",")[0])).toEqual(["1", "2"]);
    expect(classed(drawn("endings"), "press").map((x) => x.at["aria-label"])).toEqual(["Across", "not met yet"]);
    expect(classed(drawn("prefs"), "press").every((x) => x.at["role"] === "slider" && x.at["aria-valuetext"] !== "")).toBe(true);
  });
});

describe("the sheets and the skin", () => {
  it("keeps Doors within what any game's sheet may say", () => {
    const r = checkShellCss(DOORS_CSS);
    expect(r.ok ? "ok" : r.error.message).toBe("ok");
  });

  it("gives colours that read on each other, and more so at high contrast", () => {
    const pairs = [["--light", "--dark"], ["--page-text", "--page"], ["--plate-text", "--plate"], ["--accent", "--dark"]] as const;
    for (const [contrast, least] of [["normal", 4.5], ["high", 7]] as const) {
      const s = skinOf(undefined, () => "serif", "portrait", { contrast, textSize: 1.5 });
      for (const [a, b] of pairs) expect(contrastOf(s[a] ?? "", s[b] ?? "")).toBeGreaterThanOrEqual(least);
      expect(s["--u"]).toBe("calc(1.5 * 1cqw)");
    }
  });

  it("moves every preference to each step it names and reads it back", () => {
    for (const r of prefRows(DEFAULT_PREFS)) for (const i of r.steps.keys()) expect([r.id, prefRows(withPref(DEFAULT_PREFS, r.id, i)).find((x) => x.id === r.id)?.at]).toEqual([r.id, i]);
    expect(withPref(DEFAULT_PREFS, "main", 11)).toBe(DEFAULT_PREFS);
  });
});
