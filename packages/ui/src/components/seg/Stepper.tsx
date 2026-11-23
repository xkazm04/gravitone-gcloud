// A value turned one place at a time (spark games S3, the Look desk's controls): ‹ value ›, the previous and the next
// either side of the value in plain sight. Beside `Seg` because it is Seg's other half: Seg shows every option at
// once, a Stepper shows the one in force and turns through the rest - the shape for an ordered set too long for a
// row (a face out of twelve, a screen out of three hundred). `sm` fills its cell at chip height (a control row);
// `md` is a pill at Seg's height that sizes to its value (a walker in a toolbar). The value is the caller's: the
// stepper only asks for the previous or the next, so wrapping, clamping and skipping stay with the caller. It takes
// its own keys (`data-keyown`, ../../keymap/target.ts): a page's arrow rows do not fire while focus is on it.
import type { CSSProperties, ReactNode } from "react";

import { cx } from "../cx.ts";
import s from "./Stepper.module.css";

export type StepperProps = {
  /** What is being turned: the group's name, and the buttons' ("names: previous"). */
  readonly label: string;
  /** The value in force, as drawn. */
  readonly children: ReactNode;
  /** The value as heard, when the drawn one is not plain text. */
  readonly valueText?: string;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly size?: "sm" | "md";
  /** A family to draw the value in (a typeface turned through, drawn in itself). */
  readonly family?: string;
};

export function Stepper({ label, children, valueText, onPrev, onNext, size = "sm", family }: StepperProps) {
  const face: CSSProperties | undefined = family === undefined ? undefined : { fontFamily: family };
  return (
    <div className={cx(s.stepper, size === "md" && s.md)} role="group" data-keyown="" aria-label={valueText === undefined ? label : `${label}: ${valueText}`}>
      <button type="button" className={s.turn} onClick={onPrev} aria-label={`${label}: previous`}>
        ‹
      </button>
      <output className={s.value} style={face}>
        {children}
      </output>
      <button type="button" className={s.turn} onClick={onNext} aria-label={`${label}: next`}>
        ›
      </button>
    </div>
  );
}
