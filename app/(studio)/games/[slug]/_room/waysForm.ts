// THE WAYS DESK'S DRAFT (tiger C4): the row in hand - a way, a line, or a new one of either - as a form, and the one owner's edit
// (@gt/domain/gameWays WayEdit) the form says against the screen as it is written. Pure, so the desk draws it and a test reads it.
import type { Assign, Choice, Line, Screen } from "@gt/domain/game";
import { sameValue } from "@gt/domain/gamePen";
import { exprOf, pickedOf, type Picked } from "@gt/domain/gameWhenPick";
import type { WayEdit, WayPatch } from "@gt/domain/gameWays";

export type Hand = { readonly kind: "way"; readonly id: string } | { readonly kind: "line"; readonly id: string } | { readonly kind: "newWay" } | { readonly kind: "newLine" };

export type WayForm = { readonly label: string; readonly to: string; readonly when: Picked | null; readonly sets: readonly Assign[]; readonly once: boolean; readonly closed: "lock" | "hide"; readonly closedNote: string };
export type LineForm = { readonly roleId: string; readonly text: string; readonly direction: string; readonly when: Picked | null };
export type Form = { readonly kind: "way"; readonly f: WayForm } | { readonly kind: "line"; readonly f: LineForm };

/** The rows of a screen in the desk's order: its choices, a new way, its lines, a new line. */
export const handsOf = (s: Screen): readonly Hand[] => [...s.choices.map((c) => ({ kind: "way" as const, id: c.id })), { kind: "newWay" }, ...s.lines.map((l) => ({ kind: "line" as const, id: l.id })), { kind: "newLine" }];

export const handKey = (h: Hand): string => ("id" in h ? `${h.kind}:${h.id}` : h.kind);

const wayForm = (c: Choice): WayForm => ({ label: c.label, to: c.to, when: pickedOf(c.when), sets: c.sets ?? [], once: c.once === true, closed: c.closed ?? "lock", closedNote: c.closedNote ?? "" });
const lineForm = (l: Line): LineForm => ({ roleId: l.roleId, text: l.text, direction: l.direction ?? "", when: pickedOf(l.when) });

/** The form a row starts from: what it holds, or a blank new one. */
export function formOf(s: Screen, h: Hand, roleId: string): Form | undefined {
  if (h.kind === "newWay") return { kind: "way", f: { label: "", to: s.choices[0]?.to ?? "", when: { join: "all", rows: [] }, sets: [], once: false, closed: "lock", closedNote: "" } };
  if (h.kind === "newLine") return { kind: "line", f: { roleId, text: "", direction: "", when: { join: "all", rows: [] } } };
  if (h.kind === "way") {
    const c = s.choices.find((x) => x.id === h.id);
    return c === undefined ? undefined : { kind: "way", f: wayForm(c) };
  }
  const l = s.lines.find((x) => x.id === h.id);
  return l === undefined ? undefined : { kind: "line", f: lineForm(l) };
}

/** The fields of a way the form changed, as a patch; empty when it changed none. */
function patchOf(c: Choice, f: WayForm): WayPatch {
  const was = wayForm(c);
  const p: Record<string, unknown> = {};
  if (f.label.trim() !== was.label) p["label"] = f.label.trim();
  if (f.to !== was.to) p["to"] = f.to;
  if (f.when !== null && was.when !== null && !sameValue(exprOf(f.when), exprOf(was.when))) p["when"] = exprOf(f.when) ?? null;
  if (!sameValue(f.sets, was.sets)) p["sets"] = f.sets.length === 0 ? null : f.sets;
  if (f.once !== was.once) p["once"] = f.once;
  if (f.closed !== was.closed) p["closed"] = f.closed === "lock" ? null : f.closed;
  if (f.closedNote.trim() !== was.closedNote) p["closedNote"] = f.closedNote.trim() === "" ? null : f.closedNote.trim();
  return p as WayPatch;
}

/** The one edit the form says; undefined while it says nothing yet (no change, or a new row not filled in). */
export function editOf(s: Screen, h: Hand, form: Form | undefined): WayEdit | undefined {
  if (form === undefined) return undefined;
  if (form.kind === "way") {
    const f = form.f;
    if (h.kind === "newWay") {
      if (f.label.trim() === "" || f.to === "") return undefined;
      const when = f.when === null ? undefined : exprOf(f.when);
      return { act: "add", screenId: s.id, way: { label: f.label.trim(), to: f.to, ...(when === undefined ? {} : { when }), ...(f.sets.length === 0 ? {} : { sets: f.sets }), ...(f.once ? { once: true } : {}) } };
    }
    const c = h.kind === "way" ? s.choices.find((x) => x.id === h.id) : undefined;
    if (c === undefined) return undefined;
    const patch = patchOf(c, f);
    return Object.keys(patch).length === 0 ? undefined : { act: "set", screenId: s.id, wayId: c.id, patch };
  }
  const f = form.f;
  if (h.kind === "newLine") {
    if (f.text.trim() === "") return undefined;
    const when = f.when === null ? undefined : exprOf(f.when);
    return { act: "addLine", screenId: s.id, line: { roleId: f.roleId, text: f.text.trim(), ...(f.direction.trim() === "" ? {} : { direction: f.direction.trim() }), ...(when === undefined ? {} : { when }) } };
  }
  const l = h.kind === "line" ? s.lines.find((x) => x.id === h.id) : undefined;
  if (l === undefined || f.when === null) return undefined;
  const next = exprOf(f.when);
  return sameValue(next, l.when) ? undefined : { act: "lineWhen", screenId: s.id, lineId: l.id, when: next ?? null };
}

/** The owner's pen marks on a row: every key of a way, or a line's words, direction and condition. */
export function marksOn(owned: readonly string[], screenId: string, h: Hand): readonly string[] {
  if (!("id" in h)) return [];
  const at = `${h.kind}/${screenId}/${h.id}/`;
  return owned.filter((k) => k.startsWith(at) && (h.kind === "way" || /\/(text|direction|when)$/.test(k)));
}
