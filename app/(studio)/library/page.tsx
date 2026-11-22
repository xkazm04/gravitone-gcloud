// /library - the Library (plan §2.1 `/library`; Phase 5: L50 built it against the fixture at
// /library-next, L53 cut it over onto the kernel's index and into v1's address).
//
// A Server Component: the address is the query (./_library/url.ts), and every number on the page
// is the index's, read here in one render - the first block of rows, the total, the kind counts,
// each rail group counted with its own selection left out, and the selected item's detail. The
// client half (./_library/Library.tsx) owns only what a person does between renders.
//
// Freshness: rendering asks the projection to sync if one is due (lib/library/fresh.ts
// `freshLibrary`: non-blocking, claim-guarded across processes, at most once a minute), the way
// /ledger asks `freshLedger()`. What that sync lands is on the next render; new media it finds
// is queued for its facts as a `media-facts` job, never probed inside this request. The page
// carries the ledger seq it rendered at (`head`): the client half hears the stream from there and
// re-renders this page on an event, so a re-read is also what starts the next due sync.
//
// v1's handoff: `/library?style=<id>` (the Foundry's adopt, a bookmark from v1's Styles tab)
// opens that style's atelier. A v1 theme id is resolved to the Style it was imported as
// (`v1-theme:<id>`); an id the store holds under neither name still opens the atelier, which
// answers 404 in its own words rather than this page guessing. A store that cannot answer is not
// an id it does not hold: that renders the store's own sentence here instead of redirecting.

import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ErrorLine } from "@gt/ui/components/errorline/ErrorLine.tsx";
import { BLOCK } from "@gt/ui/components/library/library.ts";

import { freshLibrary } from "../../../lib/library/fresh.ts";
import { ledgerHead } from "../../../lib/library/head.ts";
import { atelierOf, serverLibrary, SIDE } from "./_port/port.ts";
import { styleHandoff } from "./_port/handoff.ts";
import { LIBRARY_PORT } from "./_port/wire.ts";
import { Library } from "./_library/Library.tsx";
import { parseUrl, queryOf } from "./_library/url.ts";

export const metadata: Metadata = { title: "Gravitone · Library" };

type Search = Readonly<Record<string, string | string[] | undefined>>;

export default async function LibraryPage({ searchParams }: { readonly searchParams: Promise<Search> }) {
  const raw = await searchParams;
  const style = typeof raw["style"] === "string" ? raw["style"] : Array.isArray(raw["style"]) ? raw["style"][0] : undefined;
  if (style !== undefined && style !== "") {
    const to = SIDE === "real" ? styleHandoff(style) : { ok: true as const, value: { id: style } };
    if (!to.ok) return <ErrorLine message={`library ${style}: ${to.error.message}`} live />;
    redirect(atelierOf(to.value.id));
  }
  const u = parseUrl(raw);
  // Read before the page: the live feed continues from here, so an event the reads below miss is heard.
  const head = ledgerHead();
  const sync = SIDE === "real" ? freshLibrary() : null;
  const side = serverLibrary();
  const page = side.query(queryOf(u, 0, BLOCK));
  if (!page.ok) return <ErrorLine message={`library: ${page.error.message}`} live />;
  const detail = u.sel === null ? null : side.detail(u.sel, u.f);
  // A selection the index no longer holds is not an error to stop on: the page opens on the set.
  // Any other refusal (the store, the projects read, a cover) opens on the set too, and says why -
  // it used to drop the selection from the address and leave no trace of the reason.
  const shown = detail !== null && detail.ok ? detail.value : null;
  const refused = detail !== null && !detail.ok && detail.error.code !== "not-found" ? detail.error.message : null;
  return (
    <>
      {sync !== null && !sync.ok && <ErrorLine message={`library sync: ${sync.error.message}`} />}
      {refused !== null && <ErrorLine message={`library ${u.sel ?? ""}: ${refused}`} />}
      <Library url={shown === null ? { ...u, sel: null } : u} page={page.value} detail={shown} port={LIBRARY_PORT} {...(head.ok ? { head: head.value } : {})} />
    </>
  );
}
