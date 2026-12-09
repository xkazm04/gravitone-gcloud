"use client";

// THE ROW IN HAND, AS THE OWNER CHANGES IT (tiger C4): a way's words, target, condition, writes, once and lock; a line's condition;
// a new way or line filled in. Every control writes the draft (./waysForm.ts); nothing is kept from here.
import type { ReactNode } from "react";

import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";
import { Toggle } from "@gt/ui/components/toggle/Toggle.tsx";
import { GAME_MAX, NARRATOR, type Game, type Screen } from "@gt/domain/game";
import { whenWords } from "@gt/domain/gameWords";

import { useRoom } from "./RoomContext.tsx";
import { SetsPicker, WhenPicker } from "./WhenPicker.tsx";
import type { Form, Hand, LineForm, WayForm } from "./waysForm.ts";
import k from "./ways.module.css";

function Labelled({ name, held, children }: { readonly name: string; readonly held?: boolean; readonly children: ReactNode }) {
  return (
    <div className={k.field}>
      <span className={k.fieldName}>
        {name}
        {held === true && <Chip label="owner's" tone="cyan" casing="lower" />}
      </span>
      <div className={k.fieldBody}>{children}</div>
    </div>
  );
}

/** The game's screens as a target list: id and title. */
const targets = (g: Game) => g.screens.map((s) => ({ value: s.id, label: `${s.id} ${s.title}` }));

function WayFields({ g, f, set, held, deeper }: { readonly g: Game; readonly f: WayForm; readonly set: (f: WayForm) => void; readonly held: (field: string) => boolean; readonly deeper?: string }) {
  return (
    <>
      <Labelled name="words" held={held("label")}>
        <Field label="the way's words" value={f.label} maxLength={GAME_MAX.choice} onChange={(label) => set({ ...f, label })} />
      </Labelled>
      <Labelled name="leads to" held={held("to")}>
        <Select label="leads to" value={f.to} options={targets(g)} onChange={(to) => set({ ...f, to })} />
      </Labelled>
      <Labelled name="open" held={held("when")}>
        <WhenPicker flags={g.flags} value={f.when} label="open when" onChange={(when) => set({ ...f, when })} {...(deeper === undefined ? {} : { words: deeper })} />
      </Labelled>
      <Labelled name="writes" held={held("sets")}>
        <SetsPicker flags={g.flags} value={f.sets} label="writes" onChange={(sets) => set({ ...f, sets })} />
      </Labelled>
      <Labelled name="once" held={held("once")}>
        <Toggle label="once" on={f.once} onToggle={(once) => set({ ...f, once })} />
      </Labelled>
      <Labelled name="while closed" held={held("closed") || held("closedNote")}>
        <Select label="while closed" value={f.closed} options={[{ value: "lock", label: "shown locked" }, { value: "hide", label: "hidden" }]} onChange={(closed) => set({ ...f, closed })} />
        <Field label="lock note" placeholder="lock note" value={f.closedNote} maxLength={GAME_MAX.closedNote} onChange={(closedNote) => set({ ...f, closedNote })} />
      </Labelled>
    </>
  );
}

function LineFields({ g, f, set, isNew, held, deeper }: { readonly g: Game; readonly f: LineForm; readonly set: (f: LineForm) => void; readonly isNew: boolean; readonly held: (field: string) => boolean; readonly deeper?: string }) {
  const { m } = useRoom();
  const speakers = [NARRATOR, ...g.roles.map((r) => r.id)].map((id) => ({ value: id, label: m.roleName(id) }));
  return (
    <>
      {isNew ? (
        <>
          <Labelled name="speaker">
            <Select label="speaker" value={f.roleId} options={speakers} onChange={(roleId) => set({ ...f, roleId })} />
          </Labelled>
          <Labelled name="words">
            <Field label="the line's words" value={f.text} maxLength={GAME_MAX.line} onChange={(text) => set({ ...f, text })} />
          </Labelled>
          <Labelled name="direction">
            <Field label="direction" value={f.direction} maxLength={GAME_MAX.direction} onChange={(direction) => set({ ...f, direction })} />
          </Labelled>
        </>
      ) : (
        <p className={k.lineHeld}>
          <b>{m.roleName(f.roleId)}</b>
          {f.direction !== "" && <span className={k.dir}>{f.direction}</span>} {f.text}
          {held("text") && <Chip label="owner's words" tone="cyan" casing="lower" />}
        </p>
      )}
      <Labelled name="spoken" held={held("when")}>
        <WhenPicker flags={g.flags} value={f.when} label="spoken when" onChange={(when) => set({ ...f, when })} {...(deeper === undefined ? {} : { words: deeper })} />
      </Labelled>
    </>
  );
}

/** The editor of the row in hand. `marks` are the owner's pen keys on it. */
export function WayEditor({ screen, hand, form, onForm, marks }: { readonly screen: Screen; readonly hand: Hand; readonly form: Form; readonly onForm: (f: Form) => void; readonly marks: readonly string[] }) {
  const { m } = useRoom();
  const g = m.view.game;
  const held = (field: string): boolean => marks.some((x) => x.endsWith(`/${field}`));
  const was = hand.kind === "way" ? screen.choices.find((c) => c.id === hand.id)?.when : hand.kind === "line" ? screen.lines.find((l) => l.id === hand.id)?.when : undefined;
  const deeper = form.f.when === null && was !== undefined ? whenWords(g, was) : undefined;
  return (
    <div className={k.editor} data-role="way-editor">
      {form.kind === "way" ? (
        <WayFields g={g} f={form.f} set={(f) => onForm({ kind: "way", f })} held={held} {...(deeper === undefined ? {} : { deeper })} />
      ) : (
        <LineFields g={g} f={form.f} set={(f) => onForm({ kind: "line", f })} isNew={hand.kind === "newLine"} held={held} {...(deeper === undefined ? {} : { deeper })} />
      )}
    </div>
  );
}
