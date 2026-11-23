// THE HUNT'S PLACE IN THE URL (Phase 6, L65): the hunt desk (+ `&kind=sfx`) and `&h=<id>` the hunt
// it opens, so a link to one hunt survives a reload and the back button (v1's `?h=` deep link,
// kept). The lessons section is `/audio?s=lessons`. Built here rather than by the desk's `deskHref`
// because the desk's URL carries no hunt.
//
// Spark audio-compose-unify S2: the desk is Compose's hunt start, `/audio?s=compose&start=hunt` (../studio/url.ts
// startHref). It has one address: the old `?s=hunt` is redirected there by the page (../_audio/desk.ts
// legacyStartHref), so every link the desk draws is the start's and nothing inside it lands on `s=hunt` again.
import { startHref } from "../studio/url.ts";

export type HuntKind = "music" | "sfx";

export function huntHref(kind: HuntKind, h: string | null): string {
  return startHref("hunt", { ...(kind !== "music" ? { kind } : {}), ...(h !== null ? { h } : {}) });
}

export function lessonsHref(kind: HuntKind): string {
  return kind === "music" ? "/audio?s=lessons" : "/audio?s=lessons&kind=sfx";
}

/** `?h=`, held to the store's id shape; anything else names no hunt. */
export function huntParam(q: Readonly<Record<string, string | readonly string[] | undefined>>): string | null {
  const v = q["h"];
  const one = typeof v === "string" ? v : v?.[0];
  return one !== undefined && /^[A-Za-z0-9_-]{1,80}$/.test(one) ? one : null;
}
