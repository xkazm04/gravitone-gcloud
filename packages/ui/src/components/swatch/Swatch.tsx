// A colour as a control (spark games S3, the Look desk): a chip of the colour, its name, its value in plain sight, and
// the system picker laid invisibly over the whole, so a press anywhere opens it. A value with an alpha (#rrggbbaa)
// keeps its alpha through a pick - the picker speaks six digits only. `moved` marks a colour moved off where it
// started (its name turns amber), the same mark a control row carries.
import { cx } from "../cx.ts";
import s from "./Swatch.module.css";

export type SwatchProps = {
  readonly label: string;
  /** #rrggbb or #rrggbbaa. */
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly moved?: boolean;
  /** Whose colour it is, said first in the accessible name ("Brass Ledger subtitle colour #f4e9d0"). */
  readonly of?: string;
};

export function Swatch({ label, value, onChange, moved = false, of }: SwatchProps) {
  const alpha = value.length === 9 ? value.slice(7) : "";
  return (
    <label className={cx(s.swatch, moved && s.moved)}>
      <i className={s.fill} style={{ background: value }} aria-hidden="true" />
      <span className={s.label}>{label}</span>
      <code className={s.hex}>{value}</code>
      <input type="color" className={s.pick} value={value.slice(0, 7)} onChange={(e) => onChange(`${e.currentTarget.value}${alpha}`)} aria-label={`${of === undefined ? "" : `${of} `}${label} colour ${value}`} />
    </label>
  );
}
