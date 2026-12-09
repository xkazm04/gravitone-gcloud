import { err, ok, type Result } from "@gt/domain/errors";
import { isCast, NARRATOR, type Game, type Line, type Role, type Screen } from "@gt/domain/game";
import { penKey } from "@gt/domain/gamePen";
import type { VoiceFacts } from "@gt/domain/voiceCast";

import { mutateGame, type MutateOptions, type Saved } from "./store.ts";

// THE OWNER'S ACTS ON A GAME (spark games S2 WP4): what the Production Room's buttons do. Each is one `mutateGame` - the
// read and the write under the game's lock, through the door, answered with the validator's findings - and each refuses
// an id the game does not hold ("not-found"), a read-only game ("refused", mutateGame) and a stale `expectUpdatedAt`
// ("conflict", mutateGame). The agent proposes; these keep, drop and pick. None of them spends. A line edit leaves its
// takes in place: whether one still matches is ./takes.ts takeIsStale, derived, never stored.

const screenAt = (g: Game, id: string): Result<Screen> => {
  const s = g.screens.find((x) => x.id === id);
  return s === undefined ? err("not-found", `${g.slug} has no screen ${id}`) : ok(s);
};

const withScreen = (g: Game, s: Screen): Game => ({ ...g, screens: g.screens.map((x) => (x.id === s.id ? s : x)) });

const lineAt = (g: Game, s: Screen, id: string): Result<Line> => {
  const l = s.lines.find((x) => x.id === id);
  return l === undefined ? err("not-found", `${g.slug} has no line ${s.id}/${id}`) : ok(l);
};

const withLine = (s: Screen, l: Line): Screen => ({ ...s, lines: s.lines.map((x) => (x.id === l.id ? l : x)) });

/** The owner's pick among the agent's concepts: that one is picked, no other is. */
export function pickConcept(slug: string, conceptId: string, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g) => {
      if (!g.concepts.some((c) => c.id === conceptId)) return err("not-found", `${slug} has no concept ${conceptId}`);
      return ok({ ...g, concepts: g.concepts.map(({ picked: _p, ...c }) => (c.id === conceptId ? { ...c, picked: true as const } : c)) });
    },
    o,
  );
}

/**
 * Screens of several kept options merged by id, as the agent's "as if kept" findings read them (an option may restate
 * the `from` screen with its new choice). A screen two kept options both restate keeps the first's fields and gains the
 * other's choices; two choices with one id and different content are a conflict, not a silent pick.
 */
function mergeKept(held: readonly Screen[], options: readonly (readonly Screen[])[]): Result<readonly Screen[]> {
  const next = [...held];
  const at = new Map(next.map((s, i) => [s.id, i]));
  const restated = new Set<string>();
  for (const option of options) {
    for (const s of option) {
      const i = at.get(s.id);
      if (i === undefined) {
        at.set(s.id, next.length);
        next.push(s);
      } else if (!restated.has(s.id)) next[i] = s;
      else {
        const first = next[i] as Screen;
        const choices = [...first.choices];
        for (const c of s.choices) {
          const same = choices.find((x) => x.id === c.id);
          if (same === undefined) choices.push(c);
          else if (JSON.stringify(same) !== JSON.stringify(c)) return err("conflict", `two kept options give ${s.id} a different choice ${c.id}; keep one of them`);
        }
        next[i] = { ...first, choices };
      }
      restated.add(s.id);
    }
  }
  return ok(next);
}

/** The owner keeps one or more of a proposal's three options: their screens join the game, and `kept` records which. */
export function keepBranch(slug: string, proposalId: string, kept: readonly number[], o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g) => {
      const p = (g.proposals ?? []).find((x) => x.id === proposalId);
      if (p === undefined) return err("not-found", `${slug} has no branch proposal ${proposalId}`);
      if (p.kept !== undefined) return err("refused", `${proposalId} was kept already (option ${p.kept.map((k) => k + 1).join(", ")})`);
      const picks = [...new Set(kept)].sort((a, b) => a - b);
      if (picks.length === 0) return err("invalid", `keeping ${proposalId} names at least one of its options`);
      const bad = picks.find((k) => !Number.isInteger(k) || p.options[k] === undefined);
      if (bad !== undefined) return err("not-found", `${proposalId} has no option ${bad + 1}`);
      const screens = mergeKept(g.screens, picks.map((k) => p.options[k] ?? []));
      if (!screens.ok) return screens;
      return ok({ ...g, screens: screens.value, proposals: (g.proposals ?? []).map((x) => (x.id === proposalId ? { ...x, kept: picks } : x)) });
    },
    o,
  );
}

/** The owner drops a proposal not kept: it leaves the game. A kept one stays, since its screens are in the graph. */
export function dropBranch(slug: string, proposalId: string, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g) => {
      const p = (g.proposals ?? []).find((x) => x.id === proposalId);
      if (p === undefined) return err("not-found", `${slug} has no branch proposal ${proposalId}`);
      if (p.kept !== undefined) return err("refused", `${proposalId} was kept; its screens are in the game`);
      const rest = (g.proposals ?? []).filter((x) => x.id !== proposalId);
      const { proposals: _p, ...bare } = g;
      return ok(rest.length === 0 ? bare : { ...bare, proposals: rest });
    },
    o,
  );
}

/** The owner's pick among a screen's picture variants. */
export function pickVariant(slug: string, screenId: string, variantId: string, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g) => {
      const s = screenAt(g, screenId);
      if (!s.ok) return s;
      const image = s.value.image;
      if (image === undefined || !image.variants.some((v) => v.id === variantId)) return err("not-found", `${screenId} has no picture variant ${variantId}`);
      return ok(withScreen(g, { ...s.value, image: { ...image, picked: variantId } }));
    },
    o,
  );
}

/** The take a line plays. A stale take may be played: the owner hears it and decides. */
export function setActiveTake(slug: string, screenId: string, lineId: string, takeId: string, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g) => {
      const s = screenAt(g, screenId);
      if (!s.ok) return s;
      const l = lineAt(g, s.value, lineId);
      if (!l.ok) return l;
      if (!l.value.takes.some((t) => t.id === takeId)) return err("not-found", `${screenId}/${lineId} has no take ${takeId}`);
      return ok(withScreen(g, withLine(s.value, { ...l.value, active: takeId })));
    },
    o,
  );
}

/** A line's new words or direction (`direction: ""` clears it). Its takes stay; one that no longer matches reads stale. Each
 *  field edited is the owner's from now on (@gt/domain/gamePen): an agent rewrite of the screen, even from a read made before
 *  the edit, leaves it as the owner wrote it and hears `keptForOwner`, until it is handed back (./ways.ts handBackPen). */
export function editLine(slug: string, screenId: string, lineId: string, edit: { readonly text?: string; readonly direction?: string }, o: MutateOptions = {}): Promise<Result<Saved>> {
  const mark = (["text", "direction"] as const).filter((f) => edit[f] !== undefined).map((field) => penKey({ on: "line", screenId, id: lineId, field }));
  return mutateGame(
    slug,
    (g) => {
      if (edit.text === undefined && edit.direction === undefined) return err("invalid", `an edit of ${screenId}/${lineId} names its text or its direction`);
      const s = screenAt(g, screenId);
      if (!s.ok) return s;
      const l = lineAt(g, s.value, lineId);
      if (!l.ok) return l;
      const { direction: _d, ...bare } = l.value;
      const direction = edit.direction === undefined ? l.value.direction : edit.direction.trim() === "" ? undefined : edit.direction.trim();
      const next: Line = { ...bare, ...(edit.text === undefined ? {} : { text: edit.text.trim() }), ...(direction === undefined ? {} : { direction }) };
      return ok(withScreen(g, withLine(s.value, next)));
    },
    { ...o, own: { ...o.own, mark: [...(o.own?.mark ?? []), ...mark] } },
  );
}

export type VoiceCast = { readonly voiceId: string; readonly voice?: VoiceFacts; readonly characterId?: string; readonly dry?: boolean };

/** A role's cast voice with what it is and the engine it was chosen on, or the narrator's: the pick of a library voice, and
 *  the create job's ending for a designed one. A DRY round's stand-in is marked `voiceDry`, the real voice that replaces it
 *  drops the mark, and a stand-in never takes a real voice's place. */
export function castRole(slug: string, roleId: string, cast: VoiceCast, o: MutateOptions = {}): Promise<Result<Saved>> {
  return mutateGame(
    slug,
    (g) => {
      const held = roleId === NARRATOR ? g.narrator : g.roles.find((r) => r.id === roleId);
      if (held === undefined && roleId !== NARRATOR) return err("not-found", `${slug} has no role ${roleId}`);
      if (cast.dry === true && held !== undefined && isCast(held)) return err("refused", `${slug}: ${roleId} is cast in ${held.voiceId ?? "a voice"}; a dry round's stand-in does not replace it`);
      if (roleId === NARRATOR) {
        if (cast.voice === undefined) return err("invalid", `${slug}: the narrator's cast names no voice facts`);
        return ok({ ...g, narrator: { voiceId: cast.voiceId, voice: cast.voice, ...(cast.dry === true ? { voiceDry: true as const } : {}) } });
      }
      const voiced = ({ voiceDry: _d, voice: _v, ...r }: Role): Role => ({ ...r, voiceId: cast.voiceId, ...(cast.voice === undefined ? {} : { voice: cast.voice }), ...(cast.dry === true ? { voiceDry: true as const } : {}), ...(cast.characterId === undefined ? {} : { characterId: cast.characterId }) });
      return ok({ ...g, roles: g.roles.map((r) => (r.id === roleId ? voiced(r) : r)) });
    },
    o,
  );
}
