// THE DISK TRANSACTION KERNEL — server only.
//
// One exclusion primitive for every JSON-on-disk store that more than one
// process writes. Extracted from lib/publish/store.ts's `withStore` (which
// lib/sound/store.ts and lib/articles/store.ts repeat verbatim) the moment a
// third store needed it: the foundry catalogue (lib/foundry/catalogue.ts),
// which has the most writers of all — three app commits plus acquire.py and
// `intake --acquire` in Python.
//
// TWO LAYERS, AND BOTH ARE NEEDED.
//   · An in-process promise queue: cheap ordering inside one Node process,
//     so two requests in the same server never even contend for the file.
//   · An exclusive-create lock file (`open(…, "wx")`): the ONLY thing another
//     process — the CLI, or Python — can see and honour. Its body is
//     `{pid, at, by}` JSON; nothing reads it but a human, the protocol is the
//     file's existence and its mtime.
// A lock whose mtime is older than `staleMs` belongs to a holder that died
// mid-mutation (a mutation is milliseconds of JSON) and is broken by renaming it to a tomb (one contender wins) and deleting the tomb, so a holder whose lock was broken can never delete its successor's. A live lock
// held past `waitMs` is the caller's error to report — `onTimeout` lets each
// store say it in its own error type.
//
// pipeline/foundry/catalogue_lock.py speaks this exact protocol for the
// catalogue; DEFAULT_LOCK_TIMING is the number both sides agree on, and the
// foundry selftest reads it from this file rather than restating it.

import { randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { sleep } from "./sleep";

export interface LockTiming {
  /** A lock file older than this has no living owner and is broken. */
  staleMs: number;
  /** How long a waiter polls a live lock before giving up. */
  waitMs: number;
}

export const DEFAULT_LOCK_TIMING: Readonly<LockTiming> = { staleMs: 30_000, waitMs: 10_000 };

export class LockTimeout extends Error {
  constructor(
    readonly lockFile: string,
    readonly waitMs: number,
  ) {
    super(`${lockFile} is held and the holder did not release it in ${waitMs} ms`);
    this.name = "LockTimeout";
  }
}

export interface LockOptions {
  timing?: LockTiming;
  /** Written into the lock body, for a human reading a stuck lock. */
  by?: string;
  /** Map a timeout to the store's own error. Defaults to LockTimeout. */
  onTimeout?: (lockFile: string, waitMs: number) => Error;
}

/** A held lock: release it, or ask whether it is still ours. */
export interface LockHandle {
  /** This holder's nonce, as written in the lock body. */
  readonly nonce: string;
  /** True while the lock file still carries this holder's nonce. */
  holds(): Promise<boolean>;
  /** Delete the lock file only if it still carries this holder's nonce. */
  release(): Promise<void>;
}

async function bodyNonce(file: string): Promise<string | undefined> {
  try {
    const n = (JSON.parse(await readFile(file, "utf8")) as { nonce?: unknown }).nonce;
    return typeof n === "string" ? n : undefined;
  } catch {
    return undefined;
  }
}

/** Break a stale lock: rename it to a tomb only this contender names (one
 *  rename wins, the loser sees ENOENT and retries), then delete the tomb. The
 *  rename can land on a lock that was re-taken after our stat; the tomb's own
 *  mtime says so, and a live lock is put back. */
async function breakStale(lockFile: string, staleMs: number, nonce: string): Promise<void> {
  const tomb = `${lockFile}.tomb.${nonce}`;
  try {
    await rename(lockFile, tomb);
  } catch {
    return; // drop: the rename lost the race, another contender holds the tomb
  }
  const age = await stat(tomb).then((s) => Date.now() - s.mtimeMs).catch(() => Infinity);
  if (age <= staleMs) await link(tomb, lockFile).catch(() => undefined /* drop: a newer lock already exists; its holder fences itself */);
  await rm(tomb, { force: true });
}

/** Take `lockFile` by exclusive create, breaking it when stale; resolves to
 *  the holder's handle. */
export async function acquireLockHandle(lockFile: string, opts: LockOptions = {}): Promise<LockHandle> {
  const { staleMs, waitMs } = opts.timing ?? DEFAULT_LOCK_TIMING;
  await mkdir(path.dirname(lockFile), { recursive: true });
  const started = Date.now();
  const nonce = randomUUID();
  for (;;) {
    try {
      const fh = await open(lockFile, "wx");
      await fh.writeFile(JSON.stringify({ pid: process.pid, at: new Date().toISOString(), nonce, ...(opts.by ? { by: opts.by } : {}) }));
      await fh.close();
      const holds = async () => (await bodyNonce(lockFile)) === nonce;
      return {
        nonce,
        holds,
        release: async () => {
          if (await holds()) await rm(lockFile, { force: true });
        },
      };
    } catch (e) {
      // EPERM/EBUSY: Windows answers a create that races the holder's delete
      // (a pending-delete file) with these instead of EEXIST. Contention, not failure.
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== "EEXIST" && code !== "EPERM" && code !== "EBUSY") throw e;
      const age = await stat(lockFile).then((s) => Date.now() - s.mtimeMs).catch(() => 0);
      if (age > staleMs) {
        await breakStale(lockFile, staleMs, nonce);
        continue;
      }
      if (Date.now() - started > waitMs) throw opts.onTimeout ? opts.onTimeout(lockFile, waitMs) : new LockTimeout(lockFile, waitMs);
      await sleep(20 + Math.random() * 30);
    }
  }
}

/** `acquireLockHandle`, resolving to just the release function. */
export async function acquireLock(lockFile: string, opts: LockOptions = {}): Promise<() => Promise<void>> {
  return (await acquireLockHandle(lockFile, opts)).release;
}

/** A FIFO for async work in this process. A failed job does not poison the
 *  queue: the failure belongs to its caller. */
export function createSerializer(): <T>(fn: () => Promise<T>) => Promise<T> {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn);
    queue = run.catch(() => undefined);
    return run;
  };
}

/**
 * An exclusive section over one lock file: in-process queue first, then the
 * file lock, released however `fn` ends. `lockFile` and `opts` are resolved
 * per call, so a store whose root comes from an env var (PUBLISH_STORE_DIR,
 * FOUNDRY_DIR) follows it after import.
 */
export function exclusiveSection(lockFile: () => string, opts: () => LockOptions = () => ({})): <T>(fn: () => Promise<T>) => Promise<T> {
  const serial = createSerializer();
  return <T>(fn: () => Promise<T>) =>
    serial(async () => {
      const release = await acquireLock(lockFile(), opts());
      try {
        return await fn();
      } finally {
        await release();
      }
    });
}
