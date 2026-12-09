"use client";

// THE EDIT AS IF KEPT (tiger C4): what the draft would change, played on a copy of the game as written now - the validator's
// findings and the state search's endings, stuck screens, never-open choices and unreached screens, before and after, and what
// is new in each in the work's own words (a finding's message verbatim). Keep waits for this.
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { Ghost } from "@gt/ui/components/ghost/Ghost.tsx";

import type { AsIf, Side } from "../../../../../lib/games/ways.ts";
import k from "./ways.module.css";

export type Checked = { readonly status: "idle" } | { readonly status: "pending" } | { readonly status: "done"; readonly a: AsIf } | { readonly status: "error"; readonly message: string };

/** Which way is better: fewer of everything but endings. */
const ROWS: readonly { readonly key: keyof Side & ("findings" | "endings" | "stuck" | "neverOffered" | "unreached"); readonly label: string; readonly more: "better" | "worse" }[] = [
  { key: "endings", label: "endings", more: "better" },
  { key: "stuck", label: "stuck", more: "worse" },
  { key: "neverOffered", label: "never open", more: "worse" },
  { key: "unreached", label: "unreached", more: "worse" },
  { key: "findings", label: "findings", more: "worse" },
];

function Delta({ a, row }: { readonly a: AsIf; readonly row: (typeof ROWS)[number] }) {
  const b = a.before[row.key];
  const n = a.after[row.key];
  const tone = n === b ? "neutral" : (n > b) === (row.more === "better") ? "emerald" : "rose";
  return <Chip label={row.label} value={n === b ? String(n) : `${b} → ${n}`} tone={tone} name={`${row.label}: ${b} before, ${n} after`} />;
}

function Named({ label, ids }: { readonly label: string; readonly ids: readonly string[] }) {
  return ids.length === 0 ? null : (
    <li className={k.newly}>
      <span className={k.newlyName}>{label}</span> {ids.slice(0, 12).join(" · ")}
      {ids.length > 12 && ` +${ids.length - 12}`}
    </li>
  );
}

export function WaysCheck({ c }: { readonly c: Checked }) {
  if (c.status === "idle") return null;
  if (c.status === "pending") return <Ghost count={1} label="as if kept" />;
  if (c.status === "error") return <ErrorLine message={c.message} live />;
  const a = c.a;
  return (
    <section className={k.check} aria-label="as if kept" data-role="as-if">
      <div className={k.deltas}>
        {ROWS.map((r) => (
          <Delta key={r.key} a={a} row={r} />
        ))}
        {!a.after.complete && <Chip label="search incomplete" tone="amber" />}
        {a.made !== undefined && <Chip label="new" value={a.made} tone="cyan" />}
      </div>
      <ul className={k.newlyList}>
        <Named label="stuck" ids={a.stuck} />
        <Named label="never open" ids={a.neverOffered} />
        <Named label="unreached" ids={a.unreached} />
        <Named label="ending lost" ids={a.endingsLost} />
        <Named label="ending won" ids={a.endingsWon} />
        {a.added.map((f, i) => (
          <li key={i} className={k.finding}>
            {f.message}
          </li>
        ))}
      </ul>
    </section>
  );
}
