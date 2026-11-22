"use client";

// THE CREDENTIALS LANE under the Cut monitor (tiger L1): the cut's three derived answers as chips
// and a tally, then one cell per segment at its place on the clock - the maker's mark, the cards
// its figures cite (tinted by their standing now) and a dry mark. Every number is the server's
// (lib/cut/credentials.ts); nothing here counts. An unrecorded maker draws as `?`, never as made
// by nobody, and the synthetic chip says so beside it.

import type { CredentialSegment, CredentialsView, MakerKind } from "@gt/domain/partView";
import { Chip } from "@gt/ui/components/chip/Chip.tsx";
import type { Tone } from "@gt/ui/components/chip/tone.ts";
import { cx } from "@gt/ui/components/cx.ts";
import { Tally } from "@gt/ui/components/tally/Tally.tsx";

import s from "./CutCredentials.module.css";

/** The maker's mark and its spoken name. */
const MAKER: Readonly<Record<MakerKind, { readonly mark: string; readonly name: string }>> = {
  vendor: { mark: "AI", name: "vendor model" },
  dry: { mark: "DRY", name: "dry stand-in" },
  local: { mark: "CODE", name: "drawn by code" },
  unrecorded: { mark: "?", name: "maker unrecorded" },
  none: { mark: "—", name: "nothing" },
};

const STANDING_TONE: Readonly<Record<string, Tone>> = { sound: "emerald", low: "amber", out: "rose", unmeasured: "neutral", unsourced: "rose" };

const pct = (x: number, total: number): string => `${total <= 0 ? 0 : (x / total) * 100}%`;

function spoken(g: CredentialSegment): string {
  const made = [MAKER[g.maker.kind].name, g.maker.model].filter((x) => x !== undefined).join(" ");
  const cards = g.assertions.map((a) => `${a.card ?? "unsourced"} ${a.standing}`).join(", ");
  return `${g.label}: ${made}${cards === "" ? "" : `; ${cards}`}${g.actions.length === 0 ? "" : `; ${g.actions.map((a) => `${a.act} ${a.packet}`).join(", ")}`}`;
}

function Cell({ g, totalS }: { readonly g: CredentialSegment; readonly totalS: number }) {
  const m = MAKER[g.maker.kind];
  return (
    <li className={cx(s.cell, g.kind === "gap" && s.gap)} style={{ left: pct(g.startS, totalS), width: pct(g.durS, totalS) }} aria-label={spoken(g)}>
      <span className={cx(s.mark, g.maker.kind === "vendor" && s.vendor, g.dry && s.dry, g.maker.kind === "unrecorded" && s.unknown)} aria-hidden="true">
        {m.mark}
      </span>
      {g.assertions.map((a) => (
        <span key={a.layer} className={s.claim} aria-hidden="true">
          <Chip label={a.card ?? "unsourced"} tone={STANDING_TONE[a.standing] ?? "neutral"} casing="lower" dot={a.standing !== "sound"} />
        </span>
      ))}
    </li>
  );
}

function Lane({ name, segments, totalS }: { readonly name: string; readonly segments: readonly CredentialSegment[]; readonly totalS: number }) {
  if (segments.length === 0) return null;
  return (
    <div className={s.lane}>
      <span className={s.laneLabel} aria-hidden="true">
        {name}
      </span>
      <ul className={s.cells} aria-label={`${name} credentials`}>
        {segments.map((g) => (
          <Cell key={`${g.lane}-${g.ref}-${g.startS}`} g={g} totalS={totalS} />
        ))}
      </ul>
    </div>
  );
}

export function CutCredentials({ view }: { readonly view: CredentialsView }) {
  const c = view.credentials;
  const h = c.headline;
  const picture = c.segments.filter((g) => g.lane === "picture");
  const sound = c.segments.filter((g) => g.lane !== "picture");
  return (
    <section className={s.wrap} aria-label="credentials">
      <div className={s.head}>
        <Chip label="synthetic" value={h.synthetic ? "yes" : "no"} tone={h.synthetic ? "amber" : "neutral"} casing="lower" />
        {h.unrecorded > 0 && <Chip label="maker unrecorded" value={h.unrecorded} tone="amber" casing="lower" />}
        <Tally value={h.figures.sourced} of={h.figures.total} label="figures sourced" />
        <Chip label="stand-ins" value={h.standIns} tone={h.standIns > 0 ? "amber" : "neutral"} casing="lower" />
        {h.mode !== "none" && <Chip label={h.mode} casing="lower" />}
        {h.waivers > 0 && <Chip label="waivers" value={h.waivers} tone="amber" casing="lower" />}
        <Chip label="operator" value={h.ops.operator} casing="lower" />
        <Chip label="agent" value={h.ops.agent} casing="lower" />
        <span className={s.digest}>{view.digest}</span>
      </div>
      <Lane name="picture" segments={picture} totalS={c.totalS} />
      <Lane name="sound" segments={sound} totalS={c.totalS} />
    </section>
  );
}
