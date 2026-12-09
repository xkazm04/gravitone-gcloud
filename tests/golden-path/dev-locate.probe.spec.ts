// LANE - THE DEV INSPECTOR'S DEFAULT COPY (app/_dev-inspector/devLocate.ts).
//
// WHAT THIS HOLDS. A right-click under `npm run dev:inspect` copies the CALL SITE: the first
// rung of the `data-loc` chain that is not library chrome. Which rungs are chrome is a list of
// path segments, and a list of paths goes stale without failing anything - the directory it
// names is deleted, the shelf that replaced it is never added, and from then on the default
// copy is the primitive's own file. That happened: `/app/_phases/_shared/` outlived its
// directory from Phase 6, and `packages/ui/` - the vocabulary every (studio) screen draws
// with - was classified as a call site until 2026-12-01.
//
// So the list is held against the tree in both directions: every segment names a directory
// that exists, and every directory this repo keeps shared components in is on the list.
import { test, expect } from "@playwright/test";
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  LIBRARY_SEGMENTS,
  dedupeChain,
  isLibraryPath,
  parseLoc,
  pickDefaultIndex,
  type LocEntry,
} from "@/app/_dev-inspector/devLocate";

const root = resolve(__dirname, "../..");

/** A chain rung without a DOM: the classification reads `path` and `loc` only. */
const rung = (raw: string): LocEntry => ({ el: null as unknown as Element, ...parseLoc(raw)! });

/** The first .tsx file under `dir`, repo-relative - a real path, so the probe never asserts
 *  over a file name it made up. */
function firstTsx(dir: string): string | null {
  for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      const hit = firstTsx(p);
      if (hit) return hit;
    } else if (e.name.endsWith(".tsx")) return p;
  }
  return null;
}

test("segments: every library segment names a directory that exists", () => {
  expect(LIBRARY_SEGMENTS.length).toBeGreaterThanOrEqual(3);
  for (const seg of LIBRARY_SEGMENTS) {
    expect(existsSync(join(root, seg)), `${seg} is on the library list and is not in the tree`).toBe(true);
  }
});

test("segments: both component shelves are library, and a screen is not", () => {
  for (const shelf of ["packages/ui/src/components", "components/ui"]) {
    const file = firstTsx(shelf);
    expect(file, `${shelf} holds no .tsx - the walk read nothing`).not.toBeNull();
    expect(isLibraryPath(file!), `${file} is shared chrome and reads as a call site`).toBe(true);
  }
  const screen = firstTsx("app/(studio)/board");
  expect(screen, "app/(studio)/board holds no .tsx - the walk read nothing").not.toBeNull();
  expect(isLibraryPath(screen!), `${screen} is a screen and reads as library`).toBe(false);
});

test("default copy: the first rung that is not chrome, innermost when the whole chain is", () => {
  const chip = firstTsx("packages/ui/src/components")!;
  const screen = firstTsx("app/(studio)/board")!;
  // A primitive drawn by a screen: the copy lands on the screen.
  expect(pickDefaultIndex([rung(`${chip}:12:5`), rung(`${screen}:40:7`), rung("app/layout.tsx:38:7")])).toBe(1);
  // Chrome all the way up: the innermost element, not nothing.
  expect(pickDefaultIndex([rung(`${chip}:12:5`), rung("lib/announcer.tsx:240:7")])).toBe(0);
});

test("parseLoc: path, line and the copied reference; a value without line:col is refused", () => {
  expect(parseLoc("app/(studio)/board/Board.tsx:88:7")).toEqual({
    raw: "app/(studio)/board/Board.tsx:88:7",
    path: "app/(studio)/board/Board.tsx",
    line: 88,
    loc: "app/(studio)/board/Board.tsx:88",
  });
  expect(parseLoc("app/layout.tsx")).toBeNull();
  expect(parseLoc("app/layout.tsx:38")).toBeNull();
});

test("dedupeChain: consecutive rungs on one path:line collapse, separated ones stay", () => {
  const a = rung("app/layout.tsx:38:7");
  const b = rung("app/layout.tsx:38:9");
  const c = rung("app/page.tsx:20:3");
  expect(dedupeChain([a, b, c, a]).map((r) => r.loc)).toEqual(["app/layout.tsx:38", "app/page.tsx:20", "app/layout.tsx:38"]);
});
