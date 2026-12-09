import type { Choice, Game, Line, Screen } from "./game.ts";
import { fieldsOf, type Revision } from "./gameRevision.ts";
import { checkWords, setWords, whenWords, type WordsGame } from "./gameWords.ts";

// TWO GAMES COMPARED IN STORY WORDS (tiger games-making C2, after P03): per screen, what a reader of the story needs - a
// choice that now leads elsewhere, a choice or line that now holds only under a condition, what a choice writes, a line's
// new words, a screen or choice added or removed - said with the same words the room says conditions in (./gameWords.ts).
// Pure; a revision's row is said shorter by `revisionWords` ("+s-460 +s-461, s-22 choices, s-49 lines/choices").

export const DIFF_KINDS = ["added", "removed", "retarget", "condition", "writes", "line", "choice", "field"] as const;
export type DiffKind = (typeof DIFF_KINDS)[number];
export type DiffMark = { readonly kind: DiffKind; readonly text: string };
export type ScreenDiff = { readonly id: string; readonly title: string; readonly change: "added" | "removed" | "changed"; readonly marks: readonly DiffMark[] };
export type GameDiff = { readonly screens: readonly ScreenDiff[]; readonly keys: readonly string[] };

type DiffGame = WordsGame & Pick<Game, "screens">;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const q = (s: string): string => `“${s}”`;
const sets = (g: WordsGame, c: { readonly sets?: Choice["sets"] }): string => (c.sets ?? []).map((a) => setWords(g, a)).join(", ");
const when = (g: WordsGame, x: Choice["when"]): string => (x === undefined ? "always" : whenWords(g, x));

function choiceMarks(wa: WordsGame, a: Choice | undefined, wb: WordsGame, b: Choice | undefined): readonly DiffMark[] {
  if (a === undefined && b !== undefined) {
    const extra = [b.when === undefined ? "" : `, ${whenWords(wb, b.when)}`, b.sets === undefined ? "" : `; sets ${sets(wb, b)}`].join("");
    return [{ kind: "choice", text: `+ choice ${q(b.label)} → ${b.to}${extra}` }];
  }
  if (b === undefined) return a === undefined ? [] : [{ kind: "choice", text: `− choice ${q(a.label)} (→ ${a.to})` }];
  if (a === undefined) return [];
  const name = q(b.label);
  const out: DiffMark[] = [];
  if (a.label !== b.label) out.push({ kind: "field", text: `choice ${q(a.label)} now reads ${name}` });
  if (a.to !== b.to) out.push({ kind: "retarget", text: `${name} now leads to ${b.to}, was ${a.to}` });
  if (!same(a.when, b.when)) out.push({ kind: "condition", text: `${name} ${when(wb, b.when)}, was ${when(wa, a.when)}` });
  if (a.once !== b.once) out.push({ kind: "condition", text: `${name} ${b.once === true ? "once" : "no longer once"}` });
  if (a.closed !== b.closed || a.closedNote !== b.closedNote) out.push({ kind: "condition", text: `${name} when closed: ${b.closed ?? "hidden"}${b.closedNote === undefined ? "" : ` ${q(b.closedNote)}`}` });
  if (!same(a.sets, b.sets)) out.push({ kind: "writes", text: `${name} sets ${b.sets === undefined ? "nothing" : sets(wb, b)}, was ${a.sets === undefined ? "nothing" : sets(wa, a)}` });
  if (!same(a.check, b.check)) out.push({ kind: "field", text: `${name} ${b.check === undefined ? "no roll" : checkWords(wb, b.check)}` });
  return out;
}

function lineMarks(wa: WordsGame, a: Line | undefined, wb: WordsGame, b: Line | undefined): readonly DiffMark[] {
  if (a === undefined && b !== undefined) return [{ kind: "line", text: `+ line ${b.id} (${b.roleId})${b.when === undefined ? "" : `, ${whenWords(wb, b.when)}`}: ${q(b.text)}` }];
  if (b === undefined) return a === undefined ? [] : [{ kind: "line", text: `− line ${a.id} (${a.roleId}): ${q(a.text)}` }];
  if (a === undefined) return [];
  const out: DiffMark[] = [];
  if (a.text !== b.text) out.push({ kind: "line", text: `line ${b.id} now says ${q(b.text)}, was ${q(a.text)}` });
  if (!same(a.when, b.when)) out.push({ kind: "condition", text: `line ${b.id} ${when(wb, b.when)}, was ${when(wa, a.when)}` });
  const rest = (["roleId", "direction", "takes", "active", "pose", "sfx", "beat"] as const).filter((f) => !same(a[f], b[f]));
  if (rest.length > 0) out.push({ kind: "field", text: `line ${b.id} ${rest.join("/")}` });
  return out;
}

/** Two lists by id, in the newer's order with the removed ones after. */
function byId<T extends { readonly id: string }>(a: readonly T[], b: readonly T[], marks: (x: T | undefined, y: T | undefined) => readonly DiffMark[]): readonly DiffMark[] {
  const was = new Map(a.map((x) => [x.id, x]));
  const now = new Set(b.map((x) => x.id));
  return [...b.flatMap((y) => marks(was.get(y.id), y)), ...a.filter((x) => !now.has(x.id)).flatMap((x) => marks(x, undefined))];
}

const SCREEN_FIELDS = ["title", "happens", "locationId", "roleIds", "ending", "image", "timer", "staging", "live"] as const;

/** One screen's change in story words; undefined when nothing differs. */
export function screenDiff(wa: WordsGame, a: Screen | undefined, wb: WordsGame, b: Screen | undefined): ScreenDiff | undefined {
  if (a === undefined && b === undefined) return undefined;
  if (a === undefined || b === undefined) {
    const s = (b ?? a) as Screen;
    const ways = s.choices.map((c) => `${q(c.label)} → ${c.to}`).join(", ");
    return { id: s.id, title: s.title, change: b === undefined ? "removed" : "added", marks: [{ kind: b === undefined ? "removed" : "added", text: `${s.lines.length} lines${ways === "" ? "" : `; ${ways}`}` }] };
  }
  if (same(a, b)) return undefined;
  const marks: DiffMark[] = [...byId(a.lines, b.lines, (x, y) => lineMarks(wa, x, wb, y)), ...byId(a.choices, b.choices, (x, y) => choiceMarks(wa, x, wb, y))];
  if (!same(a.sets, b.sets)) marks.push({ kind: "writes", text: `on arrival sets ${b.sets === undefined ? "nothing" : sets(wb, b)}, was ${a.sets === undefined ? "nothing" : sets(wa, a)}` });
  if (!same(a.next, b.next)) marks.push({ kind: "retarget", text: `goes on to ${(b.next ?? []).map((r) => `${r.to}${r.when === undefined ? "" : ` ${whenWords(wb, r.when)}`}`).join("; ") || "nothing"}, was ${(a.next ?? []).map((r) => r.to).join("; ") || "nothing"}` });
  const fields = SCREEN_FIELDS.filter((f) => !same(a[f], b[f]));
  if (fields.length > 0) marks.push({ kind: "field", text: fields.join("/") });
  return { id: b.id, title: b.title, change: "changed", marks };
}

/** Every screen that differs between `a` and `b` (in `b`'s order, the removed after), and the top-level keys that do. */
export function gameDiff(a: DiffGame, b: DiffGame, only?: ReadonlySet<string>): GameDiff {
  const was = new Map(a.screens.map((s) => [s.id, s]));
  const now = new Map(b.screens.map((s) => [s.id, s]));
  const ids = [...b.screens.map((s) => s.id), ...a.screens.filter((s) => !now.has(s.id)).map((s) => s.id)].filter((id) => only === undefined || only.has(id));
  const screens = ids.flatMap((id) => {
    const d = screenDiff(a, was.get(id), b, now.get(id));
    return d === undefined ? [] : [d];
  });
  const x = a as unknown as Readonly<Record<string, unknown>>;
  const y = b as unknown as Readonly<Record<string, unknown>>;
  const keys = [...new Set([...Object.keys(y), ...Object.keys(x)])].filter((k) => !["screens", "updatedAt", "retired", "slug", "createdAt"].includes(k) && !same(x[k], y[k]));
  return { screens, keys };
}

/* ── a row, short ─────────────────────────────────────────────────────────── */

/** How many screens a row names one by one before it counts them. */
const NAMED = 4;

/** A row in a few words: "+s-460 +s-461, s-22 choices, s-49 lines/choices"; "20 screens + flags + mechanics". */
export function revisionWords(r: Pick<Revision, "screens" | "keys" | "created" | "own">): string {
  if (r.created === true) return "came in";
  const add = r.screens.filter((w) => "add" in w).map((w) => w.id);
  const del = r.screens.filter((w) => "del" in w).map((w) => w.id);
  const edit = r.screens.filter((w) => "was" in w);
  const list = (ids: readonly string[], sign: string): readonly string[] => (ids.length === 0 ? [] : ids.length <= NAMED ? [ids.map((id) => `${sign}${id}`).join(" ")] : [`${sign}${ids.length} screens`]);
  const parts = [...list(add, "+"), ...list(del, "−"), ...(edit.length <= NAMED ? edit.map((w) => `${w.id} ${fieldsOf(w).join("/")}`) : [`${edit.length} screens`])];
  const marks = [...(r.own?.added ?? []).map((k) => `marked ${k}`), ...(r.own?.dropped ?? []).map((k) => `unmarked ${k}`)];
  const keys = [...r.keys.map((k) => k.k), ...(marks.length <= 2 ? marks : [`${marks.length} marks`])];
  if (parts.length === 0) return keys.length === 0 ? "no change" : keys.join(" + ");
  return [parts.join(", "), ...keys].join(" + ");
}
