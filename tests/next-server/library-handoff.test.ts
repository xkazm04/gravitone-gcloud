import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

// THE PROCESS'S KERNEL IS A TEMP FILE, set before anything imports the store: styleHandoff reads
// the app's own kernel (lib/kernelStore.ts), and this test must never open foundry-out/.
const root = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-l53-handoff-"));
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "store.sqlite");
  return dir;
});

vi.mock("server-only", () => ({}));

import { PRESETS } from "@gt/catalog/presets";
import { draftFromV1Theme, importV1ThemeIn } from "@gt/kernel/styles/v1theme";

import { styleHandoff } from "../../app/(studio)/library/_port/handoff.ts";
import { closeKernel, kernel } from "../../lib/kernelStore.ts";

// v1's `/library?style=<id>` handoff (L53): a v1 theme id opens the Style it was imported as, a
// store id opens itself, and an id neither names is passed through for the atelier to refuse.

afterAll(() => {
  closeKernel();
  rmSync(root, { recursive: true, force: true });
});

describe("styleHandoff", () => {
  it("resolves a v1 theme id to its imported Style, keeps a store id, passes an unknown one through", () => {
    const k = kernel();
    if (!k.ok) throw k.error;
    expect(k.value.store.location).toBe(process.env["GRAVITONE_STORE_PATH"]);
    const block = PRESETS[0]?.block;
    if (block === undefined) throw new Error("no preset");
    const d = draftFromV1Theme({ id: "th-ink", name: "Ink Harbor", origin: "preset", block, elements: [], createdAt: 0, updatedAt: 0, proofs: [] }, () => undefined);
    if (!d.ok) throw d.error;
    const w = k.value.store.tx((t) => importV1ThemeIn(t, d.value, { kind: "operator", id: "op" }));
    if (!w.ok) throw w.error;
    expect(styleHandoff("th-ink")).toEqual({ ok: true, value: { id: "v1-theme:th-ink", resolved: true } });
    expect(styleHandoff("v1-theme:th-ink")).toEqual({ ok: true, value: { id: "v1-theme:th-ink", resolved: true } });
    // Genuinely unknown: the id passes through, flagged unresolved, for the atelier to 404 in its own words.
    expect(styleHandoff("th-never")).toEqual({ ok: true, value: { id: "th-never", resolved: false } });
  });
});

// A STORE THAT CANNOT BE OPENED: the process's store path is a DIRECTORY (inside the temp dir - the
// operator's foundry-out/gravitone.sqlite is never named). The handoff says so, in the store's own
// sentence, rather than handing the id on to an atelier that would 404 it.
describe("styleHandoff with the store down", () => {
  it("is an unavailable error carrying the store's sentence verbatim, not a pass-through", () => {
    closeKernel();
    const down = join(root, "not-a-database");
    mkdirSync(down);
    process.env["GRAVITONE_STORE_PATH"] = down;
    const k = kernel();
    expect(k.ok).toBe(false);
    const r = styleHandoff("th-ink");
    expect(r.ok).toBe(false);
    if (r.ok || k.ok) return;
    expect(r.error.code).toBe("unavailable");
    expect(r.error.message).toBe(k.error.message);
    expect(r.error.message.length).toBeGreaterThan(0);
  });

  it("the page renders that sentence in an ErrorLine and does not redirect (real side)", async () => {
    const down = process.env["GRAVITONE_STORE_PATH"] ?? "";
    expect(down.endsWith("not-a-database")).toBe(true);
    vi.resetModules();
    vi.stubEnv("GRAVITONE_PRODUCE_SIDE", "real");
    const { default: LibraryPage } = await import("../../app/(studio)/library/page.tsx");
    const { styleHandoff: again } = await import("../../app/(studio)/library/_port/handoff.ts");
    const sentence = again("th-ink");
    if (sentence.ok) throw new Error("the store should be down");
    const el = (await LibraryPage({ searchParams: Promise.resolve({ style: "th-ink" }) })) as { props: { message: string; live: boolean } };
    expect(el.props.message).toBe(`library th-ink: ${sentence.error.message}`);
    expect(el.props.live).toBe(true);
  });
});
