import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import type { Play } from "@gt/domain/gameRun";
import { SAVE_SLOTS, type GameSave, type Profile } from "@gt/domain/gameSave";

import { standing, type PlayerGame } from "../game.ts";
import { saveDoor, type SaveDoor } from "./door.ts";

// THE SLOTS (spark game-engine WP-B2), pure: what a play looks like as a save, which slot an autosave or a quick save takes,
// the order they are shown in, and the file a player carries them in.

export type SlotKind = keyof typeof SAVE_SLOTS;

export const slotIds = (kind: SlotKind): readonly string[] => Array.from({ length: SAVE_SLOTS[kind] }, (_, i) => (kind === "hand" ? String(i + 1) : `${kind}-${i + 1}`));
export const kindOf = (slot: string): SlotKind => (slot.startsWith("auto-") ? "auto" : slot.startsWith("quick-") ? "quick" : "hand");

/** `run`: the live run whose scenes the walk may stand on (spark dating-sim); absent on a written game. */
export function saveOf(g: PlayerGame, p: Play, slot: string, at: string, playMs: number, run?: string): GameSave | undefined {
  const here = standing(g, p);
  if (here === undefined) return undefined;
  return {
    v: 1,
    slug: g.slug,
    rev: g.updatedAt,
    slot,
    at,
    playMs: Math.round(playMs),
    screenId: here.screen.id,
    play: { walk: p.walk, ...(here.line === undefined ? {} : { lineId: here.line.id }), future: p.future, ...(p.rolls === undefined ? {} : { rolls: p.rolls }) },
    ...(run === undefined ? {} : { run }),
  };
}

const byNewest = (a: GameSave, b: GameSave): number => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
export const newestOf = (saves: readonly GameSave[]): GameSave | undefined => [...saves].sort(byNewest)[0];

/** The slot the next autosave or quick save takes: an empty one, else the oldest. `keep` are slots whose save this player
 *  cannot read (a newer version wrote it): never taken. */
export function nextSlot(saves: readonly GameSave[], kind: "auto" | "quick", keep: readonly string[] = []): string | undefined {
  const free = slotIds(kind).filter((id) => !keep.includes(id));
  const held = new Map(saves.map((s) => [s.slot, s]));
  return free.find((id) => !held.has(id)) ?? free.flatMap((id) => held.get(id) ?? []).sort(byNewest).at(-1)?.slot;
}

/** As the load page shows them: autosaves and quick saves newest first, then the player's own by number. */
export function inOrder(saves: readonly GameSave[]): readonly GameSave[] {
  const of = (k: SlotKind): GameSave[] => saves.filter((s) => kindOf(s.slot) === k);
  return [...of("auto").sort(byNewest), ...of("quick").sort(byNewest), ...of("hand").sort((a, b) => Number(a.slot) - Number(b.slot))];
}

/** The saves with one more, in place of its slot's. */
export const withSave = (saves: readonly GameSave[], one: GameSave): readonly GameSave[] => [...saves.filter((s) => s.slot !== one.slot), one];

/* ── the file ────────────────────────────────────────────────────────────── */

export type SaveFile = { readonly saves: readonly GameSave[]; readonly profile: Profile };

const FILE = "save file";

export const fileText = (slug: string, f: SaveFile): string => JSON.stringify({ v: 1, slug, saves: f.saves, profile: f.profile });

/** A file the player chose: every part read, or the first reason it cannot be. Never half taken. */
export async function readFile(slug: string, text: string): Promise<Result<SaveFile>> {
  try {
    const door = await saveDoor();
    const raw = door.parseSaveFile(text);
    return raw.ok ? partsOf(door, slug, raw.value) : raw;
  } catch (e) {
    // The door itself did not load.
    return err("unavailable", `${FILE}: ${errorMessage(e)}`, { cause: e });
  }
}

function partsOf(door: SaveDoor, slug: string, f: Readonly<Record<string, unknown>>): Result<SaveFile> {
  if (typeof f["v"] === "number" && f["v"] > 1) return err("unavailable", `${FILE}: written by a newer version of the player (${f["v"]}); this one reads 1`);
  if (!Array.isArray(f["saves"])) return err("invalid", `${FILE}: it holds no saves`);
  if (f["slug"] !== slug) return err("invalid", `${FILE}: its saves are of "${String(f["slug"])}", not of "${slug}"`);
  const saves: GameSave[] = [];
  for (const one of f["saves"] as readonly unknown[]) {
    const s = door.parseGameSave(one);
    if (!s.ok) return s;
    if (s.value.slug !== slug) return err("invalid", `${FILE}: slot ${s.value.slot} is of "${s.value.slug}", not of "${slug}"`);
    saves.push(s.value);
  }
  const profile = door.parseProfile(f["profile"]);
  return profile.ok ? ok({ saves, profile: { ...profile.value, slug } }) : profile;
}
