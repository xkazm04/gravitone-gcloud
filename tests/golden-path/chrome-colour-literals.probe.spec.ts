// LANE — THE COLOUR-LITERAL RULE, RECHECKED BY A MACHINE (dynamic).
//
// Registry: software-engineering / design-tokens / token-enforcement.
//
// `components/ui/tokens.ts` states the rule and, unusually, states how to
// recheck it: "grep app/ and components/ for hex and rgb() literals, subtract
// this file and the five classes above, and the remainder should be empty."
//
// Nothing ran that grep. The file's own history is the argument for this probe:
// the rule "was NOT [empty], from 2026-08-14 until this line was written" —
// roughly a fortnight in which the inventory said "three things" while
// app/global-error.tsx carried seven literals, "which made the rule read as
// broken by a file that was obeying a different one". A recheckable rule nobody
// rechecks drifts silently and then costs a reader their trust in the rule.
//
// Measured 2026-08-29, before this file existed: 186 source files under app/ and
// components/, 4 exempt, 0 chrome colour literals outside tokens.ts. The
// codebase is compliant — this pins that, rather than repairing anything.

import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { extname } from "node:path";

import { test, expect } from "@playwright/test";

import { stripComments } from "./_helpers";

/** The five exemptions tokens.ts names, each with the reason it gives. An entry
 *  is a claim somebody defends in review — the same shape as
 *  object-url-ownership's KNOWN_LEAKS, and for the same reason: a silent
 *  exclusion list is how a gate stops meaning anything. */
const STYLE_PALETTE =
  "STYLE PALETTE DATA - fixture/specimen styles' palettes (content a generated image wears, drawn as swatches and designed faces), not this app's chrome.";

const GAME_HUD = "GAME HUD DATA - a fixture/specimen game's subtitle, panel and choice colours (content of the game being previewed), not this app's chrome.";

const EXEMPT: Record<string, string> = {
  "components/ui/tokens.ts":
    "The declaring file. This is where chrome colour is allowed to be spelled.",
  // The style presets' palette hex (what a GENERATED IMAGE looks like — content, not chrome)
  // moved to packages/catalog/src/presets.ts; this walk reads app/ and components/ only, so
  // the file needs no entry. app/library (LibraryAtelier.tsx, presets.ts) retired in Phase 5.
  // A style's palette is what its GENERATED IMAGES look like - content drawn as a swatch or a
  // designed face, the same distinction as the presets' palette. These hold fixture and
  // specimen styles; the real side reads palettes from the Style store.
  "app/(studio)/kit/LibraryKit.tsx": STYLE_PALETTE,
  "app/(studio)/kit/StyleKit.tsx": STYLE_PALETTE,
  "app/(studio)/library/_port/fixtureCorpus.ts": STYLE_PALETTE,
  "app/(studio)/library/_port/fixtureData.ts": STYLE_PALETTE,
  "app/(studio)/library/style/_port/fixtureData.ts": STYLE_PALETTE,
  // A game's HUD colours (HudStyle.colors) are content chosen per game, drawn over its pictures; the real side reads
  // them from game.json. These two hold a fixture's proposals and a specimen's game frame.
  "app/(studio)/games/_port/fixtureLook.ts": GAME_HUD,
  "app/(studio)/kit/DeviceKit.tsx": GAME_HUD,
  // A fixture model's poster: an SVG stand-in for the render the real side reads from disk - an
  // image of the asset (content), never the studio's chrome.
  "app/(studio)/library/_port/fixtureModels.ts":
    "A fixture 3D asset's poster render, drawn as an SVG stand-in for the real side's PNG: content, not chrome.",
  "app/_dev-inspector/devInspectorUi.tsx":
    "DEVTOOLS SKIN - dev-only chrome for the inspect overlay, deliberately fixed so that debugging the theme cannot be broken BY the theme. Never in a production bundle. Its own header also claims it renders where <GravitoneTokens> does not; that half is wrong (it mounts inside the root layout) and the exemption stands on debug-independence alone.",
  "app/global-error.tsx":
    "The App Router boundary that REPLACES the root layout, so <GravitoneTokens> never renders and a var(--gt-ink) there resolves to nothing. The one file that must not read tokens.ts.",
  // The music-video compositor's particle/bloom colours (a generated video's overlay, not
  // chrome) had an entry here until L75 moved it to lib/sound/mv/compositor.ts; this walk
  // reads app/ and components/ only, so the file needs no entry - as with the presets above.
  "app/_landing/cosmos/engine/inks.ts":
    "The colours of the drawn paper artwork on the Paper Cosmos landing's canvases (the dusk horizon, the galaxy's sheets, the lamp, the reams' paper stock and latches, the grain, a sheet's lit edge and cast shadow) — illustration content painted into pixels, not this app's chrome. The landing's chrome reads --pc-* tokens; every engine module takes its paint from this one file so the exemption stays one file wide.",
};

/** A CSS colour literal: 3, 4, 6 or 8 hex digits, or an rgb()/rgba() call.
 *
 *  The digit counts are enumerated rather than written `{3,8}`, which would
 *  also match five- and seven-digit runs that are not colours — an id or a
 *  fragment can produce those, and a gate that cries wolf on a non-colour is a
 *  gate somebody switches off.
 *
 *  The lookahead is that same care one step further: `rgba(${r},${g},${b},${a})`
 *  is a colour being CONSTRUCTED from values the file was handed, and the only
 *  thing present is the output syntax. app/_landing/cosmos/engine/rasterJobs.ts
 *  does exactly that — `withAlpha(hex, a)` reformats a hex that came from the
 *  exempted inks.ts palette — and it arrived with the Paper Cosmos merge as a
 *  false positive. The alternative was to EXEMPT that file, which is worse than
 *  it looks: an exemption is file-WIDE (`if (p in EXEMPT) continue` below), so it
 *  would buy silence for every literal anyone adds there later, on the strength
 *  of a reason that said the file holds no colour. Driven both ways: with this
 *  lookahead the file passes, and a `#ff00ff` pasted into it still fails. A real
 *  literal with an interpolated alpha — `rgba(255,0,0,${a})` — starts with a
 *  digit, so it is still caught.
 */
const LITERAL = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b|\brgba?\((?!\$\{)/;

/** Comments stripped first: tokens.ts's own rule exempts PROSE explicitly ("a
 *  comment that records a measurement has to name the values it measured"), and
 *  a matcher over raw text would flag exactly the comments that document the
 *  rule. CSS has no `//` comments, so only block comments are stripped there. */
function code(src: string, css: boolean): string {
  // The TS/TSX half adopts the sound scanner from _helpers. The CSS half
  // keeps a block-only strip: CSS has no `//` comment at all, so a line
  // strip there would eat `url(https://...)`, and with no `//` there is no
  // phantom-block hazard for a block-only pass to fall into.
  return css ? src.replace(/\/\*[\s\S]*?\*\//g, "") : stripComments(src);
}

/** Walked off git rather than listed — a hand-written population describes the
 *  repo on the day it was typed, which is the failure mode this repo's own
 *  context-map gate documents at length. */
function chromeSources(): string[] {
  const tracked = execFileSync("git", ["ls-files"], { encoding: "utf8" }).split(/\r?\n/);
  // `existsSync`: a file deleted in the working tree and not yet staged is still in the
  // index; it is not a source any more, and reading it would fail the walk, not the rule.
  return tracked.filter(
    (p) =>
      /^(app|components)\//.test(p) && [".ts", ".tsx", ".css"].includes(extname(p)) && existsSync(p),
  );
}

test("no file draws chrome from a colour literal, except the six that may", () => {
  const files = chromeSources();

  // A walk that reads nothing reports compliance in a voice indistinguishable
  // from success.
  expect(files.length, "the source walk found nothing — it is reading the wrong tree").toBeGreaterThan(100);

  // The exemptions must still exist, or the list is describing a repo that has
  // moved on and quietly excusing nothing.
  for (const p of Object.keys(EXEMPT))
    expect(files.includes(p), `${p} is exempted but is no longer a source file — drop it from EXEMPT`).toBe(true);

  const offenders: string[] = [];
  for (const p of files) {
    if (p in EXEMPT) continue;
    const src = code(readFileSync(p, "utf8"), p.endsWith(".css"));
    const hit = LITERAL.exec(src);
    if (hit) offenders.push(`${p} → ${hit[0]}`);
  }

  expect(
    offenders,
    "chrome colour must be declared in components/ui/tokens.ts and consumed as a --gt-* var or a Tailwind class. " +
      "If one of these is genuinely not chrome — preset data shown to the user, or a file that cannot read the tokens — " +
      "add it to EXEMPT here with the reason, the way tokens.ts's own inventory does.",
  ).toEqual([]);
});

test("the rule's own inventory is still what this probe enforces", () => {
  // tokens.ts is the spec. If its exemption list grows or shrinks and this file
  // does not follow, the gate is enforcing a rule the codebase no longer states
  // — which is the two-copies-of-one-rule failure the tokens file exists to end.
  // Flattened: the sentence this asserts is wrapped across comment lines, and a
  // matcher that cannot survive a re-wrap would fail on a reflow rather than on
  // a change of meaning.
  const spec = readFileSync("components/ui/tokens.ts", "utf8")
    .replace(/^\s*\/\/ ?/gm, "")
    .replace(/\s+/g, " ");
  for (const p of Object.keys(EXEMPT)) {
    if (p === "components/ui/tokens.ts") continue;
    const name = p.split("/").pop()!;
    expect(spec, `tokens.ts no longer names ${name} among its exemptions`).toContain(name);
  }
  expect(spec, "tokens.ts no longer describes the recheck this probe automates").toMatch(
    /grep app\/ and components\/ for hex and rgb\(\) literals/,
  );
});
