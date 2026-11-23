// THE ERROR RATCHET - the failure taxonomy survives the trip, and a caught failure reaches a door.
//
//   node pipeline/check-errors.mts [--root <dir>] [--shrink]
//
// packages/domain/src/errors.ts is the one taxonomy (AppError, a closed code union, Result). The
// architect scan of 2026-11-22 measured where it stops holding outside packages/, and every shape
// below was found alive in production code with every existing gate green. ESLint `no-empty` sees
// a catch with zero statements AND zero comments; `next-structure` hygiene sees more, but only
// under packages/ (51 of 1,239 catch clauses). This file is the same wall for the rest of the tree.
//
// FOUR CHECKS, three held at zero and one a shrink-only ratchet:
//
//   instanceof-apperror   `x instanceof AppError` anywhere but errors.ts itself. One process holds
//                         two copies of the module (errors.ts, the BRAND comment), so the test
//                         fails across them and a real AppError is relabelled `internal`. The
//                         test is `isAppError(x)`. 29 sites on the day of the scan; zero now.
//   result-as-bare-error  `throw new Error(r.error.message)` - a typed Result error flattened to
//                         prose at the moment it is rethrown. `throw r.error`, `must(r)`, or
//                         `new AppError(r.error.code, ..., { cause: r.error })` keep the code.
//                         15 production sites on the day of the scan; zero now.
//   bare-error-in-core    `throw new Error(` in packages/{catalog,domain,kernel,producers}/src.
//                         Measured zero before this gate existed and held by nothing.
//   swallowed-catch       a catch clause that is empty, comment-only, or only console calls and
//                         bare returns, and a promise `.catch(() => {})` / `=> undefined` /
//                         `=> null`. Counted per file against pipeline/errors-baseline.json:
//                         a file may hold exactly its recorded count. More is a new swallow;
//                         fewer means a site was converted and must delist itself (`--shrink`
//                         rewrites the baseline downward and can never raise an entry).
//
// THE MARKER. A drop that is intended says so where it happens: a comment starting `drop:`
// inside the catch block or the handler (`catch { /* drop: the probe's answer is "absent" */ }`).
// A marked site is declared, not swallowed, and is not counted. It is greppable: `drop:`.
//
// WHAT THIS GATE CANNOT DO. It reads shape, not routing: a catch that returns a fallback value,
// or calls a function that itself goes nowhere, passes. Whether a caught failure reaches a
// person is still read in the diff.
//
// EXIT: 0 clean - 1 violations - 2 COULD NOT RUN (no source walked, baseline unreadable).
// Runs under plain `node` (type stripping): erasable TypeScript only.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

class CouldNotRun extends Error {}

const WALK = ["app", "lib", "packages", "workers", "pipeline"];
const SKIP_DIR = /^(node_modules|\.next.*|dist|fixtures|vendor)$/;
const TEST_FILE = /(^|\/)(tests?|__tests__)\/|\.(test|spec)\.|selftest/;
const ERRORS_MODULE = "packages/domain/src/errors.ts";
const CORE_SRC = /^packages\/(catalog|domain|kernel|producers)\/src\//;
const BASELINE = "pipeline/errors-baseline.json";
const MARKER = /(\/\/|\/\*)\s*drop:\s*\S/;

export type Finding = { check: string; file: string; line: number; what: string };

const posix = (p: string): string => p.split(path.sep).join("/");

function listFiles(root: string, dir: string, out: string[]): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
  } catch (e) {
    if (e instanceof Error && Reflect.get(e, "code") === "ENOENT") return;
    throw e;
  }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (!SKIP_DIR.test(e.name)) listFiles(root, rel, out);
    } else if (/\.(tsx?|mts|mjs)$/.test(e.name) && !e.name.endsWith(".d.ts")) out.push(rel);
  }
}

const isConsole = (st: ts.Statement): boolean =>
  ts.isExpressionStatement(st) &&
  ts.isCallExpression(st.expression) &&
  ts.isPropertyAccessExpression(st.expression.expression) &&
  ts.isIdentifier(st.expression.expression.expression) &&
  st.expression.expression.expression.text === "console";
const isBareReturn = (st: ts.Statement): boolean => ts.isReturnStatement(st) && st.expression === undefined;

/** `() => {}`, `() => undefined`, `() => null`, `() => void 0`, with or without one parameter. */
function isSilentHandler(arg: ts.Expression): boolean {
  if (!ts.isArrowFunction(arg) && !ts.isFunctionExpression(arg)) return false;
  const body = arg.body;
  if (ts.isBlock(body)) return body.statements.length === 0 || body.statements.every(isBareReturn);
  if (body.kind === ts.SyntaxKind.NullKeyword) return true;
  if (ts.isIdentifier(body) && body.text === "undefined") return true;
  return ts.isVoidExpression(body);
}

/** Every finding in one source text. Pure: the CLI and the liveness test share it. */
export function scan(rel: string, text: string): Finding[] {
  const out: Finding[] = [];
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, rel.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const at = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const add = (check: string, n: ts.Node, what: string): void => {
    out.push({ check, file: rel, line: at(n), what });
  };
  const test = TEST_FILE.test(rel);
  const visit = (n: ts.Node): void => {
    if (rel !== ERRORS_MODULE && ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword && ts.isIdentifier(n.right) && n.right.text === "AppError") {
      add("instanceof-apperror", n, "`instanceof AppError` (use isAppError: one process holds two copies of the class)");
    }
    if (!test && ts.isThrowStatement(n) && ts.isNewExpression(n.expression) && ts.isIdentifier(n.expression.expression) && n.expression.expression.text === "Error") {
      const arg = n.expression.arguments?.[0]?.getText(sf) ?? "";
      if (/\.error\.message\b|errorMessage\(\s*\w+\.error\s*\)/.test(arg)) {
        add("result-as-bare-error", n, "a Result's error rethrown as a bare Error (throw the error itself, or wrap it with its code and cause)");
      } else if (CORE_SRC.test(rel)) {
        add("bare-error-in-core", n, "`throw new Error(` in a core package (classify it: new AppError(code, ...))");
      }
    }
    if (!test && ts.isCatchClause(n) && !CORE_SRC.test(rel) && !/^packages\//.test(rel)) {
      const sts = n.block.statements;
      const swallowed = sts.length === 0 || sts.every((st) => isConsole(st) || isBareReturn(st));
      if (swallowed && !MARKER.test(n.block.getFullText(sf))) add("swallowed-catch", n, "a catch that is empty, comment-only, or only console calls and bare returns");
    }
    if (!test && ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "catch" && n.arguments.length === 1) {
      const arg = n.arguments[0];
      if (arg !== undefined && isSilentHandler(arg) && !MARKER.test(n.getFullText(sf).slice(n.expression.getFullText(sf).length))) {
        add("swallowed-catch", n.expression.name, "a promise `.catch` whose handler does nothing");
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

type Baseline = { swallowed: Record<string, number> };

function readBaseline(root: string): Baseline {
  let raw: string;
  try {
    raw = fs.readFileSync(path.join(root, BASELINE), "utf8");
  } catch (e) {
    if (e instanceof Error && Reflect.get(e, "code") === "ENOENT") return { swallowed: {} };
    throw e;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new CouldNotRun(`${BASELINE} does not parse: ${e instanceof Error ? e.message : String(e)}`);
  }
  const sw: unknown = typeof parsed === "object" && parsed !== null ? Reflect.get(parsed, "swallowed") : undefined;
  if (typeof sw !== "object" || sw === null) throw new CouldNotRun(`${BASELINE} has no "swallowed" record`);
  const swallowed: Record<string, number> = {};
  for (const [k, v] of Object.entries(sw)) {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) throw new CouldNotRun(`${BASELINE}: "${k}" must be a positive integer`);
    swallowed[k] = v;
  }
  return { swallowed };
}

function main(): number {
  const argv = process.argv.slice(2);
  let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  let shrink = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--root") {
      const v = argv[++i];
      if (v === undefined) throw new CouldNotRun("--root needs a directory");
      root = path.resolve(v);
    } else if (a === "--shrink") shrink = true;
    else throw new CouldNotRun(`unknown argument ${String(a)}`);
  }

  const files: string[] = [];
  for (const d of WALK) listFiles(root, d, files);
  if (files.length === 0) throw new CouldNotRun(`no source walked under ${WALK.join(", ")} in ${root}`);

  const findings: Finding[] = [];
  for (const rel of files) findings.push(...scan(posix(rel), fs.readFileSync(path.join(root, rel), "utf8")));

  const zero = findings.filter((f) => f.check !== "swallowed-catch");
  const counted = new Map<string, Finding[]>();
  for (const f of findings) {
    if (f.check !== "swallowed-catch") continue;
    const list = counted.get(f.file) ?? [];
    list.push(f);
    counted.set(f.file, list);
  }
  const baseline = readBaseline(root);

  if (shrink) {
    const next: Record<string, number> = {};
    let lowered = 0;
    for (const [file, was] of Object.entries(baseline.swallowed).sort(([a], [b]) => (a < b ? -1 : 1))) {
      const now = counted.get(file)?.length ?? 0;
      if (now < was) lowered += was - now;
      if (Math.min(now, was) > 0) next[file] = Math.min(now, was);
    }
    fs.writeFileSync(path.join(root, BASELINE), `${JSON.stringify({ swallowed: next }, null, 2)}\n`);
    console.log(`errors: baseline lowered by ${lowered} site(s); it never rises`);
    baseline.swallowed = next;
  }

  const lines: string[] = [];
  for (const f of zero) lines.push(`${f.file}:${f.line}  ${f.check}: ${f.what}`);
  let held = 0;
  for (const file of new Set([...counted.keys(), ...Object.keys(baseline.swallowed)])) {
    const now = counted.get(file) ?? [];
    const was = baseline.swallowed[file] ?? 0;
    held += Math.min(now.length, was);
    if (now.length > was) {
      for (const f of now) lines.push(`${f.file}:${f.line}  swallowed-catch: ${f.what}`);
      lines.push(`${file}  swallowed-catch: ${now.length} site(s), the baseline holds ${was} - route the new one to a door, or mark an intended drop with a \`drop:\` comment`);
    } else if (now.length < was) {
      lines.push(`${file}  swallowed-catch: ${now.length} site(s), the baseline still says ${was} - delist the converted site: node pipeline/check-errors.mts --shrink`);
    }
  }

  console.log(`errors: walked ${files.length} file(s); instanceof-apperror, result-as-bare-error, bare-error-in-core held at zero; swallowed-catch baseline ${held} site(s) in ${Object.keys(baseline.swallowed).length} file(s)`);
  if (lines.length === 0) {
    console.log("errors: clean");
    return 0;
  }
  for (const l of lines) console.error(l);
  console.error(`errors: ${lines.length} line(s) above`);
  return 1;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main();
  } catch (e) {
    if (!(e instanceof CouldNotRun)) throw e;
    console.error(`errors: COULD NOT RUN - ${e.message}`);
    process.exitCode = 2;
  }
}
