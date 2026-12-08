import "fake-indexeddb/auto";

import { expect, it } from "vitest";

import { STUDIO_DB_NAME } from "../../lib/fixtures/mode.ts";
import { readStep } from "../../lib/steps/index.ts";
import { STEPS_STORE } from "../../lib/studioDb.ts";

// A steps store that opened WITHOUT its by-project index is named at the first operation, as
// `missing-store`, rather than failing later in deleteProject with an IndexedDB error naming nothing.

it("names a steps store that has no by-project index", async () => {
  // The database as an older build left it: at the live version, the store present, the index absent.
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(STUDIO_DB_NAME, 5);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STEPS_STORE, { keyPath: "id" });
    };
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
    req.onerror = () => reject(req.error);
  });
  const r = await readStep("p-index", "research");
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.trouble.kind).toBe("missing-store");
  expect(r.trouble.message).toContain("by-project");
});
