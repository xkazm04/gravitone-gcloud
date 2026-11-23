"use client";

// THE ROOM'S SMALL SHAPES, each drawn once (spark games S2 WP5; Q0's duplicate list): a face, a picture or its
// honest absence, a tag on a picture, a condition chip, a section label, a line, a choice, the screens leading in,
// the variant slots, what a picture was drawn against, an ending banner. The inspector and the production page draw
// the same line, choice and reached-from rows at two sizes (the winner wrote each twice: `.line`/`.script-line`,
// `.choice`/`.pg-choice`, `.from`/`.pg-from`).
import type { ReactNode } from "react";

import { PlateMissing, Plate } from "@gt/ui/components/desk/Plate.tsx";
import { NARRATOR, type Choice, type Ending, type Line } from "@gt/domain/game";

import { pictureUrl, type RoomPicture } from "../../_port/types.ts";
import { useRoom } from "./RoomContext.tsx";
import { roman, setText, whenText } from "./words.ts";
import p from "./parts.module.css";

export type FaceSize = "card" | "line" | "cast" | "script" | "voice";

/** A role's face, cropped from its sheet: the head of the sheet's middle figure. The narrator, and a role with no
 *  sheet, read as the name's first letter. */
export function Face({ role, size }: { readonly role: string; readonly size: FaceSize }) {
  const { m, sheet } = useRoom();
  const name = m.roleName(role);
  const src = role === NARRATOR ? undefined : pictureUrl(sheet(role), 320);
  if (src === undefined) {
    return (
      <span className={p.face} data-size={size} data-letter="" role="img" aria-label={name}>
        {name.charAt(0).toUpperCase()}
      </span>
    );
  }
  return <span className={p.face} data-size={size} role="img" aria-label={name} style={{ ["--face" as string]: `url("${src}")` }} />;
}

/** A picture, or the hatch that says it is not here: drawn on another device (`elsewhere`), or not drawn yet. */
export function Picture({ pic, width, alt, className, note = false, lazy = true }: { readonly pic: RoomPicture | undefined; readonly width?: 320 | 640 | 1280; readonly alt: string; readonly className?: string; readonly note?: boolean; readonly lazy?: boolean }) {
  const { elsewhere } = useRoom();
  if (pic?.url !== undefined) return <Plate src={pic.url} alt={alt} className={className} lazy={lazy} {...(width === undefined ? {} : { width })} />;
  const words = pic === undefined ? "not drawn" : elsewhere;
  return (
    <span className={`${p.absent} ${className ?? ""}`} data-drawn={pic === undefined ? undefined : ""}>
      <PlateMissing label={`${alt}, ${words}`} className={p.hatch} />
      {note && <span className={p.where}>{words}</span>}
    </span>
  );
}

export type TagKind = "plain" | "fork" | "gate" | "merge" | "bad" | "good" | "neutral" | "write" | "read";

export function Tag({ kind = "plain", children, lit = false }: { readonly kind?: TagKind; readonly children: ReactNode; readonly lit?: boolean }) {
  return (
    <span className={p.tag} data-kind={kind} data-lit={lit ? "" : undefined}>
      {kind === "fork" && <Glyph d="M6 4v6a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v2M6 10v10" />}
      {kind === "merge" && <Glyph d="M6 4v4a6 6 0 0 0 6 6 6 6 0 0 0 6-6V4M12 14v6" />}
      {kind === "gate" && <Glyph d="M5 10h14v10H5zM8 10V7a4 4 0 0 1 8 0v3" />}
      {children}
    </span>
  );
}

const Glyph = ({ d }: { readonly d: string }) => (
  <svg className={p.glyph} viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);

/** A choice's gate (`if latch_trusted = true`, dashed) or one of its writes (`hale_suspicion +1`, solid). */
export const CondChip = ({ text, set = false }: { readonly text: string; readonly set?: boolean }) => (
  <span className={p.cond} data-set={set ? "" : undefined}>
    {text}
  </span>
);

/** A mono caps label over a section, with its count; `page` draws the production page's, with a rule after it. */
export function SectionLabel({ text, count, variant }: { readonly text: string; readonly count?: ReactNode; readonly variant: "page" | "panel" }) {
  return (
    <h3 className={variant === "page" ? p.pageSec : p.panelSec} data-role={variant === "page" ? "page-section" : undefined}>
      {text}
      {count !== undefined && <span className={p.count}>{count}</span>}
    </h3>
  );
}

/** One line of the script: the speaker's face, name and direction, the words, and on the page its take slot. */
export function LineRow({ line, size }: { readonly line: Line; readonly size: "compact" | "script" }) {
  const { m } = useRoom();
  const narr = line.roleId === NARRATOR;
  if (size === "compact") {
    return (
      <div className={p.line}>
        <Face role={line.roleId} size="line" />
        <div>
          <div className={p.speaker}>
            {m.roleName(line.roleId)}
            {line.direction !== undefined && <span className={p.dir}>{line.direction}</span>}
          </div>
          <div className={p.lineText}>{line.text}</div>
        </div>
      </div>
    );
  }
  const takes = line.takes.length;
  return (
    <div className={p.script} data-role="script-line">
      <Face role={line.roleId} size="script" />
      <div>
        <div className={p.scriptSpeaker}>
          <span className={p.lineId}>{line.id}</span>
          {m.roleName(line.roleId)}
          {line.direction !== undefined && <span className={p.scriptDir}>({line.direction})</span>}
        </div>
        <div className={p.scriptText} data-part="text" data-narrator={narr ? "" : undefined}>
          {line.text}
        </div>
      </div>
      <div className={p.take}>
        <div className={p.wave} data-has={takes > 0 ? "" : undefined}>
          {takes === 0 ? "no take" : `${takes} ${takes === 1 ? "take" : "takes"}`}
        </div>
        <div className={p.takeActs}>
          <button type="button" disabled aria-label={`record ${line.id}, planned`}>
            record
          </button>
          <button type="button" disabled aria-label={`regenerate ${line.id}, planned`}>
            regen
          </button>
        </div>
      </div>
    </div>
  );
}

/** One choice: its number, words, gate and writes, where it leads, and the picture there. */
export function ChoiceRow({ choice, index, size, onGo }: { readonly choice: Choice; readonly index: number; readonly size: "compact" | "page"; readonly onGo: (id: string) => void }) {
  const { m, picture } = useRoom();
  const to = m.screen.get(choice.to);
  const toAct = m.room.get(choice.to)?.act;
  const conds = (choice.when !== undefined || (choice.sets?.length ?? 0) > 0) && (
    <span className={p.conds}>
      {choice.when !== undefined && <CondChip text={whenText(choice.when)} />}
      {(choice.sets ?? []).map((a) => (
        <CondChip key={`${a.flag}${a.op}`} text={size === "page" ? `sets ${setText(a)}` : setText(a)} set />
      ))}
    </span>
  );
  return (
    <button
      type="button"
      className={size === "page" ? p.choicePage : p.choice}
      data-role={size === "page" ? "choice-row" : undefined}
      data-gated={choice.when !== undefined ? "" : undefined}
      onClick={() => onGo(choice.to)}
    >
      <span className={p.choiceNo}>{index + 1}</span>
      <span className={p.choiceBody}>
        <span className={p.choiceLabel}>{choice.label}</span>
        {size === "page" && conds}
        <span className={p.choiceTo}>
          → <b>{choice.to}</b> {to?.title ?? ""}
          {size === "page" && toAct !== undefined && ` · act ${roman(toAct)}`}
          {size === "page" && to?.ending !== undefined && (
            <span className={p.endWord} data-kind={to.ending.kind}>
              {" "}
              · {to.ending.kind} ending
            </span>
          )}
        </span>
        {size === "compact" && conds}
      </span>
      <Picture pic={picture(choice.to)} width={320} alt="" className={p.choicePic} />
    </button>
  );
}

/** The screens with a choice into this one, each with the choice's words; the start says so. */
export function FromList({ id, size, onGo }: { readonly id: string; readonly size: "compact" | "page"; readonly onGo: (id: string) => void }) {
  const { m, picture } = useRoom();
  const ins = m.inbound.get(id) ?? [];
  if (ins.length === 0) return <span className={p.startMark}>{size === "page" ? "start of the game" : "start"}</span>;
  const rows = size === "compact" ? ins.filter((e, i) => ins.findIndex((x) => x.from === e.from) === i) : ins;
  return (
    <div className={size === "page" ? p.fromPage : p.from}>
      {rows.map((e) => {
        const s = m.screen.get(e.from);
        return (
          <button key={`${e.from}:${e.index}`} type="button" onClick={() => onGo(e.from)} aria-label={`${e.from} ${s?.title ?? ""}`}>
            <Picture pic={picture(e.from)} width={320} alt="" className={p.fromPic} />
            {size === "compact" ? (
              e.from
            ) : (
              <span>
                <span className={p.fromTitle}>
                  <span className={p.fromId}>{e.from}</span> {s?.title ?? ""}
                </span>
                <span className={p.fromWords}>
                  “{e.choice.label}”{e.choice.when !== undefined && ` · ${whenText(e.choice.when)}`}
                </span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The three picture variants a screen holds: the drawn ones (the picked one ringed), the rest planned. */
export function VariantSlots({ id }: { readonly id: string }) {
  const { m } = useRoom();
  const rs = m.room.get(id);
  const drawn = rs?.variants ?? [];
  const shown = rs?.picture?.variantId;
  return (
    <div className={p.slots}>
      {[0, 1, 2].map((i) => {
        const v = drawn[i];
        if (v === undefined) {
          return (
            <div key={i} className={p.slot} data-planned="">
              <span className={p.planned}>variant {i + 1} · planned</span>
            </div>
          );
        }
        const on = v.id === shown;
        return (
          <div key={v.id} className={p.slot} data-picked={on ? "" : undefined}>
            <Picture pic={v.picture} width={320} alt={`variant ${i + 1}`} />
            {on && <span className={p.pickedMark}>picked</span>}
          </div>
        );
      })}
    </div>
  );
}

/** What the shown picture was drawn against: the location's plate and the foreground roles' sheets. */
export function DrawnAgainst({ id }: { readonly id: string }) {
  const { m, plate, sheet } = useRoom();
  const s = m.screen.get(id);
  if (s === undefined) return null;
  const refs = m.room.get(id)?.picture === undefined ? null : (m.room.get(id)?.variants.find((v) => v.id === m.room.get(id)?.picture?.variantId)?.refs ?? null);
  const roles = refs === null ? s.roleIds.slice(0, 2) : refs.filter((r) => r.startsWith("sheet:")).map((r) => r.slice(6));
  const loc = refs === null ? s.locationId : (refs.find((r) => r.startsWith("plate:"))?.slice(6) ?? s.locationId);
  return (
    <div className={p.refs}>
      <figure className={p.ref}>
        <Picture pic={plate(loc)} width={320} alt={`plate, ${m.locationName(loc)}`} />
        <figcaption>plate · {m.locationName(loc)}</figcaption>
      </figure>
      {roles.map((r) => (
        <figure key={r} className={p.ref}>
          <Picture pic={sheet(r)} width={320} alt={`sheet, ${m.roleName(r)}`} />
          <figcaption>sheet · {m.roleName(r)}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export const EndingBanner = ({ ending, compact = false }: { readonly ending: Ending; readonly compact?: boolean }) => (
  <div className={p.banner} data-kind={ending.kind} data-compact={compact ? "" : undefined}>
    <span className={p.endChip} data-kind={ending.kind}>
      {compact ? `${ending.kind} ending` : ending.kind}
    </span>
    <b>{ending.name}</b>
  </div>
);
