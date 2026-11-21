"use client";

// A KEPT SONG'S RECORD (spark song-genre-and-mp3) - what right-click > Details opens on a song lot, at whatever zoom draws
// it: the song as the Suno store holds it (title by its Suno link, house and release genre, tags, model, length, day,
// the style verbatim, the brief, the lyrics, the take once one is filed), and its two edits. The genres are written
// through the canvas port's `songGenre`; a save that changes the house genre refreshes the page, whose canvas re-mounts
// on the moved lanes (../../page.tsx songLanesKey). A local mp3 path is copied, measured and filed as the song's take by
// `songAttach`; the sidecar's sentence comes back verbatim when it cannot.
//
// The frame is the street's overlay (../production/Overlay.tsx): a dialog on the @gt/ui layer stack, Esc and the close
// control dismiss it, Tab is held inside, focus returns to the opener.

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { GENRES } from "@gt/domain/release";
import { Button } from "@gt/ui/components/button/Button.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Field, Select } from "@gt/ui/components/field/Field.tsx";

import type { CanvasSong } from "../../_port/contract.ts";
import { Overlay } from "../production/Overlay.tsx";
import o from "../production/overlay.module.css";
import { houseGenres, mss, songDay } from "../scene/songs.ts";
import type { CanvasStore } from "../store.ts";
import { Chip } from "../ui/kit.tsx";
import sd from "./songDetail.module.css";

const NEW = "\u0000new";
const NONE = "";

type Props = { readonly st: CanvasStore; readonly song: CanvasSong; readonly onClose: () => void };

export function SongDetail({ st, song, onClose }: Props) {
  const router = useRouter();
  const headId = useId();
  const [rec, setRec] = useState<CanvasSong>(song);
  const inUse = houseGenres([...(st.view.songs ?? []), rec]);
  const [pick, setPick] = useState<string>(rec.genre ?? (inUse[0] ?? NEW));
  const [fresh, setFresh] = useState("");
  const [rel, setRel] = useState<string>(rec.releaseGenre !== undefined && (GENRES as readonly string[]).includes(rec.releaseGenre) ? rec.releaseGenre : NONE);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [path, setPath] = useState("");
  const [attaching, setAttaching] = useState(false);
  const [attachErr, setAttachErr] = useState<string | null>(null);

  const genre = pick === NEW ? fresh.trim() : pick;
  const genreOk = genre.length >= 1 && genre.length <= 40;
  const canSave = genreOk && rel !== NONE && !saving;

  const save = async (): Promise<void> => {
    if (!canSave) return;
    setSaving(true);
    setSaveErr(null);
    setSaved(false);
    const got = await st.port.songGenre({ clipId: rec.clipId, genre, releaseGenre: rel });
    setSaving(false);
    if (!got.ok) return setSaveErr(got.error.error);
    const moved = got.value.song.genre !== rec.genre;
    setRec(got.value.song);
    setSaved(true);
    if (moved) router.refresh();
  };

  const attach = async (): Promise<void> => {
    const p = path.trim();
    if (p === "" || attaching) return;
    setAttaching(true);
    setAttachErr(null);
    const got = await st.port.songAttach({ clipId: rec.clipId, path: p });
    setAttaching(false);
    if (!got.ok) return setAttachErr(got.error.error);
    setRec(got.value.song);
    setPath("");
  };

  const genreOpts = [...inUse.map((g) => ({ value: g, label: g })), { value: NEW, label: "New genre" }];
  const relOpts = [{ value: NONE, label: "no release genre" }, ...GENRES.map((g) => ({ value: g as string, label: g as string }))];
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

          <div className={sd.edit} role="group" aria-label={`genres of ${rec.title}`}>
            <Select label="House genre" options={genreOpts} value={pick} onChange={setPick} />
            {pick === NEW && <Field label="New house genre" value={fresh} onChange={setFresh} maxLength={40} placeholder="synthwave" />}
            <Select label="Release genre" options={relOpts} value={rel} onChange={setRel} />
            <Button label="Save" tone="violet" disabled={!canSave && !saving} pending={saving} onPress={() => void save()} />
            {saved && saveErr === null && <Chip tone="emerald">saved</Chip>}
          </div>
          {saveErr !== null && <ErrorLine message={saveErr} live />}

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
