"use client";

// ONE LINE OF THE SCRIPT ON THE PRODUCTION PAGE (spark games S2 WP6a; the winner's `.script-line`, room.css 384-398):
// the speaker's face, name and direction, the words, and the take slot - every take with its play mark, the one that
// plays, a take whose line was edited since it was billed marked stale; record (no take yet) or regenerate, receipt
// first (./Ask.tsx); the job voicing it while it runs. The words and the direction edit in place: the edit is checked
// against the game as this page read it (a game moved on since is a conflict, in the store's words), and the takes
// stay, read stale until a new one is recorded.
import { useState } from "react";

import { EarButton } from "@gt/ui/components/audio/EarButton.tsx";
import type { Ear } from "@gt/ui/components/audio/useEar.ts";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field, TextArea } from "@gt/ui/components/field/Field.tsx";
import { NARRATOR, type Line } from "@gt/domain/game";
import { playedTake } from "@gt/domain/gameRoom";

import { takeUrl } from "./acts.ts";
import { AskPress, AskReceipt, gameAskOf, useAsk } from "./Ask.tsx";
import { lineJobOf } from "./jobs.ts";
import { JobMark } from "./JobMark.tsx";
import { Face, LineGate } from "./Parts.tsx";
import { PoseOf } from "./StagingLine.tsx";
import { useLive, useRoom } from "./RoomContext.tsx";
import k from "./ask.module.css";
import p from "./parts.module.css";

export function Editor({ screenId, line, onDone }: { readonly screenId: string; readonly line: Line; readonly onDone: () => void }) {
  const { m, acts, refresh } = useRoom();
  const [text, setText] = useState(line.text);
  const [dir, setDir] = useState(line.direction ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const save = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const r = await acts.editLine({ slug: m.view.game.slug, screenId, lineId: line.id, ...(text.trim() === line.text ? {} : { text }), ...(dir.trim() === (line.direction ?? "") ? {} : { direction: dir }), expectUpdatedAt: m.view.game.updatedAt });
    setBusy(false);
    if (!r.ok) return setError(r.error.error);
    refresh();
    onDone();
  };
  const same = text.trim() === line.text && dir.trim() === (line.direction ?? "");
  return (
    <div className={k.editor} data-role="line-editor">
      <TextArea label={`Words of ${line.id}`} value={text} onChange={setText} rows={3} maxLength={2000} skin={k.area} />
      <Field label={`Direction of ${line.id}`} value={dir} onChange={setDir} placeholder="direction" maxLength={80} skin={k.dirField} />
      <span className={k.acts}>
        <Button label="save" size="sm" tone="cyan" solid pending={busy} disabled={same || text.trim() === ""} onPress={() => void save()} />
        <Button label="cancel" size="sm" onPress={onDone} />
      </span>
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}

function Takes({ screenId, line, ear }: { readonly screenId: string; readonly line: Line; readonly ear: Ear }) {
  const { m, acts, refresh, locked } = useRoom();
  const live = useLive();
  const [error, setError] = useState<string | undefined>(undefined);
  const playing = playedTake(line)?.id;
  const choose = async (takeId: string): Promise<void> => {
    setError(undefined);
    const r = await acts.setActiveTake({ slug: m.view.game.slug, screenId, lineId: line.id, takeId });
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  return (
    <div className={k.takes}>
      {line.takes.map((t, i) => {
        const on = t.id === playing;
        const stale = live.stale.includes(`${screenId}/${line.id}/${t.id}`);
        const href = takeUrl(t.blobSha);
        return (
          <div key={t.id} className={k.takeRow} data-active={on ? "" : undefined} data-role="take-row">
            <EarButton state={ear.stateOf(href)} name={`take ${i + 1} of ${line.id}`} onPress={() => ear.toggle(href)} />
            <span className={k.takeId}>take {i + 1}</span>
            {on ? <Chip label="plays" tone="emerald" casing="lower" /> : <button type="button" className={k.small} disabled={locked !== undefined} onClick={() => void choose(t.id)} aria-label={`play take ${i + 1} of ${line.id} in the game`}>use</button>}
            {stale && <Chip label="stale" tone="amber" casing="lower" name={`take ${i + 1} was billed for other words`} />}
          </div>
        );
      })}
      {ear.failed !== null && <ErrorLine message={ear.failed} />}
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}

export function ScriptLine({ screenId, line, ear }: { readonly screenId: string; readonly line: Line; readonly ear: Ear }) {
  const { m, acts, locked } = useRoom();
  const live = useLive();
  const [editing, setEditing] = useState(false);
  const narr = line.roleId === NARRATOR;
  const takes = line.takes.length;
  const job = lineJobOf(live.jobs, screenId, line.id);
  const ask = useAsk(gameAskOf(acts, () => acts.askLine({ slug: m.view.game.slug, screenId, lineId: line.id })));
  const verb = takes === 0 ? "record" : "regen";
  return (
    <div className={p.script} data-role="script-line">
      <Face role={line.roleId} size="script" />
      <div>
        <div className={p.scriptSpeaker}>
          <span className={p.lineId}>{line.id}</span>
          {m.roleName(line.roleId)}
          {line.direction !== undefined && <span className={p.scriptDir}>({line.direction})</span>}
        </div>
        {!narr && <PoseOf line={line} />}
        {editing ? (
          <Editor screenId={screenId} line={line} onDone={() => setEditing(false)} />
        ) : (
          <div className={p.scriptText} data-part="text" data-narrator={narr ? "" : undefined}>
            {line.text}
          </div>
        )}
        <LineGate line={line} />
      </div>
      <div className={p.take}>
        <div className={p.wave} data-has={takes > 0 ? "" : undefined}>
          {takes === 0 ? "no take" : `${takes} ${takes === 1 ? "take" : "takes"}`}
        </div>
        {takes > 0 && <Takes screenId={screenId} line={line} ear={ear} />}
        <div className={p.takeActs}>
          {!editing && (
            <button type="button" disabled={locked !== undefined} onClick={() => setEditing(true)} aria-label={`edit ${line.id}`}>
              edit
            </button>
          )}
        </div>
        {(job === undefined || job.state === "failed") && <AskPress label={verb} state={ask} />}
        <JobMark job={job} />
      </div>
      <AskReceipt label={`${verb} ${line.id}`} state={ask} className={k.wide} />
    </div>
  );
}
