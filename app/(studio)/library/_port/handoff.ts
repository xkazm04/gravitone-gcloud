import "server-only";

// v1's `/library?style=<id>` handoff, resolved against the Style store. v1 opened a THEME by its
// IndexedDB id (`th-...`: the Foundry's adopt pushed it, app/foundry/StylesShelf.tsx), and the
// importer keeps a theme as the Style `v1-theme:<id>` (@gt/kernel/styles/v1theme `themeStyleId`).
// The store's own id wins (a catalogue style named directly); the imported name is tried next;
// an id neither names is passed through unchanged (`resolved: false`), so the atelier's 404 names
// what was asked for.
//
// A STORE THAT CANNOT ANSWER IS NOT AN ABSENCE. When the kernel will not open, or a read fails for
// any reason but "no such style", the handoff is an `unavailable` error carrying the store's own
// sentence: passing the id through would send the operator to an atelier 404, and "the store is
// down" would read as "no such style" (error-handling: an outage is not an absence).

import { err, ok, type Result } from "@gt/domain/errors";
import { readStyle } from "@gt/kernel/styles/driver";
import { themeStyleId } from "@gt/kernel/styles/v1theme";

import { kernel } from "../../../../lib/kernelStore.ts";

export type Handoff = { readonly id: string; readonly resolved: boolean };

export function styleHandoff(id: string): Result<Handoff> {
  const k = kernel();
  if (!k.ok) return err("unavailable", k.error.message, { cause: k.error });
  for (const candidate of [id, themeStyleId(id)]) {
    const r = readStyle(k.value.store, candidate);
    if (r.ok) return ok({ id: candidate, resolved: true });
    if (r.error.code !== "not-found") return err("unavailable", r.error.message, { cause: r.error });
  }
  return ok({ id, resolved: false });
}
