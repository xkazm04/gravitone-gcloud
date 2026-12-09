"use client";

// The inspector's two lists that filter the stage (winner room.js 183-207): the voices - each speaker's lines,
// characters, screens and lines per act, cast or not - and the flags - each with where it is set and read. Pressing a
// row sets the filter: the stage dims every other screen, the ribbon veils them, and `[` `]` walk the matches. The
// speaker in hand has its casting under its own row.
import dynamic from "next/dynamic";
import { Fragment } from "react";

import { Button } from "@gt/ui/components/button/Button.tsx";
import { NARRATOR } from "@gt/domain/game";

import { Casting, RecordUncovered } from "./Casting.tsx";
import { Direct } from "./Direct.tsx";
import { CondChip, EndingBanner, Face, LineRow, Picture, SectionLabel, WayRows } from "./Parts.tsx";
import type { FlagUse } from "./model.ts";
import { useRoom } from "./RoomContext.tsx";
import { fmt, roman } from "./words.ts";
import i from "./inspector.module.css";

// A flag's bounds, how it is shown and whose trust it is load with a flag that has one (spark game-mechanics WP-5).
const FlagRules = dynamic(() => import("./RulesParts.tsx").then((x) => x.FlagRules), { ssr: false });
// The lines most random plays hear, and a receipt per listening stop (tiger S3), load with the Voices lens.
const ReachLines = dynamic(() => import("./ReachLines.tsx").then((x) => x.ReachLines), { ssr: false });

export function Acts({ id }: { readonly id: string }) {
  const { m, dispatch } = useRoom();
  return (
    <div className={i.acts}>
      <Button label="Production page" tone="cyan" size="sm" shortcut={{ mode: "games", verb: "open" }} onPress={() => dispatch({ type: "open", id })} />
      {m.screen.get(id)?.ending === undefined && <Direct words={`three branches from ${id}`} focus={id} />}
    </div>
  );
}

const CastChip = ({ cast }: { readonly cast: "cast" | "not cast" | "catalog" }) => <span className={cast === "cast" ? i.castChip : cast === "catalog" ? i.catalogChip : i.uncastChip}>{cast}</span>;

export function VoicesLens({ id }: { readonly id: string }) {
  const { m, s, dispatch } = useRoom();
  const d = m.view.departments;
  const on = s.filter?.kind === "voice" ? s.filter.id : null;
  // The narrator is heard uncast too, in the catalog's narration voice; only a voice of its own is a casting.
  const told = m.view.game.narrator;
  const narrator = told === undefined ? "catalog" : told.voiceDry === true ? "not cast" : "cast";
  const cast = m.view.speakers.filter((v) => v.cast).length;
  const peak = Math.max(1, ...m.voices.flatMap((v) => v.perAct));
  const here = m.screen.get(id);
  const chosen = on === null ? undefined : m.voices.find((v) => v.id === on);
  return (
    <>
      <SectionLabel variant="panel" text="Voices" count={<span className={i.amber}>{`${cast} of ${m.voices.length} cast`}</span>} />
      <div className={i.sum}>
        <b>{fmt(d.lines)}</b> lines · <b>{fmt(m.voices.reduce((a, v) => a + v.chars, 0))}</b> characters · <b>{fmt(d.takes)}</b> takes
      </div>
      <div className={i.deptActs}>
        <RecordUncovered />
      </div>
      <ReachLines />
      <div>
        {m.voices.map((v) => (
          <Fragment key={v.id}>
            <button type="button" className={i.voice} aria-pressed={on === v.id} onClick={() => dispatch({ type: "filter", filter: { kind: "voice", id: v.id } })}>
              <Face role={v.id} size="voice" />
              <span>
                <span className={i.voiceName}>{v.name}</span>
                <span className={i.voiceMeta}>
                  {fmt(v.lines)} lines · {fmt(v.chars)} chars · {v.screens.length} screens
                </span>
              </span>
              <span className={i.voiceSide}>
                <span className={i.spark} role="img" aria-label={`lines per act: ${v.perAct.join(", ")}`}>
                  {v.perAct.map((n, k) => (
                    <i key={k} style={{ height: `${Math.max(2, (n / peak) * 18).toFixed(1)}px` }} />
                  ))}
                </span>
                <CastChip cast={v.id === NARRATOR ? narrator : v.cast ? "cast" : "not cast"} />
              </span>
            </button>
            {on === v.id && <Casting roleId={v.id} />}
          </Fragment>
        ))}
      </div>
      {chosen?.first !== undefined && (
        <>
          <SectionLabel variant="panel" text={`First line · ${chosen.name}`} />
          <LineRow line={chosen.first.line} size="compact" />
        </>
      )}
      {here !== undefined && (
        <>
          <SectionLabel variant="panel" text={`${id} · ${here.title}`} count={`${here.lines.length} lines`} />
          {here.lines.map((l) => (
            <LineRow key={l.id} line={l} size="compact" />
          ))}
        </>
      )}
      <Acts id={id} />
    </>
  );
}

function Use({ u, text, set }: { readonly u: FlagUse; readonly text: string; readonly set: boolean }) {
  const { m, picture, select } = useRoom();
  const s = m.screen.get(u.screen);
  return (
    <button type="button" className={i.use} onClick={() => select(u.screen, "centre")}>
      <Picture pic={picture(u.screen)} width={320} alt="" className={i.usePic} />
      <span className={i.useText}>
        <span className={i.useId}>
          {u.screen} · act {roman(m.room.get(u.screen)?.act ?? 1)}
        </span>{" "}
        {s?.title ?? ""}
        <br />
        <CondChip text={text} set={set} /> <span className={i.useId}>{u.at}</span>
      </span>
    </button>
  );
}

export function FlagsLens({ id }: { readonly id: string }) {
  const { m, s, dispatch, select } = useRoom();
  const g = m.view.game;
  const on = s.filter?.kind === "flag" ? s.filter.id : null;
  const writes = [...m.flags.values()].reduce((a, f) => a + f.writes.length, 0);
  const gates = [...m.flags.values()].reduce((a, f) => a + f.reads.length, 0);
  const here = m.screen.get(id);
  const use = on === null ? undefined : m.flags.get(on);
  return (
    <>
      <SectionLabel variant="panel" text="Flags" count={`${g.flags.length} · ${writes} writes · ${gates} gates`} />
      {g.flags.map((f) => {
        const u = m.flags.get(f.name);
        return (
          <button key={f.name} type="button" className={i.flag} aria-pressed={on === f.name} onClick={() => dispatch({ type: "filter", filter: { kind: "flag", id: f.name } })}>
            <span>
              <span className={i.flagName}>{f.name}</span>
              <span className={i.flagType}>
                {f.type}
                {f.values !== undefined && ` · ${f.values.join(" | ")}`} · starts {String(f.initial)}
              </span>
              {(f.min ?? f.max ?? f.show ?? f.about) !== undefined && <FlagRules flag={f} />}
            </span>
            <span className={i.flagCount}>
              <b>{u?.writes.length ?? 0}</b> set · <b>{u?.reads.length ?? 0}</b> read
            </span>
          </button>
        );
      })}
      {use !== undefined ? (
        <>
          <SectionLabel variant="panel" text="Set at" count={use.writes.length} />
          {use.writes.map((u, k) => (
            <Use key={k} u={u} text={u.assign === undefined ? "" : m.sets(u.assign)} set />
          ))}
          <SectionLabel variant="panel" text="Read at" count={use.reads.length} />
          {use.reads.map((u, k) => (
            <Use key={k} u={u} text={u.when === undefined ? "" : m.when(u.when)} set={false} />
          ))}
        </>
      ) : (
        here !== undefined && (
          <>
            <SectionLabel variant="panel" text={`${id} · ${here.title}`} />
            {here.ending !== undefined ? <EndingBanner ending={here.ending} compact /> : <WayRows screen={here} size="compact" onGo={(to) => select(to, "centre")} />}
          </>
        )
      )}
    </>
  );
}
