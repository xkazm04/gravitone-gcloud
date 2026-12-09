"use client";

// HER HEART ON THE DESK (spark dating-sim WP-E): the courted role's card heart - what she wants, what she values and dislikes
// (one per line), and her secrets, each with the condition that reveals it as the room reads conditions. The words are edited
// here and written whole by one press (../_actions/heart.ts roleHeartAction); a secret's condition is the agent's to write
// and is carried as it is. A role with no heart is given one by writing its wants.
import { useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field, Select, TextArea } from "@gt/ui/components/field/Field.tsx";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";
import type { LiveFact, Role } from "@gt/domain/game";
import { HEART_MAX, type RoleHeart } from "@gt/domain/gameHeart";

import { CondChip, Face } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import h from "./heart.module.css";
import k from "./rules.module.css";

const lines = (s: string): readonly string[] =>
  s
    .split("\n")
    .map((x) => x.trim().slice(0, HEART_MAX.item))
    .filter((x) => x !== "")
    .slice(0, HEART_MAX.items);

type Draft = { readonly wants: string; readonly values: string; readonly dislikes: string; readonly secrets: readonly LiveFact[] };
const draftOf = (r: RoleHeart | undefined): Draft => ({ wants: r?.wants ?? "", values: (r?.values ?? []).join("\n"), dislikes: (r?.dislikes ?? []).join("\n"), secrets: r?.secrets ?? [] });

/** One write of a role's heart; the error in the store's words. */
function useWrite(roleId: string): { readonly busy: boolean; readonly error?: string; readonly write: (heart: RoleHeart | null) => Promise<boolean> } {
  const { m, acts, refresh } = useRoom();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const write = async (heart: RoleHeart | null): Promise<boolean> => {
    const act = acts.heart?.roleHeart;
    if (act === undefined || busy) return false;
    setBusy(true);
    setError(undefined);
    const sent = heart === null ? null : { wants: heart.wants, values: [...heart.values], dislikes: [...heart.dislikes], secrets: heart.secrets.map((x) => ({ ...x })) };
    const r = await act({ slug: m.view.game.slug, roleId, heart: sent, expectUpdatedAt: m.view.game.updatedAt }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    setBusy(false);
    if (!r.ok) {
      setError(r.error.error);
      return false;
    }
    refresh();
    return true;
  };
  return { busy, write, ...(error === undefined ? {} : { error }) };
}

export function HeartCard({ role }: { readonly role: Role }) {
  const { m, acts, locked } = useRoom();
  const [d, setD] = useState<Draft>(() => draftOf(role.heart));
  const { busy, error, write } = useWrite(role.id);
  const held = draftOf(role.heart);
  const dirty = JSON.stringify(d) !== JSON.stringify(held);
  const off = acts.heart === undefined || locked !== undefined;
  const save = (): void => void write({ wants: d.wants.trim(), values: lines(d.values), dislikes: lines(d.dislikes), secrets: d.secrets.filter((s) => s.text.trim() !== "") });
  const secret = (i: number, text: string): void => setD((x) => ({ ...x, secrets: x.secrets.map((s, j) => (j === i ? { ...s, text } : s)) }));
  return (
    <section className={h.card} data-role="heart-card" aria-label={`${role.name}: heart`}>
      <span className={h.who}>
        <Face role={role.id} size="voice" />
        <b>{role.name}</b>
        <Tally value={role.heart?.secrets.length ?? 0} label={role.heart?.secrets.length === 1 ? "secret" : "secrets"} />
      </span>
      <label className={h.field}>
        <span className={h.key}>wants</span>
        <TextArea label={`${role.name}: wants`} value={d.wants} maxLength={HEART_MAX.wants} rows={2} disabled={off} onChange={(wants) => setD((x) => ({ ...x, wants }))} />
      </label>
      <label className={h.field}>
        <span className={h.key}>values · {lines(d.values).length}/{HEART_MAX.items}</span>
        <TextArea label={`${role.name}: values, one per line`} value={d.values} rows={3} disabled={off} onChange={(values) => setD((x) => ({ ...x, values }))} />
      </label>
      <label className={h.field}>
        <span className={h.key}>dislikes · {lines(d.dislikes).length}/{HEART_MAX.items}</span>
        <TextArea label={`${role.name}: dislikes, one per line`} value={d.dislikes} rows={3} disabled={off} onChange={(dislikes) => setD((x) => ({ ...x, dislikes }))} />
      </label>
      {d.secrets.length > 0 && <span className={h.key}>secrets</span>}
      <ul className={h.list}>
        {d.secrets.map((s, i) => (
          <li key={i} className={h.secret}>
            <Field label={`${role.name}: secret ${i + 1}`} value={s.text} maxLength={400} disabled={off} onChange={(x) => secret(i, x)} />
            <span className={h.row}>
              {s.secret === true && <span className={k.secret}>secret</span>}
              {s.revealWhen !== undefined && <CondChip text={m.when(s.revealWhen)} />}
            </span>
          </li>
        ))}
      </ul>
      {error !== undefined && <ErrorLine message={error} live />}
      <div className={h.foot}>
        <Button label="save heart" size="sm" tone="cyan" pending={busy} disabled={off || !dirty || d.wants.trim() === ""} onPress={save} />
        {dirty && <Button label="revert" size="sm" disabled={busy} onPress={() => setD(held)} />}
      </div>
    </section>
  );
}

/** The roles with no heart, and the press that gives one a heart from its wants. */
export function GiveHeart({ roles }: { readonly roles: readonly Role[] }) {
  const { acts, locked } = useRoom();
  const [roleId, setRoleId] = useState(roles[0]?.id ?? "");
  const [wants, setWants] = useState("");
  const { busy, error, write } = useWrite(roleId);
  if (roles.length === 0) return null;
  const off = acts.heart === undefined || locked !== undefined;
  return (
    <div className={h.card} data-role="give-heart">
      <div className={h.row}>
        <Select label="role" value={roleId} options={roles.map((r) => ({ value: r.id, label: r.name }))} onChange={setRoleId} />
        <Field label="wants" value={wants} maxLength={HEART_MAX.wants} disabled={off} onChange={setWants} />
        <Button label="give a heart" size="sm" tone="cyan" pending={busy} disabled={off || wants.trim() === "" || roleId === ""} onPress={() => void write({ wants: wants.trim(), values: [], dislikes: [], secrets: [] }).then((done) => done && setWants(""))} />
      </div>
      {error !== undefined && <ErrorLine message={error} live />}
    </div>
  );
}
