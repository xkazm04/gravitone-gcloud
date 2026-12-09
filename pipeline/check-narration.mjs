// THE NARRATION RATCHET — the app does not explain itself, and this proves it.
//
// THE LAW (components/ui/signal/README.md carries it in full):
//
//   Delete every sentence whose subject is the app.
//   Keep every sentence whose subject is the work.
//
// On 2026-09-08 a seven-lane refactor removed ~170 places where a component was
// accompanied by a sentence explaining what the component already showed. That
// pass is finished. This file exists because the pass is not the point — the
// point is that it does not come back, and this repo has already written down
// why that needs a gate rather than a note: "a floor that is not enforced is a
// suggestion" (pipeline/check-type-scale.mjs).
//
// TWO CHECKS, and they guard the two ways narration returns.
//
// ── 1. THE TOOLTIP RATCHET ─────────────────────────────────────────────────
//
// The failure mode of a deletion pass is RELOCATION. Every one of the five
// route audits, independently, proposed "move that sentence to `title=`" — and
// a paragraph moved into a tooltip is a paragraph that survived, one click
// further from the reader, in the one channel that is slow, untouchable, and
// unstyleable.
//
// So the count of long native `title=` attributes is a ratchet. It was 10
// before the refactor and 6 after, and 6 is the number this file holds. Native
// `title` is not banned — a filename, a timestamp, a verb is exactly what it is
// for. What is banned is it growing back into a prose channel.
//
// If you need a real disclosure, use <Hint> (@gt/ui components/hint): it opens on
// hover, focus AND tap, is keyboard reachable, and is wired by
// aria-describedby. That is the door. This gate is the wall beside it.
//
// ── 2. THE TWELVE-WORD RULE ────────────────────────────────────────────────
//
// <Hint> is the most useful and the most dangerous primitive in the vocabulary,
// for the same reason: it will hold anything you put in it. The README states
// the limit, and a limit in a README is a suggestion, so here it is as a check.
//
//   If a disclosure runs past ~12 words it is almost certainly still the app
//   narrating itself. Delete it instead.
//
// Only LITERAL children are checked. A <Hint>{someVariable}</Hint> is invisible
// here and always will be — this gate cannot read a runtime value, and it does
// not pretend to. It catches the case that actually happens: a developer with a
// paragraph in hand, looking for somewhere to put it.
//
// TWO WORLDS, ONE WALL (Phase 6, 2026-10-17). The new world's vocabulary is
// @gt/ui (packages/ui/src), and its <Hint> takes its words as a PROP,
// `<Hint text="..." name="..." />`, where v1's took children. A gate that only
// read children and only walked app/ + components/ saw neither the package the
// new screens are built from nor the spelling they use, so it called the new
// world clean by never looking at it. Both spellings are read now, across
// app/ (which holds app/(studio)), components/ and packages/ui/src. The twelve
// is no longer this file's number either: it is HINT_WORDS in
// packages/ui/src/components/hint/words.ts, the constant whose type makes a
// literal over twelve words a compile error at the call site. Two copies of a
// rule are two rules; the type and the gate now read one.
//
// WHAT THIS GATE CANNOT DO, stated plainly so nobody mistakes green for good:
// it cannot tell whether a sentence's subject is the app or the work. That
// judgement is human, it is the whole law, and no regex will ever hold it. This
// file guards the two mechanical channels narration escapes through. The law
// itself is enforced by reading the diff.

import fs from "node:fs";
import path from "node:path";
// Erasable TypeScript, loaded by Node's own type stripping: the gate and the
// `TwelveWords` type count with the same constant and the same counter.
import { HINT_WORDS, hintWords } from "../packages/ui/src/components/hint/words.ts";

// `--root <dir>` points the gate at another tree. It exists for one reason: a
// gate's red has to be provable without planting a paragraph in the product,
// so a fixture tree in a temp dir is where its failures are demonstrated.
const rootArg = process.argv.indexOf("--root");
const ROOT = rootArg >= 0 ? path.resolve(process.argv[rootArg + 1]) : path.resolve(import.meta.dirname, "..");

/** Native `title=` at or over this many characters counts as prose, not a label. */
const TITLE_PROSE_CHARS = 45;

/**
 * The ratchet. Measured 2026-09-08 at commit eb51740, after the narration
 * refactor. LOWER IT when you remove one; never raise it without saying, in the
 * commit message, which sentence earned the exemption and why <Hint> was wrong
 * for it.
 *
 * REBASELINED 2026-10-17 (Phase 6, L61) to the measured count over all three
 * trees, app/ + components/ + packages/ui/src: 0. All three budgets below
 * read 0 on that day, and the debt they held (4, 5, 7) had been paid down
 * without anyone lowering them - a ratchet with slack is a ratchet that lets
 * that much back in. Zero is now the wall.
 */
const TITLE_BUDGET = 0;

/**
 * The same ratchet for the EXPRESSION spelling, `title={...}`. The literal
 * regex below cannot see a template, a ternary or a concatenation, and four
 * independent scouts found narration leaving through exactly that door (the
 * EvidenceClass definitions in notebook/Chips.tsx, 28 words, were one). Held
 * separately so each number says which door it guards. Measured 2026-10-05 at
 * the commit that added it: 8 sites, 6 after Chips.tsx moved to <Hint> (the
 * 6 are frozen, not blessed). LOWER, never raise.
 */
const TITLE_EXPR_BUDGET = 0;

/**
 * Words allowed inside a <Hint>. The README's number.
 *
 * IT IS A RATCHET, NOT A WALL, and the difference was measured rather than
 * assumed. Run against the tree the day this file was written, a hard 12 failed
 * seven disclosures — and reading them, only one was narration:
 *
 *   "from each render's own beat marks · a shared beat splits its seconds ·
 *    unattributed is hook, promise and close"            (20 words, methodology)
 *
 * The other six were the WORK at its natural length: which cards are queued,
 * which fields are the fixture's stand-in, why a limit was lifted, that the
 * gate reads a narrow lexical band. Twelve is the right aspiration and the
 * wrong wall — a disclosure naming three real things costs fourteen words, and
 * a gate that forces those into a lie is worse than no gate.
 *
 * So: the number below is the law, the BUDGET is today's debt against it, and
 * the budget may only ever fall. Raising the number to make a build green is
 * the one move this file exists to prevent — that is how the type-scale floor
 * would have died too.
 */
const HINT_MAX_WORDS = HINT_WORDS;

/**
 * How many <Hint> bodies currently exceed HINT_MAX_WORDS. Measured 2026-09-08.
 * LOWER IT when you tighten one. Raising it needs a sentence in the commit
 * message saying which disclosure earned the room and why deleting it was worse.
 * Rebaselined 2026-10-17 to the measured 0 (see TITLE_BUDGET).
 */
const HINT_OVER_BUDGET = 0;

/**
 * The wall, as opposed to the ratchet. Past this a disclosure is not a long
 * label, it is a paragraph wearing a glyph, and no budget covers it.
 */
const HINT_HARD_CAP = 25;

/**
 * `<Hint>` bodies that are deliberately over the limit, each with the reason.
 * A named exemption is a decision somebody made; an unnamed one is drift.
 */
const HINT_EXEMPT = [
  // Empty since v1's components/ui/signal/Keycaps.tsx was deleted (its keymap
  // table was the one deliberate exemption: every row a key and a verb, its
  // length a function of how many keys a surface binds).
  //
  // @gt/ui's Keycaps (packages/ui/src/components/keycaps/Keycaps.tsx) needs no
  // entry: it draws its legend in the open, derived from the keymap, and holds
  // no <Hint> at all. An exemption there would exempt nothing, which is the
  // kind of line that outlives its reason.
];

/**
 * The string fragments a `title={...}` expression is statically made of: braced
 * literals, template literals (static text only, `${}` removed), each branch of
 * a ternary, each operand of a `+`. An identifier or call is a runtime value
 * and is invisible here, as a <Hint>{variable}</Hint> is — stated, not hidden.
 * Returns the LONGEST fragment, since a ternary shows one branch at a time.
 */
function exprTitles(src) {
  return exprFragments(src, /(?<![\w-])title=\{/g).filter((f) => f.length >= TITLE_PROSE_CHARS);
}

/** The longest static fragment of every `attr={...}` that `re` finds (see above). */
function exprFragments(src, re) {
  const out = [];
  for (const m of src.matchAll(re)) {
    let i = m.index + m[0].length;
    let depth = 1;
    const frags = [];
    while (i < src.length && depth > 0) {
      const ch = src[i];
      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < src.length && src[j] !== ch) j += src[j] === "\\" ? 2 : 1;
        frags.push(src.slice(i + 1, j));
        i = j + 1;
      } else if (ch === "`") {
        let j = i + 1;
        let text = "";
        let d = 0;
        while (j < src.length && (src[j] !== "`" || d > 0)) {
          if (src[j] === "$" && src[j + 1] === "{") { d++; j += 2; continue; }
          if (d > 0 && src[j] === "{") d++;
          else if (d > 0 && src[j] === "}") d--;
          else if (d === 0) text += src[j];
          j++;
        }
        frags.push(text);
        i = j + 1;
      } else {
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
        i++;
      }
    }
    if (i >= src.length) continue;
    const best = frags.map((f) => f.replace(/\s+/g, " ").trim()).sort((a, b) => b.length - a.length)[0];
    if (best) out.push(best);
  }
  return out;
}

/**
 * Every literal <Hint> body (and <Empty> label) in `src`, in both spellings:
 *   v1      <Hint ...>words</Hint>             children; a `{expr}` or element
 *                                             child stops the match (header).
 *   @gt/ui  <Hint text="words" ... />          the prop, literal or braced; a
 *           <Hint text={a ? "x" : `y`} ... />  braced one yields its longest
 *                                             static fragment, as title={} does.
 * The prop spelling matters most: a literal there is already a compile error
 * past twelve words (hint/words.ts), so what can reach this gate is the
 * ternary and the template, which the type cannot count.
 */
function hintBodies(src) {
  const out = [];
  for (const m of src.matchAll(/<Hint\b[^>]*>([^<>{}]+)<\/Hint>/g)) out.push(m[1]);
  // <Empty label=...> is the second door of the same wall: its type counts a literal and cannot
  // count a template or a ternary (empty/Empty.tsx), so its braced label is read here too.
  for (const m of src.matchAll(/<(Hint|Empty)\b/g)) {
    const attr = m[1] === "Hint" ? "text" : "label";
    // The opening tag, up to the first `>` outside braces (an arrow in a prop is not its end).
    let i = m.index + m[0].length;
    let depth = 0;
    while (i < src.length && !(depth === 0 && src[i] === ">")) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}") depth--;
      i++;
    }
    const tag = src.slice(m.index, i);
    for (const t of tag.matchAll(new RegExp(String.raw`(?<![\w-])${attr}="([^"]*)"`, "g"))) out.push(t[1]);
    out.push(...exprFragments(tag, new RegExp(String.raw`(?<![\w-])${attr}=\{`, "g")));
  }
  return out.map((t) => t.replace(/\s+/g, " ").trim());
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith(".tsx")) yield p;
  }
}

const BLOCK = /\/\*[\s\S]*?\*\//g;
const LINE = /^[ \t]*\/\/.*$/gm;

/** Comments quote the copy they removed on purpose; an un-stripped scan reads
 *  that as the defect still shipping. */
const strip = (s) => s.replace(BLOCK, " ").replace(LINE, " ");

/** v1's two trees, and @gt/ui: the package every (studio) screen is built from.
 *  app/ already holds app/(studio). */
const SCAN = ["app", "components", "packages/ui/src", "packages/player/src"];

const files = [];
for (const dir of SCAN) {
  const d = path.join(ROOT, dir);
  if (fs.existsSync(d)) files.push(...walk(d));
}

const titles = [];
const exprs = [];
const hints = [];

for (const abs of files) {
  const rel = path.relative(ROOT, abs).split(path.sep).join("/");
  if (rel.includes("/api/")) continue;
  const src = strip(fs.readFileSync(abs, "utf8"));

  for (const m of src.matchAll(/title="([^"]+)"/g)) {
    if (m[1].length >= TITLE_PROSE_CHARS) titles.push({ rel, text: m[1] });
  }

  for (const text of exprTitles(src)) exprs.push({ rel, text });

  if (HINT_EXEMPT.includes(rel)) continue;
  for (const text of hintBodies(src)) {
    const words = hintWords(text);
    if (words > HINT_MAX_WORDS) hints.push({ rel, text, words });
  }
}

let failed = false;

// An exemption is a decision about a FILE. When the file is gone, or no longer
// holds a <Hint>, the decision has nothing left to decide and the line is drift
// that reads like policy. Checked against the real tree only: a fixture root
// has no reason to carry the product's exemptions.
if (rootArg < 0) {
  const stale = HINT_EXEMPT.filter((rel) => {
    const abs = path.join(ROOT, rel);
    return !fs.existsSync(abs) || !/<Hint\b/.test(strip(fs.readFileSync(abs, "utf8")));
  });
  if (stale.length) {
    failed = true;
    console.error(`\nnarration: HINT_EXEMPT names ${stale.length} file(s) holding no <Hint> any more.`);
    console.error("Delete the line: an exemption that exempts nothing outlives its reason.\n");
    for (const rel of stale) console.error(`  ${rel}`);
  }
}

if (titles.length > TITLE_BUDGET) {
  failed = true;
  console.error(
    `\nnarration: ${titles.length} native title= of ${TITLE_PROSE_CHARS}+ chars, budget is ${TITLE_BUDGET}.`,
  );
  console.error(
    "A paragraph moved into a tooltip is a paragraph that survived. Use <Hint>",
  );
  console.error("(@gt/ui components/hint) for a real disclosure, or delete it.\n");
  for (const t of titles) console.error(`  ${t.rel}\n      ${t.text.slice(0, 110)}`);
} else if (titles.length < TITLE_BUDGET) {
  console.log(
    `narration: ${titles.length} long title= — under the budget of ${TITLE_BUDGET}. ` +
      `Lower TITLE_BUDGET in ${path.basename(import.meta.filename)} to hold the ground.`,
  );
}

if (exprs.length > TITLE_EXPR_BUDGET) {
  failed = true;
  console.error(
    `\nnarration: ${exprs.length} title={expression} of ${TITLE_PROSE_CHARS}+ chars, budget is ${TITLE_EXPR_BUDGET}.`,
  );
  console.error("Same wall as the literal form, different spelling. Use <Hint>.\n");
  for (const t of exprs) console.error(`  ${t.rel}\n      ${t.text.slice(0, 110)}`);
} else if (exprs.length < TITLE_EXPR_BUDGET) {
  console.log(
    `narration: ${exprs.length} long title={expr} — under the budget of ${TITLE_EXPR_BUDGET}. Lower TITLE_EXPR_BUDGET.`,
  );
}

const overCap = hints.filter((h) => h.words > HINT_HARD_CAP);
if (overCap.length) {
  failed = true;
  console.error(
    `\nnarration: ${overCap.length} <Hint> over the hard cap of ${HINT_HARD_CAP} words.`,
  );
  console.error(
    "That is not a long label, it is a paragraph wearing a glyph. No budget",
  );
  console.error("covers it — delete it, or say it with a shape.\n");
  for (const h of overCap) {
    console.error(`  ${h.rel}  (${h.words} words)\n      ${h.text.slice(0, 110)}`);
  }
}

if (hints.length > HINT_OVER_BUDGET) {
  failed = true;
  console.error(
    `\nnarration: ${hints.length} <Hint> over ${HINT_MAX_WORDS} words, budget is ${HINT_OVER_BUDGET}.`,
  );
  console.error(
    "Past twelve words a disclosure is usually still the app narrating itself.",
  );
  console.error(
    `Delete it, tighten it, or lower another one to pay for it. Raising`,
  );
  console.error(
    `HINT_OVER_BUDGET needs a reason in the commit message.\n`,
  );
  for (const h of hints) {
    console.error(`  ${h.rel}  (${h.words} words)\n      ${h.text.slice(0, 110)}`);
  }
} else if (hints.length < HINT_OVER_BUDGET) {
  console.log(
    `narration: ${hints.length} <Hint> over ${HINT_MAX_WORDS} words — under the ` +
      `budget of ${HINT_OVER_BUDGET}. Lower HINT_OVER_BUDGET to hold the ground.`,
  );
}

if (failed) {
  console.error("");
  process.exit(1);
}

console.log(
  `narration OK — ${titles.length}/${TITLE_BUDGET} long title=, ` +
    `${exprs.length}/${TITLE_EXPR_BUDGET} long title={expr}, ` +
    `${hints.length}/${HINT_OVER_BUDGET} <Hint> over ${HINT_MAX_WORDS} words, ` +
    `none over the ${HINT_HARD_CAP}-word cap.`,
);
