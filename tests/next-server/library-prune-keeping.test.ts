import { afterEach, expect, it } from "vitest";

import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { queryLibrary } from "@gt/kernel/library/query";
import { pruneFeed, upsertItems } from "@gt/kernel/library/write";

import { keeping } from "../../lib/library/project.ts";

// THE PRUNE ASKS A PREDICATE: an id under a prefix the feed could not read this sync survives the
// prune, an id neither read nor held is removed.

const open: Kernel[] = [];
afterEach(() => {
  for (const k of open.splice(0)) k.close();
});

const plate = (id: string) => ({
  item: {
    kind: "plate",
    id,
    title: id,
    state: "unjudged",
    collections: [],
    origin: "forge",
    rights: { use: "unknown" },
    source: "fixture",
    lineage: [{ kind: "run", id: "run-1" }],
    vocabulary: { station: "forge", styleId: "none", mechanism: "text" },
    at: "2026-10-01T00:00:00.000Z",
  } as never,
  meta: "text",
  extras: {},
  feed: "forge",
});

it("keeps an item under a held prefix and the ids read, and prunes the rest", () => {
  const k = openKernel(":memory:");
  if (!k.ok) throw k.error;
  open.push(k.value);
  const s = k.value.store;
  const ctx = { styleOf: () => undefined };
  const up = upsertItems(s, ["plate:forge:r1:a", "plate:forge:r2:a", "plate:forge:r3:a"].map(plate), ctx);
  if (!up.ok) throw up.error;
  const pruned = pruneFeed(s, "forge", keeping(["plate:forge:r1:a"], ["plate:forge:r2:"]));
  if (!pruned.ok) throw pruned.error;
  expect(pruned.value).toBe(1);
  const q = queryLibrary(s, { limit: 10 });
  if (!q.ok) throw q.error;
  expect(q.value.items.map((i) => i.id).sort()).toEqual(["plate:forge:r1:a", "plate:forge:r2:a"]);
});
