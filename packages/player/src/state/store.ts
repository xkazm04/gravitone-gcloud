import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import { DEFAULT_PREFS, emptyProfile, mergeProfiles, type GameSave, type Prefs, type Profile } from "@gt/domain/gameSave";

import { saveDoor, type SaveDoor } from "./door.ts";

// WHERE A PLAYER'S SAVES ARE KEPT (spark game-engine WP-B2): the browser's IndexedDB, one transaction per write, answered
// when the transaction is complete and not before. Everything read comes through the door, as input from outside.
//
// NOTHING HERE THROWS. Storage switched off, full, or taken away while the game runs is an answer with the browser's own
// words, and the game plays on without it. A record a newer player wrote is told and left as it is, never written over
// by a merge.

/** A record this player cannot read, and why. */
export type Refused = { readonly slot?: string; readonly message: string };
export type Kept = { readonly saves: readonly GameSave[]; readonly profile: Profile; readonly prefs: Prefs; readonly refused: readonly Refused[] };

export type SaveStore = {
  readonly read: (slug: string) => Promise<Result<Kept>>;
  /** All of them or none, with what was seen beside them when it is given. */
  readonly putSaves: (saves: readonly GameSave[], seen?: Profile) => Promise<Result<true>>;
  /** What is kept and what is given as one, in one transaction, so two tabs never undo each other. */
  readonly mergeProfile: (p: Profile) => Promise<Result<true>>;
  readonly putPrefs: (p: Prefs) => Promise<Result<true>>;
};

const DB = { name: "gravitone-player", version: 1, saves: "saves", profiles: "profiles", prefs: "prefs", bySlug: "slug", prefsKey: "prefs", openMs: 4000 } as const;
const ALL = [DB.saves, DB.profiles, DB.prefs] as const;

/** A DOMException's message alone often leaves out what it is. */
const wordsOf = (e: unknown): string => (e instanceof DOMException && !e.message.includes(e.name) ? `${e.name}: ${e.message}` : errorMessage(e));

function opened(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const r = idb.open(DB.name, DB.version);
    // A browser that never answers (seen in some private windows) must not hold the title page back.
    const late = setTimeout(() => fail(new Error("the browser's storage did not answer")), DB.openMs);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(DB.saves, { keyPath: ["slug", "slot"] }).createIndex(DB.bySlug, "slug");
      r.result.createObjectStore(DB.profiles, { keyPath: "slug" });
      r.result.createObjectStore(DB.prefs);
    };
    r.onsuccess = () => {
      clearTimeout(late);
      done(r.result);
    };
    r.onerror = () => {
      clearTimeout(late);
      fail(r.error ?? new Error("the browser's storage would not open"));
    };
  });
}

export function browserStore(factory: () => IDBFactory = () => indexedDB): SaveStore {
  let db: Promise<IDBDatabase> | undefined;
  const open = (): Promise<IDBDatabase> => {
    if (db !== undefined) return db;
    // Asking for `indexedDB` itself throws where storage is off, so it is asked for inside the promise.
    const mine = Promise.resolve().then(async () => opened(factory()));
    db = mine;
    const forget = (): void => {
      if (db === mine) db = undefined;
    };
    mine.then((d) => {
      d.onversionchange = () => {
        d.close();
        forget();
      };
      d.onclose = forget;
    }, forget);
    return mine;
  };

  /** One transaction: `work` asks, and the answer is given once all of it is on disk. */
  async function within<T>(mode: IDBTransactionMode, work: (tx: IDBTransaction, answer: (r: Result<T>) => void, door: SaveDoor) => void): Promise<Result<T>> {
    try {
      // Both before the transaction: one that waits for anything but its own requests closes itself.
      const [d, door] = await Promise.all([open(), saveDoor()]);
      return await new Promise<Result<T>>((done, fail) => {
        const tx = d.transaction([...ALL], mode);
        let said: Result<T> | undefined;
        tx.oncomplete = () => done(said ?? err("internal", "the transaction answered nothing"));
        tx.onabort = () => (said !== undefined && !said.ok ? done(said) : fail(tx.error ?? new Error("the write was taken back")));
        work(tx, (r) => {
          said = r;
          if (!r.ok) tx.abort();
        }, door);
      });
    } catch (e) {
      return err("unavailable", wordsOf(e), { cause: e });
    }
  }

  /** The profile already kept and `p` as one, put by the same transaction. One that cannot be read is not written over. */
  const merge = (tx: IDBTransaction, p: Profile, answer: (r: Result<true>) => void, door: SaveDoor): void => {
    const store = tx.objectStore(DB.profiles);
    const had = store.get(p.slug);
    had.onsuccess = () => {
      const was = had.result === undefined ? ok(emptyProfile(p.slug)) : door.parseProfile(had.result);
      if (!was.ok) return answer(was);
      store.put(mergeProfiles(was.value, p));
      answer(ok(true));
    };
  };

  return {
    read: (slug) =>
      within<Kept>("readonly", (tx, answer, door) => {
        const saves = tx.objectStore(DB.saves).index(DB.bySlug).getAll(slug);
        const profile = tx.objectStore(DB.profiles).get(slug);
        const prefs = tx.objectStore(DB.prefs).get(DB.prefsKey);
        // Requests of one transaction answer in the order they were made.
        prefs.onsuccess = () => answer(ok(readKept(door, slug, saves.result, profile.result, prefs.result)));
      }),
    putSaves: (saves, seen) =>
      within<true>("readwrite", (tx, answer, door) => {
        for (const s of saves) tx.objectStore(DB.saves).put(s);
        if (seen === undefined) answer(ok(true));
        else merge(tx, seen, answer, door);
      }),
    mergeProfile: (p) => within<true>("readwrite", (tx, answer, door) => merge(tx, p, answer, door)),
    putPrefs: (p) =>
      within<true>("readwrite", (tx, answer) => {
        tx.objectStore(DB.prefs).put(p, DB.prefsKey);
        answer(ok(true));
      }),
  };
}

function readKept(door: SaveDoor, slug: string, rawSaves: readonly unknown[], rawProfile: unknown, rawPrefs: unknown): Kept {
  const saves: GameSave[] = [];
  const refused: Refused[] = [];
  for (const raw of rawSaves) {
    const s = door.parseGameSave(raw);
    if (s.ok) {
      saves.push(s.value);
      continue;
    }
    const slot: unknown = typeof raw === "object" && raw !== null ? Reflect.get(raw, "slot") : undefined;
    refused.push({ ...(typeof slot === "string" ? { slot } : {}), message: s.error.message });
  }
  const profile = rawProfile === undefined ? ok(emptyProfile(slug)) : door.parseProfile(rawProfile);
  const prefs = rawPrefs === undefined ? ok(DEFAULT_PREFS) : door.parsePrefs(rawPrefs);
  for (const r of [profile, prefs]) if (!r.ok) refused.push({ message: r.error.message });
  return { saves, profile: profile.ok ? profile.value : emptyProfile(slug), prefs: prefs.ok ? prefs.value : DEFAULT_PREFS, refused };
}

/** Kept for as long as the page lives. A play from the middle of the story is a test: its saves and what it saw go here,
 *  and only the preferences, which are the person's, go to `real`. */
export function testStore(real?: SaveStore): SaveStore {
  const saves = new Map<string, GameSave>();
  let profile: Profile | undefined;
  let prefs = DEFAULT_PREFS;
  const merge = (p: Profile): void => void (profile = mergeProfiles(profile ?? emptyProfile(p.slug), p));
  return {
    read: async (slug) => {
      const kept = await real?.read(slug);
      if (kept?.ok === true) prefs = kept.value.prefs;
      return ok({ saves: [...saves.values()], profile: profile ?? emptyProfile(slug), prefs, refused: [] });
    },
    putSaves: async (more, seen) => {
      for (const s of more) saves.set(s.slot, s);
      if (seen !== undefined) merge(seen);
      return ok(true);
    },
    mergeProfile: async (p) => {
      merge(p);
      return ok(true);
    },
    putPrefs: async (p) => {
      prefs = p;
      return real === undefined ? ok(true) : real.putPrefs(p);
    },
  };
}
