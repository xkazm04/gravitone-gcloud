// WHERE A PRESS LANDED, read once into plain data so the resolver never touches the DOM.
//
// The text-entry guard is v1's (components/ui/signal/keymap.ts `typing`, promoted
// from the Board's lib/board/keys.ts and copied a third time into
// app/foundry/keyGuard.ts's callers): a letter typed into a field is text, not a
// verdict, and an OPEN combobox takes printable keys as type-ahead. The control
// rule is v1's `enterBelongsToTarget`: Enter (and Space) on a focused button, link,
// tab or checkbox is that control's, never the grid's - the cull learned it after
// Enter stopped working on every button of the page.
//
// Upgraded: a field may NAME itself (`data-keyfield="search"`), so a binding can opt
// into firing inside that one field (the Library's Esc-clears-search, the review
// note's Tab-cycles-directive) without the field growing a private keydown handler.
// The prototype had four of those inline handlers; here they are rows in the table.
//
// A CONTROL THAT TAKES KEYS ITSELF is a field too (spark games S3 WP-L1, 2026-11-23): a slider, a spinbutton or a
// textbox by role (the kit's Fader, RangePick, ABStrip), and any composite that says so with `data-keyown` (the kit's
// Stepper). Measured on the game room: six ArrowRight on the Look editor's subtitle fader moved the fader six steps
// AND walked the room's screen in hand from s-40 to s-53, because a `div role="slider"` read as no field and the
// room's `along` row (ArrowLeft/Right) fired over it. The fader's own preventDefault could not stop it: the guard is
// the target, read here, never the order in which two keydown listeners happen to run.

/** Anything a test can stand in for a DOM element with. An HTMLElement satisfies it. */
export type ElementLike = {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  getAttribute?(name: string): string | null;
  closest?(selector: string): ElementLike | null;
};

export type TargetInfo = {
  /** Focus is somewhere keys go to the control: an input, a textarea, a select, contenteditable, an open combobox,
   *  a slider, a spinbutton, a textbox, or a `data-keyown` composite. */
  readonly editable: boolean;
  /** The editable field's `data-keyfield` name; "" for an unnamed field or no field. */
  readonly field: string;
  /** Focus is on a control that owns Enter and Space itself. */
  readonly control: boolean;
};

export const FIELD_ATTR = "data-keyfield";

export const KEYOWN_ATTR = "data-keyown";
const OWN_ROLES: ReadonlySet<string> = new Set(["slider", "spinbutton", "textbox", "searchbox"]);
const EDITABLE = `input, textarea, select, [contenteditable='true'], [role='combobox'][aria-expanded='true'], ${[...OWN_ROLES].map((r) => `[role='${r}']`).join(", ")}, [${KEYOWN_ATTR}]`;
const CONTROL_TAGS: ReadonlySet<string> = new Set(["BUTTON", "A", "SUMMARY", "SELECT", "INPUT", "TEXTAREA"]);
const CONTROL_ROLES: ReadonlySet<string> = new Set(["button", "link", "tab", "menuitem", "checkbox", "radio", "switch", "option"]);

export const NO_TARGET: TargetInfo = { editable: false, field: "", control: false };

export function targetInfo(el: ElementLike | null): TargetInfo {
  if (el === null) return NO_TARGET;
  const tag = (el.tagName ?? "").toUpperCase();
  const role = el.getAttribute?.("role") ?? "";
  const editable =
    el.isContentEditable === true || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || OWN_ROLES.has(role) || (el.closest?.(EDITABLE) ?? null) !== null;
  const named = editable ? (el.closest?.(`[${FIELD_ATTR}]`) ?? null) : null;
  const field = named?.getAttribute?.(FIELD_ATTR) ?? "";
  return { editable, field, control: CONTROL_TAGS.has(tag) || CONTROL_ROLES.has(role) };
}
