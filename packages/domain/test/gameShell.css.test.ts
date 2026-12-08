import { describe, expect, it } from "vitest";

import { checkShellCss, SHELL_CLASSES, SHELL_FUNCTIONS } from "../src/gameShell.css.ts";
import { SHELL_EXAMPLE, shellGuide } from "../src/gameShell.guide.ts";
import { SHELL_MAX, SHELL_VARS } from "../src/gameShell.ts";

// THE DOOR A MODEL'S STYLESHEET PASSES (spark game-engine WP-B1). Two tables: what a hostile or careless sheet says, each
// refused with its line and by name, and what a design needs, each admitted as it came. What is not listed is refused, so
// the hostile rows are ways round a list, not a list of their own.

const refusal = (css: string): string => {
  const r = checkShellCss(css);
  return r.ok ? "admitted" : `${r.error.code} ${r.error.message}`;
};
const inItem = (d: string): string => `.item{${d}}`;

describe("a hostile sheet", () => {
  it.each<readonly [string, string, RegExp]>([
    // fetches
    ["@import", '@import "https://x.test/a.css";', /^invalid line 1: `@import` is not allowed/],
    ["@IMPORT after a rule, in capitals", `${inItem("color:red")}\n@IMPORT "a.css";`, /^invalid line 2: `@IMPORT`/],
    ["@font-face", "@font-face{font-family:x}", /`@font-face`/],
    ["@layer", "@layer a{.item{color:red}}", /`@layer`/],
    ["@property", '@property --u{syntax:"*";inherits:false}', /`@property`/],
    ["@namespace", "@namespace x;", /`@namespace`/],
    ["@charset", '@charset "utf-8";', /`@charset`/],
    ["@page", "@page{margin:0}", /`@page`/],
    ["@scope", "@scope (.item){.pic{color:red}}", /`@scope`/],
    ["@-webkit-keyframes", "@-webkit-keyframes a{from{opacity:0}}", /`@-webkit-keyframes`/],
    ["@import inside @media", '@media (width > 1px){\n@import "a.css";\n}', /^invalid line 2: `@import`/],
    ["@font-face inside a rule", ".item{@font-face{font-family:x}}", /`@font-face`/],
    ["url()", inItem("background:url(https://x.test/p.png)"), /`url\(\)` is not allowed/],
    ["URL( in capitals with a quoted address", inItem('background:URL("//x.test")'), /`URL\(\)`/],
    ["url() in @media in @supports", `@supports (display:grid){\n@media (width > 1px){\n${inItem("background:url(x)")}\n}}`, /^invalid line 3: `url\(\)`/],
    ["url() as a condition", "@supports (background:url(x)){.item{color:red}}", /`url\(\)` is not allowed in @supports/],
    ["url() smuggled in a custom property", inItem("--p:url(//x.test);background:var(--p)"), /`url\(\)`/],
    ["url() as the fallback of var()", inItem("background:var(--p,url(x))"), /`url\(\)`/],
    ["url() inside an allowed function", inItem("background:linear-gradient(red,url(x))"), /`url\(\)`/],
    ["url() in a keyframe", "@keyframes a{from{background:url(x)}}", /`url\(\)`/],
    ["url() in a nested rule", ".item{& .pic{background:url(x)}}", /`url\(\)`/],
    ["url() after a comment that looks closed", inItem("color:red;/* } */background:url(x)"), /`url\(\)`/],
    ["url() behind a quote in a comment", inItem('/* " */background:url(x);/* " */'), /`url\(\)`/],
    ["image-set()", inItem('background:image-set("a.png" 1x)'), /`image-set\(\)`/],
    ["-webkit-image-set()", inItem('background:-webkit-image-set("a" 1x)'), /`-webkit-image-set\(\)`/],
    ["image()", inItem('background:image("a.png")'), /`image\(\)`/],
    ["src()", inItem('background:src("a.png")'), /`src\(\)`/],
    ["element()", inItem("background:element(#x)"), /`element\(\)`/],
    ["paint()", inItem("background:paint(x)"), /`paint\(\)`/],
    ["env()", inItem("top:env(x)"), /`env\(\)`/],
    ["a function that does not exist yet", inItem("top:fetch(x)"), /`fetch\(\)`/],
    // ways round a tokenizer
    ["an escaped url", inItem("background:\\75rl(x)"), /a backslash/],
    ["an escape in a string", inItem('content:"\\41"'), /a backslash in a string/],
    ["a backslash in a comment", "/* ok\n \\ */", /^invalid line 2: a backslash in a comment/],
    ["url split by a comment", inItem("background:u/**/rl(x)"), /`rl\(\)`/],
    ["a closing style tag", '.item{color:red}</style><script src="x">', /`<` is not allowed/],
    ["< in a string", inItem('content:"</style>"'), /`<` in a string/],
    ["< in a comment", "/* </style> */", /`<` in a comment/],
    ["a comment never closed", ".item{color:red}\n/* .pic{", /^invalid line 2: a comment that is never closed/],
    ["a string closed by the next line", inItem('content:"*\n;color:red;--x:"'), /^invalid line 1: a string that is never closed/],
    ["a block never closed", "\n.item{color:red", /^invalid line 2: `\{` is never closed/],
    ["a bracket closed by the wrong kind", inItem("width:calc(1px}"), /`\}` where `calc\(` from line 1/],
    ["a block closed twice", ".item{color:red}}", /`\}` closes nothing/],
    ["a look-alike letter in a name", "@\u212aeyframes a{from{opacity:0}}", /`@` with no name/],
    ["brackets without end", inItem(`width:${"(".repeat(4000)}`), /brackets 25 deep/],
    ["a block as a value", inItem("--x:{background:red}"), /a block inside the value/],
    // out of the shell
    [":host", ":host{display:none}", /`:host` is not allowed/],
    [":HOST in :not()", ".item:not(:HOST){color:red}", /`:HOST`/],
    [":host-context()", ":host-context(.item){color:red}", /`:host-context\(\)`/],
    ["::slotted()", "::slotted(*){color:red}", /`::slotted\(\)`/],
    ["::part()", ".item::part(x){color:red}", /`::part\(\)`/],
    [":root", ":root{color:red}", /`:root`/],
    ["& with no rule around it", "&{color:red}", /`&` in a selector/],
    ["a tag", "button{color:red}", /`button` in a selector/],
    ["an id", "#app .item{color:red}", /`#app` in a selector/],
    ["an attribute of the page's", '[href^="https"]{color:red}', /the attribute `href` is not in the tree/],
    // words
    ["words in content", inItem('content:"Save"'), /the string "Save" in `content` has a letter or a digit/],
    ["words in capitals' CONTENT", inItem('CONTENT:"x"'), /in `content` has a letter/],
    ["a digit", inItem('content:"7"'), /has a letter or a digit/],
    ["words in another script", inItem('content:"保存"'), /has a letter or a digit/],
    ["letters drawn as symbols", inItem('content:"ⓈⒶ"'), /has a letter or a digit/],
    ["letters drawn as flags", inItem('content:"🇸🇦"'), /has a letter or a digit/],
    ["words through a custom property", inItem('--w:"Save";content:var(--w)'), /the string "Save" in `--w`/],
    ["words as var()'s fallback", inItem('content:var(--w,"Save")'), /the string "Save"/],
    ["a face's name as words", inItem("content:var(--display)"), /`var\(--display\)` in `content`/],
    ["a face's name through a custom property", inItem("--w:var(--body);content:var(--w)"), /`var\(--body\)` in `--w`/],
    ["attr()", inItem("content:attr(aria-label)"), /`attr\(\)`/],
    ["counter()", inItem("content:counter(a)"), /`counter\(\)`/],
    ["counters()", inItem('content:counters(a,".")'), /`counters\(\)`/],
    ["two strings, one after the other", inItem('content:"*" "*"'), /`content` is an empty string/],
    ["words as a list marker", inItem('list-style-type:"Save"'), /has a letter/],
    ["numbers as a list marker", inItem("list-style:inside decimal"), /`decimal` in `list-style`/],
    ["words in quotes", inItem('quotes:"Save" "x"'), /has a letter/],
    ["words for an ellipsis", inItem('text-overflow:"more"'), /has a letter/],
    ["words in path()", inItem('--w:path("Save the game")'), /has a letter/],
    // the engine's
    ["an engine property set", ".shell{--u:1px}", /`--u` is set by the engine/],
    ["an engine property moved in a keyframe", "@keyframes a{to{--level:1}}", /`--level` is set by the engine/],
    // typos
    ["a class that is not in the tree", "\n\n.itme{color:red}", /^invalid line 3: the class `\.itme` is not in the tree; the nearest are `\.items?`/],
    ["a class in other capitals", ".Item{color:red}", /the class `\.Item` is not in the tree; the nearest are `\.item`/],
    ["a class that is not in the tree, in :has()", ".item:has(> .picture){color:red}", /`\.picture`/],
    ["a class in an nth-child list", ".item:nth-child(2n+1 of .door){color:red}", /`\.door`/],
    ["a state that is not in the tree", ".item[data-inn]{color:red}", /the attribute `data-inn` is not in the tree; the nearest are `data-in`/],
    ["a page that does not exist", '.shell[data-page="settings"]{color:red}', /`data-page` is never `settings`; it is title, menu/],
    ["a value for a state that has none", '.item[data-in="true"]{color:red}', /write `\[data-in\]`/],
    ["a property nobody sets", `${inItem("--mine:red")}
${inItem("color:var(--acent)")}`, /^invalid line 2: `var\(--acent\)` reads a property neither the engine nor this sheet sets; the nearest are `--accent`/],
    ["a property of the studio's, in a condition", "@supports (color:var(--amber)){.item{color:red}}", /`var\(\)` is not allowed in @supports/],
    ["a missing semicolon", inItem("color:red\nwidth:1px"), /^invalid line 2: `:` in the value of `color`/],
    ["a declaration outside a rule", "color:red;", /no block/],
  ])("refuses %s", (_what, css, sentence) => {
    expect(refusal(css)).toMatch(sentence);
  });

  it("refuses every property the engine sets", () => {
    for (const v of [...Object.keys(SHELL_VARS.shell), ...Object.keys(SHELL_VARS.item)]) expect(refusal(inItem(`${v}:0`)), v).toContain(`\`${v}\` is set by the engine`);
  });

  it("refuses a sheet past its length", () => {
    const sheet = (n: number): string => `.item{color:red}/*${"x".repeat(n - 20)}*/`;
    expect(checkShellCss(sheet(SHELL_MAX.css)).ok).toBe(true);
    expect(refusal(sheet(SHELL_MAX.css + 1))).toContain("runs past 16000 characters (16001)");
  });
});

describe("a design", () => {
  it.each([
    ["nothing at all", ""],
    ["marks in content", '.item::before{content:"★ → —"}.item::after{content:""}.pic::before{content:none!important}'],
    ["marks through a custom property", '.item{--mark:"◆"}.item::before{content:var(--mark)}'],
    ["nested rules and conditions", ".item{color:var(--light);& .pic{opacity:.5}&[data-in]{> .press{inset:0}@media (width >= 40em){color:red}}}"],
    ["each condition, nested", "@media screen and (min-width:40em){@supports (display:grid) and (not (display:inline-grid)){@container (aspect-ratio > 1/1){.item{color:red}}}}"],
    ["keyframes", "@keyframes a{from,50%{opacity:0}to{opacity:1;transform:none}}"],
    ["every kind of selector", '.item:is(.item,[data-blank]):not(:first-child,[data-in]):nth-child(-n + 3 of .item) > .press ~ * + .press:has(+ .steps)::after,.shell[data-form=portrait] .item:nth-of-type(2n+1):HOVER{color:red}'],
    ["strings that are never drawn", '.shell{grid-template-areas:"head head" "items now";font-family:var(--display),"Fraunces",serif;font-feature-settings:"tnum" 1}'],
    ["a path, whole and in a custom property", '.pic{clip-path:path(evenodd,"M0 0L10 10.5h-3Z");--cut:path("M0,0 1e2,5z")}'],
    ["named grid lines", ".items{grid-template-columns:[full-start] repeat(4,minmax(0,1fr)) [full-end]}"],
    ["a closing brace in a string and a comment", '.item::before{content:"}";/* } " */color:red}'],
    ["its own properties", ".shell{--gap:calc(2*var(--u));--U:1px;--empty:;gap:var(--gap,1cqw)}"],
  ])("may have %s", (_what, css) => {
    expect(refusal(css)).toBe("admitted");
  });

  it("may use every listed function and every class of the tree", () => {
    for (const f of SHELL_FUNCTIONS.filter((x) => x !== "var")) expect(refusal(inItem(`--x:${f}(1)`)), f).toBe("admitted");
    for (const c of SHELL_CLASSES) expect(refusal(`.${c}{color:red}`), c).toBe("admitted");
  });

  it("of 8 KB passes as it came", () => {
    const page = `@media (width > 1px) {\n${SHELL_EXAMPLE.split("\n").slice(1).join("\n")}\n}\n`;
    const css = SHELL_EXAMPLE + "\n" + page.repeat(Math.ceil(8192 / page.length));
    expect(css.length).toBeGreaterThan(8192);
    expect(checkShellCss(css)).toEqual({ ok: true, value: css });
  });
});

describe("the guide", () => {
  it("teaches what the door admits: every class, property and function, and an example that passes", () => {
    const g = shellGuide();
    for (const c of SHELL_CLASSES) expect(g, c).toContain(`.${c}`);
    for (const v of [...Object.keys(SHELL_VARS.shell), ...Object.keys(SHELL_VARS.item), ...SHELL_FUNCTIONS]) expect(g, v).toContain(v);
    expect(g).toContain(".shell[data-page=...]: title | menu | load");
    expect(g).toContain(SHELL_EXAMPLE);
    expect(refusal(SHELL_EXAMPLE)).toBe("admitted");
    expect(g.length).toBeLessThan(9500);
  });
});
