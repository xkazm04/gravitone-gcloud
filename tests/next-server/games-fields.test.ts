import { describe, expect, it } from "vitest";

import type { Game, Screen } from "@gt/domain/game";

import { agentLocations, agentRoles, agentScreens } from "../../app/_server/mcp/tools/gamesShape.ts";

// AN AGENT'S REWRITE KEEPS WHAT IS NOT THE AGENT'S (spark game-engine E1-0): staging the owner set stays when the agent
// leaves it out, gives way when the agent sends its own, and clears on null; logic the agent leaves out is gone.

const SHA = "a".repeat(64);
const AT = "2026-12-08T10:00:00.000Z";
const held: Screen = {
  id: "s-1",
  title: "Lamp",
  happens: "x",
  locationId: "lamp",
  roleIds: ["ines"],
  lines: [{ id: "l1", roleId: "ines", text: "Who goes?", takes: [], pose: "afraid", beat: "shake" }],
  choices: [],
  next: [{ id: "on", to: "s-1" }],
  staging: { mood: "night", music: "fog" },
  image: { variants: [{ id: "v1", blobSha: SHA, prompt: "p", refs: [], at: AT }], picked: "v1" },
};
const G: Game = {
  slug: "lamp",
  title: "Lamp",
  concepts: [],
  flags: [],
  roles: [{ id: "ines", name: "Ines", card: "keeper", voiceId: "v", voiceDry: true, portraits: [{ pose: "neutral", blobSha: SHA, at: AT }] }],
  locations: [{ id: "lamp", name: "Lamp room", card: "brass", music: "fog", weather: "rain", plateSha: SHA }],
  screens: [held],
  createdAt: AT,
  updatedAt: AT,
};
const sent = { id: "s-1", title: "Lamp, later", happens: "y", locationId: "lamp", roleIds: ["ines"], lines: [{ id: "l1", roleId: "ines", text: "Who is there?" }], choices: [] };
const first = (r: ReturnType<typeof agentScreens>): Record<string, unknown> => {
  if (!r.ok) throw r.error;
  return r.value[0] as Record<string, unknown>;
};

describe("an agent's rewrite", () => {
  it("keeps the owner's staging, pose and beat, and the picture, when it leaves them out", () => {
    const s = first(agentScreens(G, [sent]));
    expect(s).toMatchObject({ title: "Lamp, later", staging: held.staging, image: held.image });
    expect(s["lines"]).toEqual([{ id: "l1", roleId: "ines", text: "Who is there?", takes: [], pose: "afraid", beat: "shake" }]);
    expect("next" in s).toBe(false);
  });
  it("sets its own staging, and clears with null", () => {
    expect(first(agentScreens(G, [{ ...sent, staging: { mood: "dream" } }]))["staging"]).toEqual({ mood: "dream" });
    expect("staging" in first(agentScreens(G, [{ ...sent, staging: null }]))).toBe(false);
  });
  it("keeps a role's voice and portraits and a place's music, weather and plate, and may not send a portrait", () => {
    expect(first(agentRoles(G, [{ id: "ines", name: "Ines", card: "older" }]))).toEqual({ ...G.roles[0], card: "older" });
    expect(first(agentLocations(G, [{ id: "lamp", name: "Lamp room", card: "dark" }]))).toEqual({ ...G.locations[0], card: "dark" });
    const r = agentRoles(G, [{ id: "ines", name: "Ines", card: "x", portraits: [] }]);
    expect(r.ok ? "" : r.error.code).toBe("refused");
  });
});
