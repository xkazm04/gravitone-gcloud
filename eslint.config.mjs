// ESLint flat config — the repo's first lint rung.
//
// Base: `eslint-config-next/core-web-vitals` (the Next.js recommended set plus the
// Core Web Vitals rules) and `eslint-config-next/typescript`. Both are peers of the
// `next` version this repo resolves, so the rule content moves only when a
// dependency in this repo moves — the input is deterministic given the tree.
//
// THE VERSION IS NOT RESTATED HERE, and that is the point. It used to say
// `next@16.3.0`; package.json now asks for 16.3.3 and `eslint-config-next` is a
// caret RANGE, so a number written into a comment was wrong within one bump and
// disagreed with .github/workflows/gates.yml, which had been updated. The
// authority is package-lock.json — it is what `npm ci` installs, and it is what
// makes "deterministic given the commit" true. Read the version there.
//
// Everything below the base is a deliberate, commented decision. Two kinds appear:
//   (a) rules turned ON because this codebase already holds the convention by hand
//       and nothing was checking it;
//   (b) rules turned OFF/downgraded because the convention they encode is not this
//       repo's, and enforcing it would manufacture noise rather than find defects.
// Nothing here is disabled because it was merely inconvenient to fix; every
// suppression names the reason.

import next from "eslint-config-next";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  {
    // Not source. Build output, dependencies, generated artifacts and the
    // `gauntlet/` tree that tsconfig already excludes from typecheck — linting
    // them would grade code this repo does not author.
    ignores: [
      "node_modules/**",
      // Pinned third-party UMD builds a strip page inlines (pipeline/strips/vendor/README.md).
      "pipeline/strips/vendor/**",
      // Contest and kit scratch: arena entries are throwaway prototypes, not product code.
      ".contest/**",
      ".kit/**",
      // Governance-gate fixtures: each tree seeds ONE deliberate violation for
      // pipeline/next-gates.mts to find (tests/next-gates). They are evidence, not source,
      // and sit outside every tsconfig program.
      "tests/next-gates/fixtures/**",
      // The approved design reference (docs/next/prototype/README.md): prototype code kept as
      // evidence of the design, never imported and never ported as-is.
      "docs/next/prototype/**",
      // UAT L2 SCRIPT FRAGMENTS. `uat/runs/<id>/l2/*.js` are not modules: the
      // driver concatenates `_prelude.js` + `<character>.js` and evaluates the
      // result as ONE async function body (uat/driver/drive-script.mjs), so each
      // file on its own declares helpers it never calls or calls helpers it
      // never declares. Graded standalone they are 19 false "unused" errors
      // (measured 2026-09-05). The driver itself, uat/driver/*.mjs, stays linted.
      "uat/runs/**/l2/*.js",
      // AGENT TOOLING, AND — THE REASON THIS ENTRY EXISTS — AGENT WORKTREES.
      //
      // `.claude/worktrees/<name>/` holds a git worktree: a SECOND FULL CHECKOUT
      // of this repository, `lib/` and `app/` and all. ESLint walks by path, not
      // by git index, so with this line absent it graded both copies and every
      // warning bucket came out at exactly twice its real size — measured
      // 2026-08-29: 608 files walked, 309 of them under `.claude/`, and
      // set-state-in-effect 14 -> 28, refs 3 -> 6, immutability 1 -> 2,
      // exhaustive-deps 1 -> 2, each the true number doubled.
      //
      // The ratchet did its job and went red. What it could NOT say is that the
      // rise was a second copy of the same debt rather than new debt, so the
      // gate read as "you added fourteen hook violations" and pointed at a
      // refactor nobody needed to do. A tree that is not this checkout is not
      // this checkout's debt.
      ".claude/**",
      ".next/**",
      ".next-*/**",
      "out/**",
      "build/**",
      "coverage/**",
      "test-results/**",
      "gauntlet/**",
      // Foundry run output: forge candidates and strip workspaces holding staged
      // copies of third-party vendor bundles. Gitignored and regenerable, and not
      // code this repo authors. Without this entry any checkout that has run the
      // foundry grades minified bundles and the ratchet goes red on output a
      // fresh worktree never has.
      "foundry-out/**",
      // The skill vault: gitignored session memory, not source. A note there can
      // hold a code exercise (.vault/Masterpiece/exercises/*.tsx, 2026-10-12) that
      // no tsconfig includes, so it graded as three parse ERRORS and blocked a
      // push over files CI never sees.
      ".vault/**",
      "imaging-probe-out/**",
      "frames-direction-out/**",
      "public/**",
      "next-env.d.ts",
      "**/*.tsbuildinfo",
    ],
  },

  ...next,
  ...nextCoreWebVitals,
  ...nextTypescript,

  {
    rules: {
      // --- (a) conventions this repo already holds, now checked -------------

      // The repo's error handling is built on closed unions and outcome values;
      // `stepStore.ts:14-29` records that a swallowed `catch {}` WAS the bug.
      // An empty block is exactly the shape of that defect.
      "no-empty": ["error", { allowEmptyCatch: false }],

      // `lib/imaging/` is a governed chokepoint; a stray `debugger` or a
      // re-declared binding in it is a real defect, not style.
      "no-debugger": "error",
      "no-var": "error",
      "prefer-const": "error",

      // --- (b) conventions that are NOT this repo's -------------------------

      // `console` IS a designed output channel here: `lib/imaging/log.ts` emits
      // the structured server-side call log through it, and the pipeline/*.mts
      // drivers are console programs. Warning on it would flag the intended
      // design in 100+ places.
      "no-console": "off",

      // The unused-vars rule ships as an error in the TypeScript preset and is
      // kept, but with the underscore escape the codebase already uses for
      // deliberately-ignored bindings (destructured rest, catch params).
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
    },
  },

  {
    // The scout canvas shows judged candidates and reels as their own bytes, served by the file door from the
    // night's folders: next/image would re-encode the very pixels the operator is judging (the same reason as
    // packages/ui/src/components/desk/Plate.tsx). Scoped to the four files that draw them.
    files: ["app/(studio)/scout/canvas/_canvas/ui/{audio/ReelRow,gallery/Stage,gallery/Wall,sheet/shared}.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },

  {
    // The Node-side probe harness and the pipeline drivers are scripts, not app
    // code: they run under tsx/node, use `process`, and are never bundled for the
    // browser. React/Next rules do not apply to them.
    files: ["pipeline/**/*.{mts,mjs,ts}", "tests/**/*.ts", "playwright.config.ts"],
    rules: {
      "@next/next/no-html-link-for-pages": "off",
      "@next/next/no-img-element": "off",
    },
  },

  {
    // --- DEBT-SHAPED ADVISORY, with an expiry ------------------------------
    //
    // `eslint-plugin-react-hooks@7` ships the React Compiler's own analyses at
    // BLOCKING severity. Their input is fully deterministic given this tree — the
    // rule set is pinned by `eslint-config-next` at the version package-lock.json
    // resolves, so the same commit re-linted next month gives the same verdict.
    // What fails is the *current
    // state of the tree*, not the check. Per the registry's
    // `quality-gates/blocking-by-input-determinism`, that is the debt-shaped kind
    // of advisory: it carries an expiry by construction, and it is NOT permitted
    // to sit here on inertia.
    //
    // The findings are real. Every one of them is a load-first hook that calls
    // `setState(null)` in an effect body before kicking off an async reload
    // (`useProjects`, `useThemes`, `useAssets`, `useAuth`, `useScope`,
    // `useVersions`, …). Fixing them is a genuine refactor of the studio's data
    // loading, not a lint sweep, and shipping it inside the commit that first
    // installs the linter would be the worst possible bundling.
    //
    // So they are warnings, and the population is FROZEN by a ratchet:
    // `pipeline/lint-ratchet.mjs` compares the per-rule warning counts against the
    // committed `lint-baseline.json` and refuses ANY mismatch, in either
    // direction. The debt cannot grow, and it cannot shrink unattributed.
    //
    // PROMOTION TRIGGER (falsifiable): when a bucket below reaches 0 in
    // `lint-baseline.json`, delete its entry there AND its entry here, so the rule
    // stands at the plain blocking severity the preset gives it. Graduated so
    // far: `react-hooks/immutability` (0 in the 2026-08-29 baseline, promoted
    // 2026-09-05 — a seeded prop mutation now fails `lint:ratchet` as an error).
    //
    // SCOPED to the extensions the Next preset actually registers the
    // react-hooks plugin for. Without the `files` key this object applies to
    // EVERY file ESLint walks, and on a file no preset object covers (measured
    // 2026-08-30: a stray `.cjs` loader) the rule reference resolves against an
    // empty plugin table and the WHOLE `eslint .` run dies with "could not find
    // plugin react-hooks" — one file type kills the gate for the entire tree.
    files: ["**/*.{js,mjs,jsx,ts,tsx,mts}"],
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
    },
  },
  {
    // --- FLOATING PROMISES: typed linting, ratcheted -----------------------
    //
    // `@typescript-eslint/no-floating-promises` needs type information, so this
    // block (and only this block) turns on `parserOptions.projectService`. A
    // promise started with no rejection path is invisible to typecheck, build
    // and the probes, and in this app GlobalErrorBridge then narrates the
    // rejection to the user as a storage write -- a WRONG message, so each one
    // is a UX defect, not just a missing log (6ffecfb fixed two found by eye on
    // the 4s Foundry poll; no gate could have found them).
    //
    // WARN + RATCHET, like the react-hooks buckets below: the first measured
    // population is frozen in `lint-baseline.json` and `pipeline/lint-ratchet.mjs`
    // refuses movement in either direction. PROMOTION TRIGGER: when the bucket
    // reaches 0, delete its baseline entry AND the "warn" here so the rule
    // stands at the preset's error severity.
    //
    // SCOPED to TS sources the root tsconfig includes (projectService errors on
    // a file no tsconfig covers, which would kill the whole run), and `.mts`
    // pipeline drivers are covered only if tsconfig includes them -- see below.
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "warn",
    },
  },
  {
    // --- THE SOLE ENTRY POINT, as a negative-space rule ---------------------
    //
    // Every call to a reasoning model goes through lib/text's router, so that
    // every call is a [text] line, a recorded turn and a booked text spend
    // (text-reasoning-engine/quality-gates). Two paid Gemini audio calls once
    // went around it as bare POSTs and were in none of them; this rule is what
    // keeps a third from doing the same. It fails the lint gate (errors are held
    // at zero) on a string or template that NAMES a vendor LLM host, anywhere
    // outside the two places allowed to:
    //
    //   lib/text/**, lib/imaging/**   the engines themselves (keyProbe.ts is lib/imaging's)
    //   pipeline/verify-text-engine.mts   the text engine's own live verifier: it builds the
    //                                 same base URL the adapter does, to reach the engine's wire
    //   pipeline/integration-imaging.mts  the imaging engine's live integration check: it names the
    //                                 google host to tell the imaging adapter's calls from others
    //   tests/**                      a stand-in matches the vendor URL it replaces; it sends nothing
    //
    // Seeded and proved red in tests/golden-path/sole-entry-lint.probe.spec.ts.
    files: ["**/*.{js,mjs,jsx,ts,tsx,mts}"],
    ignores: [
      "lib/text/**",
      "lib/imaging/**",
      "pipeline/verify-text-engine.mts",
      "pipeline/integration-imaging.mts",
      "tests/**",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/generativelanguage\\.googleapis\\.com|api\\.anthropic\\.com|api\\.openai\\.com/]",
          message: "A vendor LLM endpoint outside lib/text and lib/imaging. Reason through lib/text/router.ts (a named turn class) so the call is a [text] line, a recorded turn and a booked spend.",
        },
        {
          selector: "TemplateElement[value.raw=/generativelanguage\\.googleapis\\.com|api\\.anthropic\\.com|api\\.openai\\.com/]",
          message: "A vendor LLM endpoint outside lib/text and lib/imaging. Reason through lib/text/router.ts (a named turn class) so the call is a [text] line, a recorded turn and a booked spend.",
        },
      ],
    },
  },
];

export default config;
