import type { Line, Location, Role, Screen } from "@gt/domain/game";

// WHOSE EACH FIELD IS WHEN AN AGENT REWRITES A SCREEN, LINE, ROLE OR LOCATION (spark game-engine E1-0). Total over the
// type: a field added to the game and not named here does not compile, so none can be erased by an agent that never
// heard of it.
//
//   agent   the words and the graph. What the agent sends is what is held; a field it leaves out is gone.
//   shared  staging. The agent may set it and the owner may change it, so leaving it out keeps what is held; null clears it.
//   studio  drawn, recorded or cast. The agent may not send it, and what is held is always kept.

export type Whose = "agent" | "shared" | "studio";
type Fields<T> = Readonly<Record<keyof T, Whose>>;

export const SCREEN_FIELDS: Fields<Screen> = {
  id: "agent",
  title: "agent",
  happens: "agent",
  locationId: "agent",
  roleIds: "agent",
  lines: "agent",
  choices: "agent",
  ending: "agent",
  sets: "agent",
  next: "agent",
  timer: "agent",
  live: "agent",
  landmark: "agent",
  ask: "agent",
  staging: "shared",
  image: "studio",
};

export const LINE_FIELDS: Fields<Line> = {
  id: "agent",
  roleId: "agent",
  text: "agent",
  direction: "agent",
  when: "agent",
  pose: "shared",
  sfx: "shared",
  beat: "shared",
  takes: "studio",
  active: "studio",
};

export const ROLE_FIELDS: Fields<Role> = {
  id: "agent",
  name: "agent",
  card: "agent",
  characterId: "studio",
  voiceId: "studio",
  voice: "studio",
  voiceDry: "studio",
  sheetSha: "studio",
  portraits: "studio",
  heart: "agent",
};

export const LOCATION_FIELDS: Fields<Location> = {
  id: "agent",
  name: "agent",
  card: "agent",
  music: "shared",
  weather: "shared",
  plateSha: "studio",
};

const named = (fields: Readonly<Record<string, Whose>>, whose: Whose): readonly string[] => Object.keys(fields).filter((k) => fields[k] === whose);

/** The studio's fields the agent tried to send. */
export const studioSent = (fields: Readonly<Record<string, Whose>>, raw: Readonly<Record<string, unknown>>): readonly string[] => named(fields, "studio").filter((k) => k in raw);

/** The studio's fields something holds. */
export const studioHeld = (fields: Readonly<Record<string, Whose>>, was: object): readonly string[] => named(fields, "studio").filter((k) => Reflect.get(was, k) !== undefined);

/** What the agent sent, over what is held of the shared and the studio's fields. */
export function carried(fields: Readonly<Record<string, Whose>>, raw: Readonly<Record<string, unknown>>, was: object | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = { ...raw };
  for (const k of named(fields, "shared")) {
    if (out[k] === null) delete out[k];
    else if (out[k] === undefined && was !== undefined && Reflect.get(was, k) !== undefined) out[k] = Reflect.get(was, k);
  }
  if (was !== undefined) for (const k of studioHeld(fields, was)) out[k] = Reflect.get(was, k);
  return out;
}
