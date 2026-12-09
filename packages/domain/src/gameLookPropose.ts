import { parseAt } from "./door.ts";
import { err, ok, type Result } from "./errors.ts";
import type { Game } from "./game.ts";
import { LOOK_MAX, LOOK_ROUND_MAX, type ArtStyle, type GameLook, type HudStyle, type LookOrigin, type ShellStyle } from "./gameLook.ts";
import { artStyleSchema, hudStyleSchema, shellStyleSchema } from "./gameLook.schema.ts";
import { SHELL_MAX } from "./gameShell.ts";

// THE AGENT'S THREE LOOKS, APPENDED (spark games S3 WP-L2), pure: what `gt_games look_propose` does to a game's look
// under the store's lock (app/_server/mcp/tools/gamesLook.ts, through lib/games/store.ts mutateGame). The owner says
// "three HUD styles", "three art styles" or "three shells" (./gameShell.ts); the agent answers with exactly three, and they join the look as one round.
//
// WHOSE THEY ARE IS THE DOOR'S WORD, NOT THE CALLER'S. Each item is stamped `origin: "agent"` and the round it came in
// (one past the highest round of that kind the look holds; the first is round 1), whatever the caller sent; an id is
// minted when absent (`hud-r2-1`). What the agent may not carry is refused by name: a `parent` (a tuned copy is the
// owner's), an ornament or a sample (drawn later, on receipts the owner confirms). Then each item passes the door
// (./gameLook.schema.ts): the curated faces, the bounds, the colours, a shell's stylesheet - and a refusal names the item and the path.
//
// RE-ASKING REPLACES NOTHING. The owner compares across rounds, so a round is appended. When the look would pass its
// budget (24 HUD, 12 art, 9 shells), room is made oldest first: stand-ins, then the agent's earlier rounds. Never
// dropped: the owner's items, the picked one, a proposal a tuned HUD names as its parent, an item with something drawn
// (an ornament, a sample), and this round's three. Every item dropped comes back named in `dropped`; when there is no
// room even so, the round is refused and nothing is written.

/** A proposal is exactly this many. */
export const LOOK_PROPOSAL = 3;

export const LOOK_KINDS = ["hud", "art", "shell"] as const;
export type LookKind = (typeof LOOK_KINDS)[number];

export type LookDropped = { readonly id: string; readonly name: string; readonly origin: LookOrigin; readonly round?: number };

export type LookProposed = {
  readonly game: Game;
  readonly kind: LookKind;
  readonly round: number;
  /** The three ids, in the order sent. */
  readonly ids: readonly string[];
  readonly names: readonly string[];
  readonly dropped: readonly LookDropped[];
};

type Item = HudStyle | ArtStyle | ShellStyle;

const KIND_WORD: Readonly<Record<LookKind, string>> = { hud: "HUD style", art: "art style", shell: "shell" };
const MAX: Readonly<Record<LookKind, number>> = { hud: LOOK_MAX.hud, art: LOOK_MAX.art, shell: SHELL_MAX.held };
/** What an agent's item may not carry, per kind, and why. */
const HELD: Readonly<Record<LookKind, readonly (readonly [string, string])[]>> = {
  hud: [
    ["parent", "a tuned copy is the owner's"],
    ["ornaments", "ornaments are drawn on receipts the owner confirms"],
  ],
  art: [
    ["sampleSha", "a sample is drawn on a receipt the owner confirms"],
    ["sampleScreenId", "a sample is drawn on a receipt the owner confirms"],
    ["sampleDry", "a sample is drawn on a receipt the owner confirms"],
  ],
  shell: [],
};

const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The round this proposal is: one past the highest of its kind the look holds. */
export const nextRound = (items: readonly Item[]): number => items.reduce((m, x) => Math.max(m, x.round ?? 0), 0) + 1;

/** `<kind>-r<round>-<n>`, bumped past any id held. */
function mintId(kind: LookKind, round: number, n: number, taken: ReadonlySet<string>): string {
  const base = `${kind}-r${round}-${n}`;
  if (!taken.has(base)) return base;
  for (let k = 2; ; k++) if (!taken.has(`${base}-${k}`)) return `${base}-${k}`;
}

/** The agent's items through the door, stamped: origin `agent`, this round, an id when absent. */
export function agentLookItems(kind: LookKind, raws: readonly unknown[], round: number, held: readonly Item[]): Result<readonly Item[]> {
  if (raws.length !== LOOK_PROPOSAL) return err("invalid", `look_propose: a proposal is exactly ${LOOK_PROPOSAL} ${KIND_WORD[kind]}s; ${raws.length} came`);
  const taken = new Set(held.map((x) => x.id));
  const out: Item[] = [];
  for (const [i, raw] of raws.entries()) {
    const door = `${KIND_WORD[kind]} ${i + 1}`;
    if (!isRecord(raw)) return err("invalid", `${door}: an item is an object`);
    for (const [key, why] of HELD[kind]) if (key in raw) return err("refused", `${door}: leave \`${key}\` out; ${why}`);
    const given = typeof raw["id"] === "string" ? raw["id"] : undefined;
    if (given !== undefined && taken.has(given)) return err("conflict", `${door}: the look already holds ${given}; send another id, or none and one is minted`);
    const id = given ?? mintId(kind, round, i + 1, taken);
    const stamped = { ...raw, id, origin: "agent", round };
    const p: Result<Item> = kind === "hud" ? parseAt(door, hudStyleSchema, stamped) : kind === "art" ? parseAt(door, artStyleSchema, stamped) : parseAt(door, shellStyleSchema, stamped);
    if (!p.ok) return p;
    taken.add(id);
    out.push(p.value);
  }
  return ok(out);
}

/** Which held items may make room, oldest first: stand-ins, then the agent's earlier rounds. */
function droppable(kind: LookKind, held: readonly Item[], l: GameLook): readonly Item[] {
  const picked = { hud: l.pickedHud, art: l.pickedArt, shell: l.pickedShell }[kind];
  const parents = new Set((l.hud ?? []).flatMap((h) => (h.parent === undefined ? [] : [h.parent])));
  const drawn = (x: Item): boolean => ("ornaments" in x && x.ornaments !== undefined) || ("sampleSha" in x && x.sampleSha !== undefined);
  const free = held.filter((x) => x.id !== picked && !parents.has(x.id) && !drawn(x));
  const standIns = free.filter((x) => x.origin === "stand-in");
  const earlier = free
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.origin === "agent")
    .sort((a, b) => (a.x.round ?? 0) - (b.x.round ?? 0) || a.i - b.i)
    .map(({ x }) => x);
  return [...standIns, ...earlier];
}

/** The agent's three appended to the look as one round; room made as the header says, or the round refused. */
export function proposeLookIn(g: Game, l: GameLook, kind: LookKind, raws: readonly unknown[]): Result<LookProposed> {
  const held: readonly Item[] = l[kind] ?? [];
  const round = nextRound(held);
  if (round > LOOK_ROUND_MAX) return err("refused", `${g.slug}: the look counts to round ${LOOK_ROUND_MAX}`);
  const items = agentLookItems(kind, raws, round, held);
  if (!items.ok) return items;
  const max = MAX[kind];
  const over = held.length + items.value.length - max;
  const room = over > 0 ? droppable(kind, held, l).slice(0, over) : [];
  if (room.length < over) {
    return err("refused", `${g.slug}: the look holds ${held.length} of ${max} ${KIND_WORD[kind]}s and only ${room.length} can make room; the owner's, the picked, a tuned HUD's parent and anything drawn are kept`);
  }
  const gone = new Set(room.map((x) => x.id));
  const next = [...held.filter((x) => !gone.has(x.id)), ...items.value];
  const look: GameLook = { ...l, [kind]: next };
  return ok({
    game: { ...g, look },
    kind,
    round,
    ids: items.value.map((x) => x.id),
    names: items.value.map((x) => x.name),
    dropped: room.map((x) => ({ id: x.id, name: x.name, origin: x.origin, ...(x.round === undefined ? {} : { round: x.round }) })),
  });
}
