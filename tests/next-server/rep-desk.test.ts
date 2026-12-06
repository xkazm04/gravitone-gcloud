// The desk page's generation invariants. The page is DRIVEN by hand with Playwright (keys, storage, the cap):
// this file holds what can be read off the html.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { deskDir, deskFile } from "../../lib/rep/paths.ts";
import { RepError } from "../../lib/rep/types.ts";
import { buildDesk, parseDesk } from "../../pipeline/rep/desk.mts";

const VERBS = [
  { word: "keep", label: "Keep", key: "1" },
  { word: "pass", label: "Pass", key: "2" },
];
const DESK = {
  title: "Robot world <week 49>",
  stacks: [
    {
      id: "gags",
      title: "Gags",
      stage: "gag",
      cap: 8,
      verbs: VERBS,
      items: Array.from({ length: 10 }, (_, i) => ({ id: `g${i + 1}`, title: `Gag ${i + 1}`, video: `media/g${i + 1}.mp4`, lines: ["The parcel is the robot's own arm."], facts: ["9.0 s", "2 cast"] })),
    },
    {
      id: "styles",
      title: "Styles",
      stage: "style",
      pick: "one",
      verbs: [
        { word: "pick", label: "Pick", key: "1" },
        { word: "drop", label: "Drop", key: "2" },
      ],
      items: [
        { id: "cel", title: "Cel", image: "https://example.org/cel.png" },
        { id: "noir", title: "Noir", video: "media/noir.mp4", image: "media/noir.png" },
      ],
    },
    {
      id: "pitches",
      title: "Pitches",
      stage: "pitch",
      verbs: [...VERBS, { word: "rework", label: "Rework", key: "3" }],
      items: [{ id: "p1", title: 'The "lift"', fields: { coldOpen: "A robot waits at a door.", button: "The door was the robot." }, editable: ["button", "tag"] }],
    },
    { id: "shorts", title: "Shorts", stage: "short", verbs: VERBS, items: [], empty: "No short has passed its gates." },
  ],
};

describe("buildDesk", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "rep-"));
    process.env["REP_ROOT"] = root;
    mkdirSync(deskDir(), { recursive: true });
  });
  afterEach(() => {
    delete process.env["REP_ROOT"];
    rmSync(root, { recursive: true, force: true });
  });
  const build = async (desk: unknown = DESK): Promise<string> => {
    writeFileSync(path.join(deskDir(), "desk.json"), JSON.stringify(desk));
    return readFileSync(await buildDesk(), "utf8");
  };

  it("writes desk/reel.html: one document whose markup balances and whose script parses", async () => {
    const html = await build();
    expect(readFileSync(deskFile(), "utf8")).toBe(html);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    const script = /<script>\n([\s\S]*?)<\/script>/.exec(html)![1]!;
    expect(() => new vm.Script(script)).not.toThrow();
    // every non-void tag outside the script and the style closes, in order
    const body = html.replace(/<script>[\s\S]*?<\/script>/, "").replace(/<style>[\s\S]*?<\/style>/, "");
    const open: string[] = [];
    for (const m of body.matchAll(/<(\/?)([a-z0-9]+)(?:\s[^<>]*)?>/g)) {
      const tag = m[2]!;
      if (["meta", "input", "img", "br"].includes(tag)) continue;
      if (m[1] === "/") expect(open.pop()).toBe(tag);
      else open.push(tag);
    }
    expect(open).toEqual([]);
    expect(html).toContain("<title>Robot world &lt;week 49&gt;</title>");
  });

  it("fetches nothing it was not given: the only URL is the one desk.json named", async () => {
    const html = await build();
    expect(html.match(/https?:\/\/[^\s"'<>)]+/g)).toEqual(["https://example.org/cel.png"]);
    expect(html).not.toMatch(/<link\b|@import|url\(|<script[^>]+src=/);
  });

  it("a card is verbs, then the clip, then the words, then the note; nothing is pre-selected", async () => {
    const html = await build();
    const cards = html.match(/<article[\s\S]*?<\/article>/g)!;
    expect(cards).toHaveLength(13);
    for (const c of cards) {
      const verbs = c.indexOf('class="verbs"');
      const title = c.indexOf("<h3>");
      const note = c.indexOf('class="note"');
      expect(verbs).toBeGreaterThan(0);
      expect(verbs).toBeLessThan(title);
      expect(title).toBeLessThan(note);
      const clip = c.indexOf('class="clip"');
      if (clip !== -1) {
        expect(verbs).toBeLessThan(clip);
        expect(clip).toBeLessThan(title);
      }
    }
    // read off the markup alone: the css names the pressed state, the generator never writes it
    expect(html.replace(/<style>[\s\S]*?<\/style>/, "")).not.toContain('aria-pressed="true"');
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(10 * 2 + 2 * 2 + 3);
    expect(html).toContain('<video controls loop muted playsinline preload="metadata" src="media/g1.mp4"');
    expect(html).toContain('data-doc="g1--gag"');
    expect(html).toContain('data-doc="cel--style"');
    expect(html).toContain('poster="media/noir.png"');
  });

  it("carries each stack's rules on its element, its editable fields, and an empty stack's line", async () => {
    const html = await build();
    expect(html).toContain('data-stack="gags" data-stage="gag" data-first="keep" data-cap="8" data-capword="keep"');
    expect(html).toContain('data-stack="styles" data-stage="style" data-first="pick" data-pick="one"');
    expect(html).toContain('<p data-field="coldOpen" data-orig="A robot waits at a door.">A robot waits at a door.</p>');
    expect(html).toMatch(/<p data-field="button" data-orig="The door was the robot\." contenteditable="plaintext-only"/);
    expect(html).toMatch(/<p data-field="tag" data-orig="" contenteditable="plaintext-only"/);
    expect(html).toContain("<h3>The &quot;lift&quot;</h3>");
    expect(html).toContain('<p class="empty">No short has passed its gates.</p>');
    // the keymap is a table of key and verb
    expect(html.match(/<tr><th scope="row">(<kbd>[^<]+<\/kbd>)+<\/th><td>[a-z]+<\/td><\/tr>/g)).toHaveLength(5);
  });

  it("refuses a desk it cannot draw, in one sentence", async () => {
    const stack = DESK.stacks[0]!;
    const bad = (patch: object): unknown => ({ title: "t", stacks: [{ ...stack, items: [stack.items[0]], ...patch }] });
    expect(() => parseDesk(bad({ items: [{ id: "a", title: "A", video: "http://example.org/a.mp4" }] }))).toThrow(/neither a path beside the page nor an https URL/);
    expect(() => parseDesk(bad({ items: [{ id: "a", title: "A", video: "C:\\clips\\a.mp4" }] }))).toThrow(RepError);
    expect(() => parseDesk(bad({ items: [{ id: "a", title: "A", image: "../a.png" }] }))).toThrow(RepError);
    expect(() => parseDesk(bad({ stage: "vibes" }))).toThrow(/the stage is one of/);
    expect(() => parseDesk(bad({ verbs: [{ word: "love", label: "Love", key: "1" }] }))).toThrow(/a verdict is one of/);
    expect(() => parseDesk(bad({ verbs: [VERBS[0], { ...VERBS[1], key: "1" }] }))).toThrow(/share a key/);
    expect(() => parseDesk(bad({ cap: 0 }))).toThrow(/cap is a whole number/);
    expect(() => parseDesk({ title: "t", stacks: [stack, { ...stack, id: "again" }] })).toThrow(/already has a gag card/);
    rmSync(path.join(deskDir(), "desk.json"), { force: true });
    await expect(buildDesk()).rejects.toThrow(/there is no .*desk\.json to draw/);
  });
});
