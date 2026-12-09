"use client";

// THE INSPECTOR (winner room.js 579-678): beside the stage, the screen in hand read through the department lens -
// Story (the picture, what happens, the departments' state, lines, choices, the screens leading in), Pictures (the
// variants and what they were drawn against), Voices and Flags (the lists that filter the stage), Checks (the
// validator's findings). The voice and flag lists live in ./InspectorLists.tsx.
import dynamic from "next/dynamic";
import { memo, useState } from "react";

import { Arrival, DrawnAgainst, EndingBanner, Face, FromList, LineRow, Picture, SectionLabel, Tag, WayRows } from "./Parts.tsx";
import { StagingLine } from "./StagingLine.tsx";
import { MoreVariants, VariantSlots } from "./Variants.tsx";
import { Acts, FlagsLens, VoicesLens } from "./InspectorLists.tsx";
import { waysHead, waysOf } from "./model.ts";
import { useRoom } from "./RoomContext.tsx";
import { fmt, roman } from "./words.ts";
import i from "./inspector.module.css";

// The state search, its walks and the rules that play them load with the Checks department.
const StateSearch = dynamic(() => import("./StateSearch.tsx").then((x) => x.StateSearch), { ssr: false });
const JoinNotes = dynamic(() => import("./JoinNotes.tsx").then((x) => x.JoinNotes), { ssr: false });
// A check's two outcomes and a live screen's facts load with a screen that has one (spark game-mechanics WP-5).
const ScreenRules = dynamic(() => import("./RulesParts.tsx").then((x) => x.ScreenRules), { ssr: false });

function Pic({ id, wide }: { readonly id: string; readonly wide: boolean }) {
  const { m, dispatch, picture } = useRoom();
  const s = m.screen.get(id);
  const rs = m.room.get(id);
  if (s === undefined || rs === undefined) return null;
  return (
    <button type="button" className={i.pic} onClick={() => dispatch({ type: "open", id })} aria-label={`Production page of ${id}`}>
      <Picture pic={picture(id)} width={wide ? 1280 : 640} alt={s.title} note />
      <span className={i.picTags}>
        <Tag>{id}</Tag>
        <Tag>{`act ${roman(rs.act)}`}</Tag>
        {s.ending !== undefined && <Tag kind={s.ending.kind}>{`${s.ending.kind} ending`}</Tag>}
      </span>
    </button>
  );
}

function HeadBlock({ id }: { readonly id: string }) {
  const { m } = useRoom();
  const s = m.screen.get(id);
  if (s === undefined) return null;
  return (
    <div className={i.head}>
      <div className={i.ids}>
        <b>{id}</b>
        <span>act {roman(m.room.get(id)?.act ?? 1)}</span>
        <span>{m.locationName(s.locationId)}</span>
        <span>
          beat {(m.beat.get(id) ?? 0) + 1}/{m.maxBeat + 1}
        </span>
      </div>
      <h2 className={i.title}>{s.title}</h2>
    </div>
  );
}

function DeptGrid({ id }: { readonly id: string }) {
  const { m } = useRoom();
  const s = m.screen.get(id);
  const rs = m.room.get(id);
  if (s === undefined || rs === undefined) return null;
  const speakers = [...new Set(s.lines.map((l) => l.roleId))];
  const cast = speakers.filter((r) => m.view.speakers.find((v) => v.id === r)?.cast === true).length;
  const cells: readonly (readonly [string, string, "ok" | "wait" | "block"])[] = [
    ["Script", `${s.lines.length} lines`, "ok"],
    ["Picture", `${rs.variants.length} of 3`, rs.variants.length > 0 ? "ok" : "block"],
    ["Voices", `${cast} of ${speakers.length}`, cast === speakers.length ? "ok" : "wait"],
    ["Takes", `${rs.voiced} of ${s.lines.length}`, rs.voiced === s.lines.length ? "ok" : "block"],
  ];
  return (
    <div className={i.grid}>
      {cells.map(([k, v, tone]) => (
        <div key={k} className={i.cell} data-tone={tone}>
          <div className={i.cellKey}>{k}</div>
          <div className={i.cellVal}>{v}</div>
        </div>
      ))}
    </div>
  );
}

function Story({ id }: { readonly id: string }) {
  const { m, select } = useRoom();
  const [open, setOpen] = useState<string | null>(null);
  const s = m.screen.get(id);
  if (s === undefined) return null;
  const more = open === id;
  return (
    <>
      <Pic id={id} wide={false} />
      <HeadBlock id={id} />
      <p className={i.happens} data-open={more ? "" : undefined}>
        {s.happens}
      </p>
      <button type="button" className={i.more} onClick={() => setOpen(more ? null : id)}>
        {more ? "less" : "more"}
      </button>
      <Arrival screen={s} />
      <StagingLine id={id} />
      <SectionLabel variant="panel" text="Production" />
      <DeptGrid id={id} />
      <SectionLabel variant="panel" text="Lines" count={s.lines.length} />
      {s.lines.map((l) => (
        <LineRow key={l.id} line={l} size="compact" />
      ))}
      <SectionLabel variant="panel" {...waysHead(s)} />
      {s.ending !== undefined ? <EndingBanner ending={s.ending} compact /> : <WayRows screen={s} size="compact" onGo={(to) => select(to, "centre")} />}
      {(s.live !== undefined || s.choices.some((c) => c.check !== undefined)) && <ScreenRules screen={s} />}
      <SectionLabel variant="panel" text="Reached from" count={m.inbound.get(id)?.length || undefined} />
      <FromList id={id} size="compact" onGo={(to) => select(to, "centre")} />
      <Acts id={id} />
    </>
  );
}

function Pictures({ id }: { readonly id: string }) {
  const { m } = useRoom();
  const s = m.screen.get(id);
  const d = m.view.departments;
  if (s === undefined) return null;
  return (
    <>
      <SectionLabel variant="panel" text="Pictures" count={`${fmt(d.drawn)} drawn · ${fmt(d.variants)} of ${fmt(d.screens * 3)} variants`} />
      <Pic id={id} wide />
      <HeadBlock id={id} />
      <SectionLabel variant="panel" text="Variants" count={`${m.room.get(id)?.variants.length ?? 0} of 3`} />
      <VariantSlots id={id} />
      <MoreVariants id={id} />
      <SectionLabel variant="panel" text="Drawn against" count={1 + Math.min(2, s.roleIds.length)} />
      <DrawnAgainst id={id} />
      <SectionLabel variant="panel" text="On screen" count={s.roleIds.length} />
      <div className={i.onScreen}>
        {s.roleIds.map((r) => (
          <span key={r} className={i.who}>
            <Face role={r} size="card" />
            {m.roleName(r)}
          </span>
        ))}
      </div>
      <Acts id={id} />
    </>
  );
}

function Checks({ id }: { readonly id: string }) {
  const { m } = useRoom();
  const v = m.view;
  const d = v.departments;
  const s = m.screen.get(id);
  const ends = d.endings.bad + d.endings.good + d.endings.neutral;
  const splits = v.game.screens.filter((x) => x.choices.length > 1).length;
  const merges = v.game.screens.filter((x) => (m.inbound.get(x.id)?.length ?? 0) > 1).length;
  const gated = v.game.screens.reduce((a, x) => a + waysOf(x).filter((c) => c.when !== undefined).length, 0);
  const writes = [...m.flags.values()].reduce((a, f) => a + f.writes.length, 0);
  const here = v.findings.filter((f) => f.screenId === id);
  return (
    <>
      <SectionLabel variant="panel" text="Checks" />
      <div className={i.big} data-found={v.findings.length > 0 ? "" : undefined}>
        <b>{v.findings.length}</b>
        <span>findings</span>
      </div>
      {v.findings.slice(0, 12).map((f, k) => (
        <p key={`${f.kind}:${f.screenId ?? ""}:${f.at ?? ""}:${k}`} className={i.finding}>
          {f.message}
        </p>
      ))}
      <StateSearch />
      <JoinNotes id={id} />
      <SectionLabel variant="panel" text="Structure" />
      <div className={i.sum}>
        <b>{fmt(d.screens)}</b> screens · <b>{fmt(d.choices)}</b> choices
        <br />
        <b>{splits}</b> screens split · <b>{d.screens - ends - splits}</b> run on one choice
        <br />
        <b>{merges}</b> screens reached from two or more
        <br />
        <b>{gated}</b> gated ways on · <b>{writes}</b> flag writes
        <br />
        <b>{ends}</b> endings · longest path <b>{v.longest}</b>
      </div>
      <SectionLabel variant="panel" text={`${id} · ${s?.title ?? ""}`} count={here.length} />
      {here.length === 0 ? <p className={i.clear}>no findings on {id}</p> : here.map((f, k) => <p key={k} className={i.finding}>{f.message}</p>)}
      <DeptGrid id={id} />
      <Acts id={id} />
    </>
  );
}

export const Inspector = memo(function Inspector() {
  const { m, s } = useRoom();
  const id = m.screen.has(s.sel) ? s.sel : m.start;
  return (
    <aside className={i.insp} data-role="inspector" aria-label="Inspector" key={`${s.lens}:${id}`}>
      {s.lens === "story" && <Story id={id} />}
      {s.lens === "pictures" && <Pictures id={id} />}
      {s.lens === "voices" && <VoicesLens id={id} />}
      {s.lens === "flags" && <FlagsLens id={id} />}
      {s.lens === "checks" && <Checks id={id} />}
    </aside>
  );
});

