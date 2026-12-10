// The scout-wing request caps in @gt/producers mirror the CLI's caps in lib/foundry/scout (a package
// cannot import lib), so the pair is pinned here: change one side and this fails.

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { MUSE_REQUEST_MAX, SCOUT_REQUEST_MAX } from "@gt/producers/scout-ideas/define";

import { MUSE_MAX_IDEA_CAP } from "../../lib/foundry/scout/muse.ts";
import { MAX_IDEA_CAP } from "../../lib/foundry/scout/types.ts";

describe("scout idea caps", () => {
  it("the scout request cap equals the CLI cap", () => {
    expect(SCOUT_REQUEST_MAX).toBe(MAX_IDEA_CAP);
  });
  it("the muse request cap equals the CLI cap", () => {
    expect(MUSE_REQUEST_MAX).toBe(MUSE_MAX_IDEA_CAP);
  });
});
