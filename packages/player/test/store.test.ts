import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";

import { startPlay } from "@gt/domain/gameRun";
import { DEFAULT_PREFS, emptyProfile, type GameSave } from "@gt/domain/gameSave";

import { fileText, inOrder, nextSlot, readFile, saveOf } from "../src/state/slots.ts";
import { browserStore } from "../src/state/store.ts";
import { GAME } from "./fixtureGame.ts";

// WHERE SAVES ARE KEPT (src/state/store.ts) over an IndexedDB in memory, and the slots and the file (src/state/slots.ts).

const save = (slot: string, minute = 0): GameSave => {
  const p = startPlay(GAME);
  const s = p === undefined ? undefined : saveOf(GAME, p, slot, `2026-12-08T10:${String(minute).padStart(2, "0")}:00.000Z`, 1000);
  if (s === undefined) throw new Error("the fixture has no start");
  return s;
};
/** Write past the store, as another version of the player would. */
async function raw(f: IDBFactory, name: string, value: unknown): Promise<void> {
  await new Promise<void>((done, fail) => {
    const open = f.open("gravitone-player", 1);
    open.onerror = () => fail(open.error ?? new Error("open"));
    open.onsuccess = () => {
      const tx = open.result.transaction([name], "readwrite");
      tx.objectStore(name).put(value);
      tx.oncomplete = () => {
        open.result.close();
        done();
      };
    };
  });
}

describe("the browser's store", () => {
  it("gives back what another page kept: saves, what was seen, preferences", async () => {
    const f = new IDBFactory();
    const a = browserStore(() => f);
    expect(await a.putSaves([save("1"), save("auto-1")], { ...emptyProfile("ferry"), screens: ["s-101"] })).toEqual({ ok: true, value: true });
    await a.putPrefs({ ...DEFAULT_PREFS, textSize: 1.25 });
    const r = await browserStore(() => f).read("ferry");
    expect(r.ok && [r.value.saves, r.value.profile.screens, r.value.prefs.textSize, r.value.refused]).toEqual([[save("1"), save("auto-1")], ["s-101"], 1.25, []]);
    const other = await browserStore(() => f).read("another");
    expect(other.ok && other.value.saves).toEqual([]);
  });

  it("adds what two tabs saw together", async () => {
    const f = new IDBFactory();
    const [a, b] = [browserStore(() => f), browserStore(() => f)];
    await Promise.all([a.mergeProfile({ ...emptyProfile("ferry"), endings: ["s-901"] }), b.mergeProfile({ ...emptyProfile("ferry"), endings: ["s-902"] })]);
    const r = await a.read("ferry");
    expect(r.ok && [...r.value.profile.endings].sort()).toEqual(["s-901", "s-902"]);
  });

  it("answers with the browser's words where storage is off, and tries again next time", async () => {
    const f = new IDBFactory();
    let off = true;
    const s = browserStore(() => {
      if (off) throw new DOMException("The operation is insecure.", "SecurityError");
      return f;
    });
    const r = await s.read("ferry");
    expect(r.ok ? "" : r.error.message).toBe("SecurityError: The operation is insecure.");
    off = false;
    expect((await s.putSaves([save("1")])).ok).toBe(true);
  });

  it("tells of a newer player's records and never writes a merge over one", async () => {
    const f = new IDBFactory();
    const s = browserStore(() => f);
    await s.putSaves([save("2")]);
    await raw(f, "saves", { ...save("1"), v: 2 });
    await raw(f, "profiles", { v: 2, slug: "ferry", seen: "otherwise" });
    const r = await s.read("ferry");
    expect(r.ok && [r.value.saves.map((x) => x.slot), r.value.refused.map((x) => x.slot)]).toEqual([["2"], ["1", undefined]]);
    // All or none: the save beside the profile it cannot merge is not kept either.
    expect((await s.putSaves([save("3")], emptyProfile("ferry"))).ok).toBe(false);
    const after = await s.read("ferry");
    expect(after.ok && [after.value.saves.map((x) => x.slot), after.value.refused.length]).toEqual([["2"], 2]);
  });
});

describe("slots and the file", () => {
  it("takes an empty slot, then the oldest, and never one it cannot read", () => {
    const all = [save("auto-1", 5), save("auto-2", 1), save("auto-3", 3), save("auto-4", 4), save("auto-5", 2)];
    expect(nextSlot(all.slice(0, 2), "auto")).toBe("auto-3");
    expect(nextSlot(all, "auto")).toBe("auto-2");
    expect(nextSlot(all.filter((s) => s.slot !== "auto-2"), "auto", ["auto-2"])).toBe("auto-5");
    expect(inOrder([save("10"), save("2"), ...all]).map((s) => s.slot)).toEqual(["auto-1", "auto-4", "auto-3", "auto-5", "auto-2", "2", "10"]);
  });

  it("reads its own file back, and refuses another game's, a newer one and a broken one whole", async () => {
    const f = { saves: [save("1"), save("quick-1")], profile: { ...emptyProfile("ferry"), endings: ["s-901"] } };
    expect(await readFile("ferry", fileText("ferry", f))).toEqual({ ok: true, value: f });
    const why = async (slug: string, text: string): Promise<string> => {
      const r = await readFile(slug, text);
      return r.ok ? "taken" : r.error.message;
    };
    expect(await why("other", fileText("ferry", f))).toContain('of "ferry", not of "other"');
    // With no save in it, only its own name says whose endings it holds.
    expect(await why("other", fileText("ferry", { ...f, saves: [] }))).not.toBe("taken");
    expect(await why("ferry", JSON.stringify({ v: 2, slug: "ferry" }))).toContain("newer version");
    expect(await why("ferry", "{")).not.toBe("taken");
    expect(await why("ferry", JSON.stringify({ v: 1, slug: "ferry", saves: [save("1"), { slot: "2" }], profile: f.profile }))).not.toBe("taken");
  });
});
