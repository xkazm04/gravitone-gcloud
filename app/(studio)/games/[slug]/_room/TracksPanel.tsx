"use client";

// THE GAME'S SOUND (spark game-engine WP-E over WP-C's acts): the tracks it carries, each to be heard and dropped, and the takes the
// owner kept on the audio desk, each to be heard and added as music or as a sound. A refusal - still played, not kept any
// more, carried already - is the store's own sentence. Nothing is generated here.
import { useEffect, useState } from "react";

import { EarButton } from "@gt/ui/components/audio/EarButton.tsx";
import { useEar } from "@gt/ui/components/audio/useEar.ts";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";
import { GAME_MAX } from "@gt/domain/game";
import type { TrackKind } from "@gt/domain/gameStaging";

import type { KeptTake } from "../_actions/staging.ts";
import { takeUrl } from "./acts.ts";
import { SectionLabel } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import ak from "./ask.module.css";
import k from "./staging.module.css";

/** The kept takes drawn at once: an audio desk holds hundreds, and the find narrows them. */
const SHOWN = 40;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export function TracksPanel() {
  const { m, acts, refresh, locked } = useRoom();
  const ear = useEar();
  const g = m.view.game;
  const slug = g.slug;
  const [kept, setKept] = useState<readonly KeptTake[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [q, setQ] = useState("");
  useEffect(() => {
    let live = true;
    acts.keptTakes({ slug }).then(
      (r) => live && (r.ok ? setKept(r.value) : setError(r.error.error)),
      (e: unknown) => live && setError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      live = false;
    };
  }, [acts, slug]);
  const run = async (act: () => Promise<{ readonly ok: true } | { readonly ok: false; readonly error: { readonly error: string } }>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    const r = await act();
    setBusy(false);
    if (r.ok) refresh();
    else setError(r.error.error);
  };
  const tracks = g.tracks ?? [];
  const found = (kept ?? []).filter((t) => t.name.toLowerCase().includes(q.trim().toLowerCase()));
  const add = (t: KeptTake, kind: TrackKind) => {
    const has = tracks.some((x) => x.takeId === t.id && x.kind === kind);
    const word = kind === "music" ? "music" : "sound";
    return has ? (
      <Chip label={word} tone="emerald" casing="lower" name={`${t.name} is in the game as ${word}`} />
    ) : (
      <button type="button" className={ak.small} disabled={locked !== undefined || busy} aria-label={`add ${t.name} as ${word}`} onClick={() => void run(() => acts.addTrack({ slug, takeId: t.id, kind, name: t.name.slice(0, GAME_MAX.title) }))}>
        + {word}
      </button>
    );
  };
  const ears = (href: string, name: string) => <EarButton state={ear.stateOf(href)} name={name} onPress={() => ear.toggle(href)} />;
  return (
    <div className={k.tracks} data-role="tracks-panel">
      {error !== undefined && <ErrorLine message={error} live />}
      {ear.failed !== null && <ErrorLine message={ear.failed} live />}
      <SectionLabel variant="panel" text="In the game" count={tracks.length} />
      {tracks.map((t) => (
        <div key={t.id} className={k.track} data-role="track">
          {ears(takeUrl(t.blobSha), t.name)}
          <span className={k.trackName}>{t.name}</span>
          <span className={k.quiet}>{clock(t.seconds)}</span>
          <Chip label={t.kind === "music" ? "music" : "sound"} casing="lower" />
          <button type="button" className={ak.small} disabled={locked !== undefined || busy} aria-label={`drop ${t.name}`} onClick={() => void run(() => acts.dropTrack({ slug, trackId: t.id }))}>
            drop
          </button>
        </div>
      ))}
      {tracks.length === 0 && <Empty label="no track yet" compact />}
      <SectionLabel variant="panel" text="Kept takes" count={kept === undefined ? undefined : found.length} />
      {(kept?.length ?? 0) > SHOWN && <Field label="find a kept take" placeholder="find" value={q} onChange={setQ} />}
      {found.slice(0, SHOWN).map((t) => (
        <div key={t.id} className={k.track} data-role="kept-take">
          {t.url === undefined ? <span /> : ears(t.url, t.name)}
          <span className={k.trackName}>{t.name}</span>
          <span className={k.quiet}>{t.seconds === undefined ? "" : clock(t.seconds)}</span>
          {add(t, "music")}
          {add(t, "sfx")}
        </div>
      ))}
      {found.length > SHOWN && <span className={k.quiet}>+{found.length - SHOWN}</span>}
      {kept?.length === 0 && <Empty label="no kept take on the audio desk" compact />}
    </div>
  );
}
