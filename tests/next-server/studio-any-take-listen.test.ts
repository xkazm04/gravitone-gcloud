// LISTEN AND READ ON ANY TAKE (spark audio-compose-unify WP-F2): the studio reads any sound-store take since WP3b,
// and now its Listen and Read do too. Over a real sound store in a temp dir, with the process's own facts reader,
// file reader and save (lib/sound/suno/listen.ts listenDeps), an in-memory kernel for the receipts and a FAKE
// listener (no vendor is called):
//   · a lab, a hunt and a cover take - none filed by the studio - are listened to: priced, receipted, the read kept
//     on the take in a listen-only record, and read back by factsOf and the studio's reader;
//   · the release's reader (readTakeFacts) still answers only studio-filed takes;
//   · Read on such a take reaches the take and refuses in its own words (it was not pulled from suno), calling no API;
//   · a take id held nowhere still refuses in the same words as before, for Listen and for Read.
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-any-take-listen-"));
  process.env["SOUND_STORE_DIR"] = path.join(dir, "sound");
  process.env["SOUND_LEDGER_PATH"] = path.join(dir, "sound-ledger.json");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  return dir;
});

import { readFileSync, rmSync } from "node:fs";

import type { StudioListen } from "@gt/domain/audio.suno";
import { ok } from "@gt/domain/errors";
import type { Actor } from "@gt/domain/event";
import { queryEvents } from "@gt/kernel/events-query";
import { openKernel } from "@gt/kernel/kernel";
import type { Store } from "@gt/kernel/store";

import { closeKernel } from "../../lib/kernelStore.ts";
import { factsOf, readSessionTakeFacts, readTakeFacts, saveListened, saveSunoRead, sunoFactsPath } from "../../lib/sound/suno/facts.ts";
import { listenDeps, listenWith, type ListenDeps } from "../../lib/sound/suno/listen.ts";
import { readSunoTake, type SunoReadDeps } from "../../lib/sound/suno/sunoRead.ts";
import { createTake } from "../../lib/sound/takes.ts";
import type { SoundTake } from "../../lib/sound/types.ts";
import type { TextRequest, TextResult } from "../../lib/text/types.ts";

afterAll(() => {
  closeKernel();
  rmSync(ROOT, { recursive: true, force: true });
});

const ON = "2026-11-22T10:00:00.000Z";
const ACTOR: Actor = { kind: "operator", id: "operator" };
const READ: Omit<StudioListen, "model" | "at"> = {
  genre: ["synthwave"], mood: ["nocturnal"], bpm: 96, key: "A minor",
  vocals: { heard: false },
  instruments: [{ name: "analog bass synth", role: "holds the groove", prominence: "lead" }],
  sections: [{ name: "intro", startS: 0, endS: 12.5, says: "pads and a filtered kick" }],
};
const served = (json: unknown): TextResult => ({
  text: JSON.stringify(json),
  json,
  provenance: { provider: "google", model: "gemini-3.8-flash", transport: "cloud-api", rung: "preferred", turn: "suno-listen", schemaEnforcement: "native", durationMs: 1, costBasis: "estimated", promptChars: 1, inputTokens: 3000, outputTokens: 400 },
});

function memStore(): Store {
  const k = openKernel(":memory:");
  if (!k.ok) throw k.error;
  return k.value.store;
}

/** The process's own facts, file and save; the receipts in memory; a fake listener that records what it heard. */
async function deps(): Promise<ListenDeps & { mem: Store; heard: TextRequest[] }> {
  const mem = memStore();
  const heard: TextRequest[] = [];
  const own = await listenDeps(ACTOR);
  return {
    ...own,
    mem,
    heard,
    store: () => ok(mem),
    prompt: async () => ok("Listen. It lasts {{DURATION_S}} seconds."),
    reason: async (req) => {
      heard.push(req);
      return served(READ);
    },
    dryOnly: false,
    now: () => new Date(ON),
  };
}

/** A Suno API that fails the test if it is asked anything. */
const NO_API: SunoReadDeps["api"] = new Proxy({} as SunoReadDeps["api"], {
  get: () => () => {
    throw new Error("the suno api was called where no take was pulled from suno");
  },
});
const readDeps: SunoReadDeps = { api: NO_API, facts: factsOf, save: saveSunoRead, now: () => new Date(ON), sleep: async () => undefined };

const WAV = { bytes: new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 5, 6, 7, 8]), mime: "audio/wav" };
const filed = async (origin: SoundTake["origin"], title: string): Promise<SoundTake> =>
  (await createTake({ kind: "music", title, provider: origin === "cover" ? "local" : "elevenlabs", origin, durationS: 92, tempoBpm: 96, key: "A minor" }, { ...WAV, name: `${title}.wav` })).take;

describe("Listen on a take the studio did not file", () => {
  it.each(["lab", "hunt", "cover"] as const)("a %s take is listened to, receipted, and the read kept and read back", async (origin) => {
    const take = await filed(origin, `${origin} night drive`);
    const before = await readTakeFacts([take.id]);
    expect(before.ok && before.value[take.id]).toBeUndefined();

    const d = await deps();
    const r = await listenWith(take.id, d);
    if (!r.ok) throw r.error;
    expect(r.value).toMatchObject({ takeId: take.id, durationS: 92, measured: { bpm: 96, key: "A minor" }, listened: { genre: ["synthwave"], model: "gemini-3.8-flash" } });
    expect(d.heard).toHaveLength(1);
    expect(d.heard[0]?.audio?.mimeType).toBe("audio/wav");
    const settled = queryEvents(d.mem, { type: ["receipt.settled"], order: "asc", limit: 10 });
    if (!settled.ok) throw settled.error;
    expect(settled.value.events.map((e) => e.subject.id)).toEqual([`live:suno-listen/${take.id}`]);

    // Kept on the take as a listen-only record, read back by every reader that names any take - not by the release's.
    const file = JSON.parse(readFileSync(sunoFactsPath(), "utf8")) as { facts: Record<string, object> };
    expect(Object.keys(file.facts[take.id] ?? {})).toEqual(["listened"]);
    const again = await factsOf(take.id);
    expect(again.ok && again.value.listened?.genre).toEqual(["synthwave"]);
    const session = await readSessionTakeFacts([take.id]);
    expect(session.ok && session.value[take.id]?.listened?.mood).toEqual(["nocturnal"]);
    const release = await readTakeFacts([take.id]);
    expect(release.ok && release.value[take.id]).toBeUndefined();

    // A second read replaces the first on the same record.
    const second = await saveListened(take.id, { ...READ, model: "stand-in", at: ON, standIn: true });
    expect(second.ok && second.value.listened?.standIn).toBe(true);
  });

  it("a take id held nowhere still refuses in the same words, and nothing is claimed", async () => {
    const d = await deps();
    const r = await listenWith("st-nowhere0000", d);
    expect(r.ok ? "" : r.error.message).toBe("take st-nowhere0000 has no studio facts: it was not uploaded to the studio, or is gone");
    expect(d.heard).toEqual([]);
    const claimed = queryEvents(d.mem, { type: ["receipt.claimed"], order: "asc", limit: 10 });
    expect(claimed.ok && claimed.value.events).toEqual([]);
    const save = await saveListened("st-nowhere0000", { ...READ, model: "stand-in", at: ON, standIn: true });
    expect(save.ok ? "" : save.error.message).toBe("take st-nowhere0000 has no studio facts to keep a listen on");
  });
});

describe("Read on a take the studio did not file", () => {
  it("reaches the take and refuses in its own words: it was not pulled from suno, and no API is asked", async () => {
    const take = await filed("lab", "lab read");
    const r = await readSunoTake(take.id, readDeps);
    expect(r.ok ? "" : r.error.message).toBe(`take ${take.id} was not pulled from suno, so suno has no read of it`);
  });

  it("a take id held nowhere still refuses in the same words", async () => {
    const r = await readSunoTake("st-nowhere0000", readDeps);
    expect(r.ok ? "" : r.error.message).toBe("take st-nowhere0000 has no studio facts: it was not uploaded to the studio, or is gone");
  });
});
