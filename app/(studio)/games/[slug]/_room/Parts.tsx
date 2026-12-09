"use client";

// THE ROOM'S SMALL SHAPES, each drawn once (spark games S2 WP5; Q0's duplicate list): a face, a picture or its
// honest absence, a tag on a picture, a condition chip, a section label, a line, a choice, the screens leading in,
// what a picture was drawn against, an ending banner (the variant slots are ./Variants.tsx, the page's script line
// ./ScriptLine.tsx). The inspector and the production page draw
// the same line, choice and reached-from rows at two sizes (the winner wrote each twice: `.line`/`.script-line`,
// `.choice`/`.pg-choice`, `.from`/`.pg-from`).
import dynamic from "next/dynamic";
import type { ReactNode } from "react";

import { PlateMissing, Plate } from "@gt/ui/components/desk/Plate.tsx";
import { NARRATOR, type Choice, type Ending, type Line, type Screen } from "@gt/domain/game";

import { pictureUrl, type RoomPicture } from "../../_port/types.ts";
import { waysOf, type Way } from "./model.ts";
import { useRoom } from "./RoomContext.tsx";
import { roman, ROUTE_WORD } from "./words.ts";
import p from "./parts.module.css";

// What the search read of a choice loads with the first row that draws one (tiger C3).
const ChoiceWeights = dynamic(() => import("./ChoiceWeights.tsx").then((x) => x.ChoiceWeights), { ssr: false });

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

/** A gate ("only if Latch is trusted", dashed) or a write ("sets: the fire is set", solid). */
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

/** One line of the script, compact (the inspector's): the speaker's face, name and direction, and the words. The
 *  production page's line, with its takes and acts, is ./ScriptLine.tsx. */
export function LineRow({ line }: { readonly line: Line; readonly size: "compact" }) {
  const { m } = useRoom();
  return (
    <div className={p.line}>
      <Face role={line.roleId} size="line" />
      <div>
        <div className={p.speaker}>
          {m.roleName(line.roleId)}
          {line.direction !== undefined && <span className={p.dir}>{line.direction}</span>}
        </div>
        <div className={p.lineText}>{line.text}</div>
        <LineGate line={line} />
      </div>
    </div>
  );
}

/** When a line is spoken; nothing for one that always is. */
export function LineGate({ line }: { readonly line: Line }) {
  const { m } = useRoom();
  return line.when === undefined ? null : (
    <span className={p.conds}>
      <CondChip text={m.when(line.when)} />
    </span>
  );
}

/** What a screen writes as the player arrives; nothing for one that writes nothing. */
export function Arrival({ screen }: { readonly screen: Screen }) {
  const { m } = useRoom();
  return screen.sets === undefined || screen.sets.length === 0 ? null : (
    <span className={p.conds} data-role="arrival-sets">
      {screen.sets.map((a, k) => (
        <CondChip key={k} text={`on arrival: ${m.sets(a)}`} set />
      ))}
    </span>
  );
}

/** A screen's ways on, choices first and then its routes, as the player tries them. */
export function WayRows({ screen, size, onGo }: { readonly screen: Screen; readonly size: "compact" | "page"; readonly onGo: (id: string) => void }) {
  return waysOf(screen).map((w, k) => <ChoiceRow key={`${k}:${w.id}`} way={w} at={screen.id} index={k} size={size} onGo={onGo} {...(screen.timer?.choiceId === w.id && w.label !== undefined ? { after: screen.timer.seconds } : {})} />);
}

/** What else holds a choice: taken once, taken by the clock, hidden or explained while it is closed. */
function holds(w: Way & Partial<Choice>, after: number | undefined): readonly string[] {
  return [...(w.once === true ? ["once"] : []), ...(after === undefined ? [] : [`by itself after ${after} s`]), ...(w.closed === "hide" ? ["hidden until then"] : []), ...(w.closedNote === undefined ? [] : [`locked: “${w.closedNote}”`])];
}

/** One way on: its number (a route has none: nobody picks it), words, gate and writes, where it leads, and the picture. */
export function ChoiceRow({ way: choice, at, index, size, onGo, after }: { readonly way: Way & Partial<Choice>; readonly at?: string; readonly after?: number; readonly index: number; readonly size: "compact" | "page"; readonly onGo: (id: string) => void }) {
  const { m, picture } = useRoom();
  const to = m.screen.get(choice.to);
  const toAct = m.room.get(choice.to)?.act;
  const held = holds(choice, after);
  const conds = (choice.when !== undefined || held.length > 0 || (choice.sets?.length ?? 0) > 0) && (
    <span className={p.conds}>
      {choice.when !== undefined && <CondChip text={m.when(choice.when)} />}
      {held.map((t) => (
        <CondChip key={t} text={t} />
      ))}
      {(choice.sets ?? []).map((a, k) => (
        <CondChip key={k} text={`sets: ${m.sets(a)}`} set />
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
      <span className={p.choiceNo} data-route={choice.label === undefined ? "" : undefined}>{choice.label === undefined ? "→" : index + 1}</span>
      <span className={p.choiceBody}>
        <span className={p.choiceLabel}>{choice.label ?? ROUTE_WORD}</span>
        {at !== undefined && choice.label !== undefined && <ChoiceWeights screenId={at} choiceId={choice.id} />}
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

/** The screens with a way into this one, each with the choice's words; the start says so. */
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
                  {e.way.label === undefined ? ROUTE_WORD : `“${e.way.label}”`}
                  {e.way.when !== undefined && ` · ${m.when(e.way.when)}`}
                </span>
              </span>
            )}
          </button>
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
