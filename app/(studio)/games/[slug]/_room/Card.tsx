"use client";

// A SCREEN ON THE STAGE - a slate (winner room.js 384-434, room.css 196-260): its picture with tags (an ending, a
// gate, a fork, a merge, the validator's findings), its id and title, the first line when the beat has room, and a
// production row whose parts the department lens chooses: faces and a pip per line (story, voices), the variants and
// the place (pictures), the flags its choices touch (flags), what the checks say (checks). The first click takes the
// screen in hand; a second opens its production page.
import { memo } from "react";

import { NARRATOR } from "@gt/domain/game";

import type { Box } from "./geometry.ts";
import { flagsOf, speakersOf } from "./model.ts";
import { Face, Picture, Tag } from "./Parts.tsx";
import { useRoom } from "./RoomContext.tsx";
import { roman, setText, whenText } from "./words.ts";
import c from "./card.module.css";

export type CardProps = {
  readonly id: string;
  readonly box: Box;
  readonly sel: boolean;
  readonly near: boolean;
  readonly dim: boolean;
  /** The flag the filter names, lit and moved first among the card's flag tags. */
  readonly flag: string | null;
  readonly onHover: (id: string | null) => void;
};

export const Card = memo(function Card({ id, box, sel, near, dim, flag, onHover }: CardProps) {
  const { m, dispatch, select, picture } = useRoom();
  const s = m.screen.get(id);
  const rs = m.room.get(id);
  if (s === undefined || rs === undefined) return null;
  const speakers = speakersOf(s);
  const first = s.lines[0];
  const ins = m.inbound.get(id)?.length ?? 0;
  const flags = [...flagsOf(s)].sort((a, b) => (a.flag === flag ? -1 : b.flag === flag ? 1 : 0));
  const tagOf = (f: (typeof flags)[number]): string => (f.cond !== undefined ? whenText(f.cond) : f.assign !== undefined ? setText(f.assign) : f.flag);
  const lines = s.lines.length;
  return (
    <button
      type="button"
      className={c.card}
      data-role="screen-card"
      data-id={id}
      data-tier={box.tier}
      data-ending={s.ending?.kind}
      data-near={near ? "" : undefined}
      data-dim={dim ? "" : undefined}
      aria-current={sel ? "true" : undefined}
      aria-label={`${id} ${s.title}, act ${roman(rs.act)}, ${m.locationName(s.locationId)}, ${lines} lines, ${s.choices.length} choices${s.ending === undefined ? "" : `, ${s.ending.kind} ending`}${rs.findings > 0 ? `, ${rs.findings} findings` : ""}`}
      style={{ transform: `translate(${box.x.toFixed(1)}px,${box.y.toFixed(1)}px)`, width: box.w, height: box.h }}
      onClick={() => (sel ? dispatch({ type: "open", id }) : select(id, "reveal"))}
      onDoubleClick={() => dispatch({ type: "open", id })}
      onMouseEnter={() => onHover(id)}
      onMouseLeave={() => onHover(null)}
    >
      <div className={c.pic} style={{ height: box.ph }}>
        <Picture pic={picture(id)} width={box.w > 200 ? 640 : 320} alt="" />
        <div className={c.tags}>
          {rs.findings > 0 && <Tag kind="bad">{`${rs.findings} found`}</Tag>}
          {s.ending !== undefined && <Tag kind={s.ending.kind}>{`${s.ending.kind} end`}</Tag>}
          {s.choices.some((x) => x.when !== undefined) && <Tag kind="gate">if</Tag>}
          {s.choices.length > 1 && <Tag kind="fork">{s.choices.length}</Tag>}
          {ins > 1 && <Tag kind="merge">{ins}</Tag>}
        </div>
        <div className={c.over}>
          <div className={c.overTitle}>{s.title}</div>
        </div>
      </div>
      <div className={c.cap}>
        <div className={c.id}>{id}</div>
        <div className={c.title} data-part="title">
          {s.title}
        </div>
      </div>
      {first !== undefined && (
        <div className={c.first} data-part="first-line">
          <span className={c.speaker}>{m.roleName(first.roleId)}</span>
          <span className={c.quote} data-narrator={first.roleId === NARRATOR ? "" : undefined}>
            {first.text}
          </span>
        </div>
      )}
      <div className={c.dept}>
        <span className={c.faces}>
          {speakers.slice(0, 4).map((r) => (
            <Face key={r} role={r} size="card" />
          ))}
        </span>
        <span className={c.pips} role="img" aria-label={`${lines} lines, ${rs.voiced} with a take`}>
          {s.lines.map((l, i) => (
            <i key={l.id} data-on={i < rs.voiced ? "" : undefined} />
          ))}
        </span>
        <span className={c.vars} role="img" aria-label={`${rs.variants.length} of 3 picture variants`}>
          {[0, 1, 2].map((i) => (
            <i key={i} data-on={i < rs.variants.length ? "" : undefined} />
          ))}
        </span>
        <span className={c.loc}>{m.locationName(s.locationId)}</span>
        <span className={c.flags}>
          {flags.length === 0 ? (
            <span className={c.id}>no flags</span>
          ) : (
            <>
              <Tag kind={flags[0]?.way === "read" ? "read" : "write"} lit={flags[0]?.flag === flag}>
                {flags[0] === undefined ? "" : tagOf(flags[0])}
              </Tag>
              {flags.length > 1 && <span className={c.more}>+{flags.length - 1}</span>}
            </>
          )}
        </span>
        <span className={c.checks} data-found={rs.findings > 0 ? "" : undefined}>
          <i />
          {rs.findings > 0 ? `${rs.findings} found` : "reachable"}
        </span>
      </div>
    </button>
  );
});
