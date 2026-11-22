"use client";

// THE ARRANGE BOARD'S ARCHIVED VIEW (spark audio-compose-unify WP3b): every track of the kind a Delete hid, newest
// first (lib/sound/trackFacts.ts listArchived - a take and its Suno clip list once, as the take), each with Restore.
// Read when the board's "archived" toggle opens it, and again after each restore; a restore refused keeps its row
// and says why in the store's words.
import { useEffect, useState } from "react";

import type { ArchivedTrack, TrackRef } from "@gt/domain/track";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";

import type { Kind } from "./desk.ts";
import type { TrackDeskActs } from "./trackClient.ts";
import s from "./archived.module.css";

type Props = { readonly kind: Kind; readonly acts: Pick<TrackDeskActs, "archived" | "restoreTrack">; readonly onRestored: () => void };

const key = (r: TrackRef): string => `${r.store}:${r.id}`;

export function Archived({ kind, acts, onRestored }: Props) {
  const [rows, setRows] = useState<readonly ArchivedTrack[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [read, setRead] = useState(0);

  useEffect(() => {
    let live = true;
    void acts.archived({ kind }).then(
      (r) => {
        if (!live) return;
        if (r.ok) {
          setRows(r.value);
          setError(null);
        } else setError(`archived · ${r.error.error}`);
      },
      (e: unknown) => live && setError(`archived · ${e instanceof Error ? e.message : String(e)}`),
    );
    return () => {
      live = false;
    };
  }, [acts, kind, read]);

  const restore = async (t: ArchivedTrack): Promise<void> => {
    if (busy !== null) return;
    setBusy(key(t.ref));
    const r = await acts.restoreTrack({ refs: [t.ref] }).catch((e: unknown) => ({ ok: false as const, error: { error: e instanceof Error ? e.message : String(e) } }));
    setBusy(null);
    if (!r.ok) return setError(`${t.title} · not restored · ${r.error.error}`);
    setError(null);
    setRead((n) => n + 1);
    onRestored();
  };

  return (
    <section className={s.archived} aria-label="archived tracks" data-role="archived">
      {error !== null && <ErrorLine message={error} live />}
      {rows !== null && rows.length === 0 && <Empty label="nothing archived" compact />}
      {rows !== null && rows.length > 0 && (
        <ul className={s.rows}>
          {rows.map((t) => (
            <li key={key(t.ref)} className={s.row}>
              <span className={s.title}>{t.title}</span>
              <time className={s.when} dateTime={t.archivedAt}>
                {t.archivedAt.slice(0, 10)}
              </time>
              <Button label="Restore" size="sm" tone="cyan" pending={busy === key(t.ref)} onPress={() => void restore(t)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
