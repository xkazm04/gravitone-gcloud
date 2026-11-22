// How a reel's verdict and figures are spelled on the /reels screens. The stage's label, hue and walk are
// lib/reel/stageLook.ts's, shared with /scout/canvas so the two surfaces cannot spell or count a reel two ways.
import type { Tone } from "@gt/ui/components/chip/tone.ts";

import type { ReelLastVerdict, ReelRow } from "../_port/types.ts";

const VERDICT_WORD: Readonly<Record<string, Readonly<Record<ReelLastVerdict["verdict"], string>>>> = {
  film: { keep: "taken", reject: "redo", drop: "dropped" },
  release: { keep: "kept", reject: "sent back", drop: "dropped" },
};

export function verdictLook(v: ReelLastVerdict): { readonly label: string; readonly tone: Tone } {
  const word = VERDICT_WORD[v.stop]?.[v.verdict] ?? v.verdict;
  return { label: `${v.stop} ${word}`, tone: v.verdict === "keep" ? "emerald" : v.verdict === "reject" ? "rose" : "neutral" };
}

export const secs = (t: number): string => (t >= 60 ? `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, "0")}` : `${Math.round(t)} s`);

export const mb = (b: number): string => `${b >= 1e9 ? (b / 1e9).toFixed(1) : b >= 1e8 ? Math.round(b / 1e6) : (b / 1e6).toFixed(1)} ${b >= 1e9 ? "GB" : "MB"}`;

/** `1:36 · 0:48`, desktop then phone, or undefined before a render. */
export function lengths(r: Pick<ReelRow, "seconds">): string | undefined {
  const d = r.seconds?.desktop;
  const p = r.seconds?.phone;
  if (d === undefined && p === undefined) return undefined;
  return [d, p].map((x) => (x === undefined ? "—" : secs(x))).join(" · ");
}

export function sizes(r: Pick<ReelRow, "bytes">): string | undefined {
  const d = r.bytes?.desktop;
  const p = r.bytes?.phone;
  if (d === undefined && p === undefined) return undefined;
  return [d, p].map((x) => (x === undefined ? "—" : mb(x))).join(" · ");
}

/** A render's reach as a share, 0..1. */
export const progressShare = (p: NonNullable<ReelRow["progress"]>): number => (p.frames <= 0 ? 0 : Math.min(1, p.frame / p.frames));

export const reelHref = (slug: string): string => `/reels/${encodeURIComponent(slug)}`;
