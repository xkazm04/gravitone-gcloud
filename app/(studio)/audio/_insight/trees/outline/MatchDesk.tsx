"use client";

// THE MATCH DESK - the loose pile beside the outline. A list of the loose tracks (a dot on each
// that has a suggestion); the selected one opens below: its meters (a loose track can be scored
// before it is placed), each suggestion as a one-press accept (a loose peer of the same title, too: accepting
// starts its song), the placer for anywhere else, and
// a new tree with this track as its root. A loose row can also be dragged onto the outline (./useDrop.ts).
import { Button } from "@gt/ui/components/button/Button.tsx";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { cx } from "@gt/ui/components/cx.ts";
import { CapsHeading } from "@gt/ui/components/heading/CapsHeading.tsx";
import { Empty } from "@gt/ui/components/empty/Empty.tsx";
import { PlayMark, playWords } from "@gt/ui/components/audio/AudioPreview.tsx";

import { meanOf } from "../place.ts";
import type { PlacedLoose, PlacedSong, TrackHow, TrackKey } from "../view.ts";
import { Placer } from "./Placer.tsx";
import { dragOf, type DropBind } from "./useDrop.ts";
import { ageWord, durWord } from "./rows.ts";
import { Rating } from "./SongRow.tsx";
import { StepMeter } from "./StepMeter.tsx";
import { HOW_TONE } from "./TrackRow.tsx";
import s from "./outline.module.css";

type How = Exclude<TrackHow, "root">;

export type MatchDeskProps = {
  readonly loose: readonly PlacedLoose[];
  readonly songs: readonly PlacedSong[];
  readonly selected: TrackKey | null;
  readonly playing: string | null;
  readonly loading?: string | null;
  readonly now: number;
  readonly onSelect: (key: TrackKey) => void;
  readonly onPlay: (key: TrackKey, src: string) => void;
  readonly onScore: (key: TrackKey, dim: string, value: number | null) => void;
  readonly onMatch: (key: TrackKey, song: string, parent: TrackKey, how: How) => void;
  readonly onNewTree: (key: TrackKey) => void;
  /** A loose row picked up (its key) or put down (null): the outline turns its rows into targets. */
  readonly onHold: (key: TrackKey | null) => void;
  /** While a placed track is held: the desk takes it back to the loose pile. */
  readonly drop?: DropBind | undefined;
  readonly dropOn?: boolean;
};

function LooseDetail({ l, loose, songs, playing, loading = null, now, onPlay, onScore, onMatch, onNewTree }: Omit<MatchDeskProps, "selected" | "onSelect" | "onHold" | "drop" | "dropOn"> & { readonly l: PlacedLoose }) {
  const t = l.track;
  // A suggested song not stored yet (`derived:<peer>`) is named by its first track: the loose peer.
  const titleOf = (id: string, parent: TrackKey): string => {
    const song = songs.find((x) => x.song.id === id);
    if (song !== undefined) return song.song.title;
    const peer = loose.find((x) => x.key === parent)?.track;
    return peer === undefined ? id : `${peer.title} · ${ageWord(peer.createdAt, now)}`;
  };
  return (
    <section className={s.detail} aria-label={`${t.title} placing`}>
      <div className={s.detailHead}>
        {t.src !== null && (
          <button type="button" className={cx(s.play, playing === t.key && s.playOn)} aria-label={playWords(playing === t.key, loading === t.key, t.title)} aria-busy={loading === t.key || undefined} onClick={() => t.src !== null && onPlay(t.key, t.src)}>
            <PlayMark on={playing === t.key} loading={loading === t.key} className={s.playMark} />
          </button>
        )}
        <span className={s.detailTitle}>{t.title}</span>
        <Rating value={meanOf(t)} small />
      </div>
      <span className={s.meta}>
        {t.provider} · {t.ref.id} · {ageWord(t.createdAt, now)} · {durWord(t.durationS)}
      </span>
      <div className={s.detailMeters}>
        {t.rubric.dims.map((d) => (
          <StepMeter key={d.dim} d={d} title={t.title} active={false} onScore={(dim, v) => onScore(t.key, dim, v)} />
        ))}
      </div>
      {l.suggestions.length > 0 && (
        <>
          <CapsHeading text="suggested" level={4} tally={{ value: l.suggestions.length }} />
          <ul className={s.suggests}>
            {l.suggestions.map((g) => (
              <li key={`${g.song}-${g.how}`} className={s.suggest}>
                <span className={s.suggestSong}>{titleOf(g.song, g.parent)}</span>
                <Chip label={g.how} casing="lower" tone={HOW_TONE[g.how]} />
                <Chip label={g.why} casing="lower" ghost />
                <Button label="accept" size="sm" tone="emerald" onPress={() => onMatch(t.key, g.song, g.parent, g.how)} />
              </li>
            ))}
          </ul>
        </>
      )}
      <CapsHeading text="place under" level={4} />
      <Placer key={t.key} songs={songs} title={t.title} onPlace={(song, parent, how) => onMatch(t.key, song, parent, how)} />
      <Button label="new tree" size="sm" onPress={() => onNewTree(t.key)} />
    </section>
  );
}

export function MatchDesk(p: MatchDeskProps) {
  const sel = p.loose.find((l) => l.key === p.selected) ?? null;
  const suggested = p.loose.filter((l) => l.suggestions.length > 0).length;
  return (
    <aside className={cx(s.desk, p.dropOn === true && s.dropRow)} aria-label="match desk" {...p.drop}>
      <CapsHeading text="loose" tally={{ value: p.loose.length }} />
      <div className={s.deskTallies}>
        <Chip label="suggested" value={suggested} casing="lower" tone="emerald" dot />
        <Chip label="none" value={p.loose.length - suggested} casing="lower" ghost />
      </div>
      {p.loose.length === 0 ? (
        <Empty label="nothing loose" compact />
      ) : (
        <ul className={s.looseList} role="listbox" aria-label="loose tracks">
          {p.loose.map((l) => (
            <li key={l.key} role="option" aria-selected={l.key === p.selected}>
              <button type="button" className={cx(s.looseRow, l.key === p.selected && s.looseOn)} onClick={() => p.onSelect(l.key)} {...dragOf(l.key, p.onHold)}>
                <span className={cx(s.sdot, l.suggestions.length > 0 && s.sdotOn)} aria-hidden="true" />
                <span className={s.looseTitle}>{l.track.title}</span>
                <span className={s.meta}>
                  {l.track.provider} · {ageWord(l.track.createdAt, p.now)}
                </span>
                <Rating value={meanOf(l.track)} small />
              </button>
            </li>
          ))}
        </ul>
      )}
      {sel !== null && <LooseDetail l={sel} loose={p.loose} songs={p.songs} playing={p.playing} loading={p.loading ?? null} now={p.now} onPlay={p.onPlay} onScore={p.onScore} onMatch={p.onMatch} onNewTree={p.onNewTree} />}
    </aside>
  );
}
