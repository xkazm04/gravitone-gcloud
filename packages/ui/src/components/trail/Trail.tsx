// THE PART'S TRAIL (tiger C1): every write a part's log holds, newest first - an operator's or an
// agent's op, a job's landing, an undo - one row each, with who made it (the ledger's actor glyph
// and colour, EventRow's vocabulary), its job's mode, spend and model as chips, and a gate's cull
// marked as the Board's. A row opens to what it changed in the work's own terms, one change per
// line, before struck and after set; a landing can be compared with the previous landing of the
// same act, and reverted. A Frames landing's changes also come as plate and layer groups, each
// restorable on its own while nothing later moved it (tiger L2).
//
// Not prose: every row is the log's own data. The non-visual channel names what the glyph, the
// strike and the colour say (actor kind, "undone", removed / added).
import type { PartDiff, PartGroup, PartLogLine } from "@gt/domain/partView";

import { SrOnly } from "../a11y/SrOnly.tsx";
import { Button } from "../button/Button.tsx";
import { Chip } from "../chip/Chip.tsx";
import { cx } from "../cx.ts";
import { Ghost } from "../ghost/Ghost.tsx";
import { Glyph } from "../glyph/Glyph.tsx";
import { Tally } from "../tally/Tally.tsx";
import { againstOf, placeOf, revertible, usdOf } from "./trail.ts";
import s from "./Trail.module.css";

export type TrailOpen = { readonly n: number; readonly against?: number; readonly diff: PartDiff | null };

export type TrailProps = {
  readonly label: string;
  readonly lines: readonly PartLogLine[];
  /** The row whose changes are drawn; `diff` null while it is read. */
  readonly open: TrailOpen | null;
  readonly onOpen: (n: number, against?: number) => void;
  readonly onClose: () => void;
  readonly onRevert?: (n: number) => void;
  readonly onRestore?: (n: number, group: string) => void;
  /** A write in flight: the write controls hold. */
  readonly busy?: boolean;
  /** A line's time as the caller's clock draws it. */
  readonly when?: (at: string) => string;
};

const hhmm = (at: string): string => at.slice(11, 16);

function Group({ g, onRestore, busy }: { readonly g: PartGroup; readonly onRestore: (() => void) | undefined; readonly busy: boolean }) {
  const name = g.kind === "plate" ? `plate ${g.unitId}` : g.id.slice(g.id.lastIndexOf(":") + 1);
  if (g.state === "restorable" && onRestore !== undefined) return <Button label={`restore ${name}`} size="sm" tone="amber" disabled={busy} onPress={onRestore} />;
  return <Chip label={name} value={g.state === "moved" ? (g.by ?? "moved") : "restored"} tone={g.state === "moved" ? "rose" : "neutral"} casing="lower" />;
}

function Changes({ open, onRestore, busy }: { readonly open: TrailOpen; readonly onRestore: ((group: string) => void) | undefined; readonly busy: boolean }) {
  const d = open.diff;
  if (d === null) return <Ghost count={2} label="changes" />;
  return (
    <>
      {d.groups !== undefined && d.groups.length > 0 && (
        <ul className={s.groups} aria-label={`groups of #${d.n}`}>
          {d.groups.map((g) => (
            <li key={g.id}>
              <Group g={g} busy={busy} onRestore={onRestore === undefined ? undefined : () => onRestore(g.id)} />
            </li>
          ))}
        </ul>
      )}
      <ul className={s.changes} aria-label={d.against === null ? `changes of #${d.n}` : `#${d.n} against #${d.against}`}>
        {d.changes.map((c) => (
          <li key={placeOf(c)} className={s.change}>
            <span className={s.place}>{placeOf(c)}</span>
            <span className={s.delta}>
              {c.before !== null && (
                <del>
                  <SrOnly text="was " />
                  {c.before}
                </del>
              )}
              <span className={s.arrow} aria-hidden="true">
                →
              </span>
              {c.after === null ? (
                <Chip label="removed" tone="rose" casing="lower" />
              ) : (
                <ins>
                  <SrOnly text="now " />
                  {c.after}
                </ins>
              )}
            </span>
          </li>
        ))}
        {d.more > 0 && (
          <li>
            <Tally value={`+${d.more}`} label="more" />
          </li>
        )}
        {d.changes.length === 0 && (
          <li>
            <Chip label="no change" casing="lower" />
          </li>
        )}
      </ul>
    </>
  );
}

export function Trail({ label, lines, open, onOpen, onClose, onRevert, onRestore, busy = false, when = hhmm }: TrailProps) {
  return (
    <ol className={s.trail} aria-label={label} data-component="Trail">
      {lines.map((l) => {
        const against = againstOf(lines, l);
        const isOpen = open?.n === l.n;
        return (
          <li key={l.n} className={cx(s.line, s[l.actor], l.undone && s.undone)} data-n={l.n}>
            <div className={s.head}>
              <span className={s.n}>#{l.n}</span>
              <Glyph name={l.actor} className={s.glyph} />
              <SrOnly text={l.actor} />
              <span className={s.label}>{l.label}</span>
              {l.undone && <SrOnly text="undone" />}
              <span className={s.by}>{l.by}</span>
              {l.gate && <Chip label="gate" tone="rose" casing="lower" />}
              {l.job !== undefined && <Chip label={l.job.mode} tone={l.job.mode === "live" ? "amber" : "neutral"} value={usdOf(l.job.usd)} casing="lower" />}
              {l.job?.model !== undefined && <Chip label={l.job.model} casing="lower" />}
              <span className={s.at}>{when(l.at)}</span>
              <span className={s.tools}>
                <Button label={isOpen && open.against === undefined ? "close" : "changes"} size="sm" onPress={() => (isOpen && open.against === undefined ? onClose() : onOpen(l.n))} />
                {against !== undefined && <Button label={`vs #${against}`} size="sm" onPress={() => (isOpen && open.against === against ? onClose() : onOpen(l.n, against))} />}
                {onRevert !== undefined && revertible(l) && <Button label="revert" size="sm" tone="rose" disabled={busy} onPress={() => onRevert(l.n)} />}
              </span>
            </div>
            {isOpen && <Changes open={open} busy={busy} onRestore={onRestore === undefined ? undefined : (g) => onRestore(l.n, g)} />}
          </li>
        );
      })}
    </ol>
  );
}
