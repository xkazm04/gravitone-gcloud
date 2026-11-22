// THE MASTER STAGE'S FACTS IN WORDS (spark audio-compose-unify S2): the reference, a loudness with its typographic minus,
// what stands for the after side before there is one, a job's elapsed time and the kept side in the A/B's terms. Pure
// and zod-free, so the client island draws them and a unit test holds them.
import type { Loudness, MasterReference, MasterView } from "./view.ts";

/** `-14.1` with a real minus sign. */
export const num = (v: number, places = 1): string => (v < 0 ? `−${Math.abs(v).toFixed(places)}` : v.toFixed(places));

/** What tone-1 aimed at, and why that one. */
export function refWords(r: MasterReference): { readonly name: string; readonly basis: string } {
  if (r.kind === "genre") return { name: r.genre, basis: `average of ${r.n} kept local files` };
  return { name: "Misu Vol 2", basis: r.reason === "no house genre" ? "album shape · no house genre" : "album shape · under three local files" };
}

export function loudWords(l: Loudness | null): string {
  return l === null ? "unmeasured" : `${num(l.lufs)} LUFS · ${num(l.dbtp)} dBTP`;
}

/** The after side's facts: its loudness once it exists, else the job's state in a word. */
export function afterWords(view: MasterView): string {
  const s = view.state;
  if (s.kind === "done") return loudWords(s.master.loudness);
  return s.kind === "running" ? "rendering" : s.kind === "failed" ? "failed" : "not mastered";
}

/** Seconds since `startedAt` as a person reads a wait: `12 s`, `1 min 04 s`, `2 h 03 min`; never negative. */
export function sinceWords(startedAt: string, now: number): string {
  const t = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  if (!Number.isFinite(t)) return "";
  if (t < 60) return `${t} s`;
  if (t < 3600) return `${Math.floor(t / 60)} min ${String(t % 60).padStart(2, "0")} s`;
  return `${Math.floor(t / 3600)} h ${String(Math.floor((t % 3600) / 60)).padStart(2, "0")} min`;
}

/** The side the person kept, in the A/B's terms. */
export const keptSide = (view: MasterView): "before" | "after" | undefined => (view.kept === undefined ? undefined : view.kept === "master" ? "after" : "before");

/** The take the decision carries on: the kept one, else null (not decided). */
export function keptId(view: MasterView): string | null {
  if (view.kept === "original") return view.source.takeId;
  return view.kept === "master" && view.state.kind === "done" ? view.state.master.takeId : null;
}
