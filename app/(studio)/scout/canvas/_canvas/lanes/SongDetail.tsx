"use client";

// A KEPT SONG'S RECORD (spark song-genre-and-mp3) - what right-click > Details opens on a song lot, at whatever zoom draws
// it: the song as the Suno store holds it (title by its Suno link, house and release genre, tags, model, length, day,
// the style verbatim, the brief, the lyrics, the take once one is filed), Edit, and the mp3 attach. A local mp3 path is
// copied, measured and filed as the song's take by `songAttach`; the sidecar's sentence comes back verbatim when it
// cannot.
//
// Edit is the studio's one track editor (spark audio-compose-unify WP3b: @gt/ui track-editor, opened through the
// canvas menu's useTrackManage - ../ui/Menu.tsx), which replaced the two genre selects that lived here; the record is
// the menu's, so a save shows here at once. The attach stays canvas-side: it is a song waiting at Mastering's act,
// not a fact of a track.
//
// The frame is the street's overlay (../production/Overlay.tsx): a dialog on the @gt/ui layer stack, Esc and the close
// control dismiss it, Tab is held inside, focus returns to the opener.

import { useId, useState } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field } from "@gt/ui/components/field/Field.tsx";

import type { CanvasSong } from "../../_port/contract.ts";
import { Overlay } from "../production/Overlay.tsx";
import o from "../production/overlay.module.css";
import { mss, songDay } from "../scene/songs.ts";
import type { CanvasStore } from "../store.ts";
import { Chip } from "../ui/kit.tsx";
import sd from "./songDetail.module.css";

type Props = {
  readonly st: CanvasStore;
  readonly song: CanvasSong;
  /** The record as an attach answered it. */
  readonly onSong: (s: CanvasSong) => void;
  readonly onEdit: () => void;
  readonly onClose: () => void;
};

export function SongDetail({ st, song: rec, onSong, onEdit, onClose }: Props) {
  const headId = useId();
  const [path, setPath] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [attachErr, setAttachErr] = useState<string | null>(null);

  const attach = async (): Promise<void> => {
    const p = path.trim();
    if (p === "" || attaching) return;
    setAttaching(true);
    setAttachErr(null);
    const got = await st.port.songAttach({ clipId: rec.clipId, path: p });
    setAttaching(false);
    if (!got.ok) return setAttachErr(got.error.error);
    onSong(got.value.song);
    setPath("");
  };

  const facts = (
    <span className={o.facts}>
      <Chip tone="amber">Mastering</Chip>
      {rec.durationS !== null && <span>{mss(rec.durationS)}</span>}
      <span>{rec.model}</span>
    </span>
  );

  return (
    <Overlay headId={headId} title={<a href={rec.url} target="_blank" rel="noreferrer">{rec.title}</a>} facts={facts} onClose={onClose} role="song-detail">
      <div className={`${o.body} ${o.wordsOnly}`}>
        <div className={o.aside}>
          <dl className={`${o.facts2} ${sd.dl}`}>
            <dt className={o.k}>house genre</dt>
            <dd>{rec.genre ?? <Chip tone="faint">none</Chip>}</dd>
            <dt className={o.k}>release genre</dt>
            <dd>{rec.releaseGenre ?? <Chip tone="faint">none</Chip>}</dd>
            {rec.tags !== undefined && rec.tags.length > 0 && (
              <>
                <dt className={o.k}>tags</dt>
                <dd className={o.axes}>
                  {rec.tags.map((t) => (
                    <Chip key={t} tone="faint">
                      {t}
                    </Chip>
                  ))}
                </dd>
              </>
            )}
            <dt className={o.k}>model</dt>
            <dd>{rec.model}</dd>
            <dt className={o.k}>duration</dt>
            <dd>{rec.durationS === null ? <Chip tone="faint">unknown</Chip> : mss(rec.durationS)}</dd>
            <dt className={o.k}>created</dt>
            <dd>{songDay(rec)}</dd>
            <dt className={o.k}>style</dt>
            <dd>
              <q className={`${o.prompt} ${sd.scroll}`} tabIndex={0} aria-label={`style of ${rec.title}`}>
                {rec.style}
              </q>
            </dd>
            {rec.brief !== undefined && (
              <>
                <dt className={o.k}>brief</dt>
                <dd>
                  <q className={o.prompt}>{rec.brief}</q>
                </dd>
              </>
            )}
            {rec.lyrics !== undefined && (
              <>
                <dt className={o.k}>lyrics</dt>
                <dd>
                  <q className={`${o.prompt} ${sd.scroll}`} tabIndex={0} aria-label={`lyrics of ${rec.title}`}>
                    {rec.lyrics}
                  </q>
                </dd>
              </>
            )}
            <dt className={o.k}>take</dt>
            <dd data-role="song-take">{rec.takeId === null ? <Chip tone="faint">none</Chip> : <Chip tone="emerald">{rec.takeId}</Chip>}</dd>
          </dl>

          <div className={sd.edit}>
            <Button label="Edit" tone="violet" onPress={onEdit} />
          </div>

          {rec.takeId === null && (
            <div className={sd.edit} role="group" aria-label={`mp3 of ${rec.title}`}>
              <span className={sd.path}>
                <Field label="Local audio file path" value={path} onChange={setPath} maxLength={1024} placeholder="C:\music\song.mp3" disabled={attaching} />
              </span>
              <Button label="Attach" tone="cyan" disabled={path.trim() === "" && !attaching} pending={attaching} onPress={() => void attach()} />
            </div>
          )}
          {attachErr !== null && <ErrorLine message={attachErr} live />}
        </div>
      </div>
    </Overlay>
  );
}
