import { gzipSync } from "node:zlib";

import { beforeEach, describe, expect, it } from "vitest";

import { ARCHIVE_CAPS as SERVER_CAPS } from "../../lib/import/archive.ts";
import { ArchiveRefused, exportAccount, inspectArchive } from "../../lib/studioArchive.ts";
import { ARCHIVE_CAPS } from "../../lib/studioArchiveFormat.ts";
import { parseArchive } from "../../lib/studioArchiveRead.ts";
import { bytesOf, clearV1, seedV1 } from "./import-harness.ts";

// THE BROWSER'S ARCHIVE READER HOLDS THE SERVER'S BUDGET: the page verifies a file with
// `inspectArchive` before any server call, so a gzip bomb must be refused there, as `too-large`,
// the same code the route's reader gives, and before the stream is read to its end.

beforeEach(async () => {
  await clearV1();
});

const enc = (s: string) => new TextEncoder().encode(s);

async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return "accepted";
  } catch (e) {
    return e instanceof ArchiveRefused ? e.code : `threw ${String(e)}`;
  }
}

describe("the shared caps", () => {
  it("are one object for the server's reader and the browser's", () => {
    expect(SERVER_CAPS).toBe(ARCHIVE_CAPS);
  });
});

describe("an over-budget archive is refused as too-large", () => {
  const tiny = { bodyBytes: 1 << 20, plainBytes: 4096, lines: 3 };

  it("refuses inflated bytes past the budget, reading no further than the budget", async () => {
    const bomb = new Uint8Array(gzipSync(enc("x".repeat(200_000))));
    expect(await codeOf(() => parseArchive(bomb, 5, tiny))).toBe("too-large");
  });

  it("refuses more lines than the budget", async () => {
    const lines = Array.from({ length: 10 }, (_, i) => `{"n":${i}}`).join("\n");
    expect(await codeOf(() => parseArchive(enc(lines), 5, { ...tiny, lines: 0 }))).toBe("too-large");
  });

  it("refuses a body declared past the budget before reading it", async () => {
    expect(await codeOf(() => parseArchive(enc("{}"), 5, { ...tiny, bodyBytes: 1 }))).toBe("too-large");
  });

  it("refuses a stream that never breaks a line", async () => {
    let pulled = 0;
    const chunk = enc("y".repeat(1 << 20));
    const endless = new ReadableStream<Uint8Array>({
      pull(ctrl) {
        pulled++;
        ctrl.enqueue(chunk);
      },
    });
    const code = await codeOf(() => parseArchive(endless, 5, { ...tiny, plainBytes: 2 ** 40 }));
    expect(code).toBe("too-large");
    expect(pulled).toBeLessThan(64);
  });
});

describe("a normal archive still reads", () => {
  it("parses a whole account and its gzip", async () => {
    await seedV1("uid-a");
    const plain = await bytesOf(exportAccount("uid-a", { gzip: false }));
    expect(await codeOf(() => inspectArchive(new Blob([Buffer.from(plain)])))).toBe("accepted");
    expect(await codeOf(() => inspectArchive(new Blob([Buffer.from(gzipSync(plain))])))).toBe("accepted");
  });
});
