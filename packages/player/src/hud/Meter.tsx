import type { Meter } from "./counters.ts";

// ONE SHOWN FLAG, DRAWN (spark game-mechanics WP-2): lamps lit of lamps in all, a figure, or a word. Its name is the meter's
// whole reading, so a screen reader hears "Hale's suspicion: 2 of 5" and never a row of dots.

export function MeterMark({ m }: { readonly m: Meter }) {
  if (m.as === "lamps" && m.of > 0)
    return (
      <span className="lamps" role="img" aria-label={m.name}>
        {Array.from({ length: m.of }, (_, i) => (
          <i key={i} data-on={i < m.lit ? "" : undefined} />
        ))}
      </span>
    );
  return (
    <b role="img" aria-label={m.name}>
      {m.value}
    </b>
  );
}
