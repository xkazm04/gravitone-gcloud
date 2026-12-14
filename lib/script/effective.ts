// THE CHAIN THE FILM SPEAKS NOW (tiger C3b). Script resolves the adopted candidate through its
// accepted version - the baseline's own beats and attribution where the edit plan wrote some,
// else the candidate's (the rule `chainsOf` held in the script view alone). Frames derived its
// units from the candidate's ORIGINAL beats and noticed a new chain only by candidate id, so an
// accepted rewrite under the same candidate never reached the picture. This is the one rule, read
// by the script view, the fixture's frames chain and the frames producer alike.
//
// `digest` is the chain's identity as Frames reads it: a rewrite, a retime, a cut or an added
// beat moves it; accepting a version that changed nothing in this candidate does not. Frames
// stores the digest it derived from (`sourceDigest`) and compares it to this.

import type { Beat, ScriptRender } from "@/lib/script/types";
import { BASELINE, type Version } from "@/lib/script/versions";

export type EffectiveChain = {
  readonly renderId: string;
  /** The accepted version the beats were read through ("baseline" when none was accepted). */
  readonly versionId: string;
  /** The candidate with the effective beats in place of its own. */
  readonly render: ScriptRender;
  readonly beats: readonly Beat[];
  readonly attribution: Readonly<Record<string, readonly string[]>> | undefined;
  readonly digest: string;
};

/** A composed candidate's beats with their stable ids: `b<n>` by position, the id parseDraft mints
 *  at compose (validate.ts). A beat that has one keeps it. For a dry compose turn's stand-in, which
 *  is a transcript rather than a parsed draft. */
export const withBeatIds = (r: ScriptRender): ScriptRender => ({ ...r, beats: r.beats.map((b, i) => (b.beatId === undefined ? { ...b, beatId: `b${i + 1}` } : b)) });

/** The chains a version speaks: its own beats where the edit plan wrote some, else each candidate's. */
export function chainsThrough(candidates: readonly ScriptRender[], v: Version): Record<string, Beat[]> {
  return Object.fromEntries(candidates.map((c) => [c.id, v.beats?.[c.id] ?? c.beats]));
}

/** FNV-1a over a string, as 16 hex digits (two 32-bit lanes): a fingerprint, not a secret. */
function fnv(s: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193 ^ 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/** What a chain says, as Frames derives from it: each beat's identity, place and words. */
export const chainDigest = (renderId: string, beats: readonly Beat[]): string =>
  fnv(JSON.stringify([renderId, beats.map((b) => [b.beatId ?? null, b.at, b.kind, b.label, b.connector, b.text, b.device ?? null])]));

/** The adopted candidate through the newest accepted version, or null with nothing adopted. */
export function effectiveChain(s: { readonly candidates: readonly ScriptRender[]; readonly adopted: string | null; readonly accepted: readonly Version[] }): EffectiveChain | null {
  const c = s.candidates.find((x) => x.id === s.adopted);
  if (c === undefined) return null;
  const v = s.accepted[s.accepted.length - 1] ?? BASELINE;
  const beats = v.beats?.[c.id] ?? c.beats;
  return { renderId: c.id, versionId: v.id, render: { ...c, beats: [...beats] }, beats, attribution: v.attribution?.[c.id], digest: chainDigest(c.id, beats) };
}

type Records = ReadonlyMap<string, Readonly<Record<string, unknown>>>;
const str = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);

/** The same chain from a project's step records (script-adopted, script-versions), as the kernel
 *  holds them: the baseline is never stored (v1 ScriptVersionsData), so none accepted reads it. */
export function effectiveChainOf(records: Records): EffectiveChain | null {
  const sv = records.get("script-versions");
  const candidates = Array.isArray(sv?.["candidates"]) ? (sv["candidates"] as ScriptRender[]) : [];
  const accepted = Array.isArray(sv?.["accepted"]) ? (sv["accepted"] as Version[]).filter((v) => v.id !== BASELINE.id) : [];
  return effectiveChain({ candidates, adopted: str(records.get("script-adopted")?.["renderId"]), accepted: [BASELINE, ...accepted] });
}
