import { createHash, randomBytes } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { mimeSchema, type BlobRef } from "@gt/domain/blob";
import { err, ok, type Result } from "@gt/domain/errors";
import { sleep } from "./sleep.ts";

// BLOBS - content-addressed bytes on disk, beside the store, never in it.
//
// `<root>/ab/cdef...`: the first two hex digits of the sha256 name a fan-out
// directory, the other 62 the file. The address IS the content, so a write is
// idempotent by construction: the same bytes land on the same path, and a path
// that already holds them is not rewritten (a media file is often hundreds of
// MB; v1 rewrote whole files on every save).
//
// The write keeps v1's discipline (lib/sound/store.ts `writeBytesAtomic`,
// lib/articles/store.ts `writeFileAtomic`): a temp file in the SAME directory,
// then rename, so a reader sees the whole file or none; and the Windows retry,
// because a rename onto a path an indexer or a reader holds open fails with
// EPERM/EBUSY/EACCES for a few milliseconds (measured 2026-10-12: a stranded
// takes.json.<pid>.<n>.tmp beside a store that never got it). Upgraded: the
// temp is fsynced before the rename, so a power cut cannot leave a file whose
// name promises bytes it does not hold, and `read` re-hashes what it returns,
// so a damaged blob is an error, never silently wrong media.
//
// The mime type is carried on the ref, not in the address: the same bytes
// under two mimes are one file.

export type { BlobRef };

export type BlobStore = {
  readonly root: string;
  put(bytes: Uint8Array, mime: string): Promise<Result<BlobRef>>;
  /** Where a ref's bytes live; refuses a malformed digest rather than resolve it. */
  pathOf(ref: BlobRef): Result<string>;
  has(ref: BlobRef): Promise<boolean>;
  read(ref: BlobRef): Promise<Result<Uint8Array>>;
};

const SHA_RE = /^[0-9a-f]{64}$/;
const RENAME_RETRY = new Set(["EPERM", "EBUSY", "EACCES"]);
/** Tries in all, the first included: a rename held past the last one is an exhaustion, named as one. */
const RENAME_TRIES = 11;

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const codeOf = (e: unknown): string => (e instanceof Error && "code" in e && typeof e.code === "string" ? e.code : "");

async function sizeOf(file: string): Promise<number | undefined> {
  try {
    return (await stat(file)).size;
  } catch (e) {
    if (codeOf(e) === "ENOENT") return undefined;
    throw e;
  }
}

type Rename = (from: string, to: string) => Promise<void>;

/** The destination stayed held through every try. Distinct from a write that failed outright: the
 *  bytes were written and fsynced beside it, and something (an indexer, a reader, an antivirus
 *  scan) kept the address from taking them - the sentence says where, how often and for how long. */
class RenameExhausted extends Error {
  readonly file: string;
  constructor(file: string, tries: number, elapsedMs: number, last: unknown) {
    super(`${file} stayed held through ${tries} renames over ${elapsedMs} ms (last: ${codeOf(last) || String(last)})`, { cause: last });
    this.file = file;
  }
}

async function renameInto(tmp: string, file: string, mv: Rename, tries: number): Promise<void> {
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    try {
      await mv(tmp, file);
      return;
    } catch (e) {
      if (!RENAME_RETRY.has(codeOf(e))) throw e;
      if (attempt >= tries) throw new RenameExhausted(file, attempt, Date.now() - started, e);
      // Jittered, so a reader polling on a fixed beat does not meet every retry.
      await sleep(Math.min(400, 10 * 2 ** (attempt - 1)) * (0.5 + Math.random()));
    }
  }
}

/** The rename and its try count are seams for a test that must hold a destination on any platform. */
export type BlobStoreOptions = { readonly rename?: Rename; readonly renameTries?: number };

export function blobStore(root: string, o: BlobStoreOptions = {}): BlobStore {
  const mv = o.rename ?? rename;
  const tries = o.renameTries ?? RENAME_TRIES;
  const pathOf = (ref: BlobRef): Result<string> =>
    SHA_RE.test(ref.sha256)
      ? ok(path.join(root, ref.sha256.slice(0, 2), ref.sha256.slice(2)))
      : err("invalid", `blob: "${ref.sha256.slice(0, 80)}" is not a sha256 digest`);

  return {
    root,
    pathOf,
    async put(bytes, mime) {
      // The ref is a domain record; refuse a mime its schema would refuse
      // later, rather than mint a ref no reader can parse.
      if (!mimeSchema.safeParse(mime).success) return err("invalid", `blob: "${mime.slice(0, 80)}" is not a type/subtype mime`);
      const ref: BlobRef = { sha256: sha256(bytes), bytes: bytes.byteLength, mime };
      const target = pathOf(ref);
      if (!target.ok) return target;
      const file = target.value;
      const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
      try {
        // A file of the right size at a content address holds that content: the
        // only writer of the path is this function, and it renames whole files.
        if ((await sizeOf(file)) === ref.bytes) return ok(ref);
        await mkdir(path.dirname(file), { recursive: true });
        const fh = await open(tmp, "wx");
        try {
          await fh.writeFile(bytes);
          await fh.sync();
        } finally {
          await fh.close();
        }
        await renameInto(tmp, file, mv, tries);
        return ok(ref);
      } catch (e) {
        // The write error is the one to report; a failed cleanup (EPERM on a held temp) must not replace it.
        await rm(tmp, { force: true }).catch(() => undefined);
        if (e instanceof RenameExhausted) {
          // A racing writer of the same bytes may be what held the address: if it now holds the
          // right size, it holds this content (the invariant above), and the put succeeded.
          if ((await sizeOf(file).catch(() => /* drop: a size that cannot be read is not a landed blob; the exhaustion below is reported */ undefined)) === ref.bytes) return ok(ref);
          return err("unavailable", `blob: cannot write ${ref.sha256}: ${e.message}`, { cause: e });
        }
        return err("unavailable", `blob: cannot write ${ref.sha256}`, { cause: e });
      }
    },
    async has(ref) {
      const p = pathOf(ref);
      if (!p.ok) return false;
      try {
        return (await sizeOf(p.value)) === ref.bytes;
      } catch {
        return false; // a stat error we cannot read is "not there", never a rejection
      }
    },
    async read(ref) {
      const p = pathOf(ref);
      if (!p.ok) return p;
      let bytes: Uint8Array;
      try {
        bytes = await readFile(p.value);
      } catch (e) {
        if (codeOf(e) === "ENOENT") return err("not-found", `blob: ${ref.sha256} is not in ${root}`);
        return err("unavailable", `blob: cannot read ${ref.sha256}`, { cause: e });
      }
      if (sha256(bytes) !== ref.sha256) return err("internal", `blob: ${ref.sha256} on disk does not hash to its name; the file is damaged`);
      return ok(bytes);
    },
  };
}
