import type { Game } from "./game.ts";
import { NO_MUSIC, type TrackKind } from "./gameStaging.ts";

// SOUND AND POSES, for ./gameValidate.ts (spark game-engine WP-A): what the staging names and the game does not hold.
// The player passes over both in silence, so nothing but this says the rain never started. A pose is asked only of a
// role that has portraits: before any is drawn, every pose a line names is a wish the art job has yet to read.

// Spelled locally, not imported from ./gameValidate.ts (an import cycle); each kind is a member of FINDING_KINDS.
type Hit = { readonly kind: "unknown-track" | "unknown-pose"; readonly screenId?: string; readonly at?: string; readonly message: string };
type Emit = (screen: number, f: Hit) => void;

export function stagingFindings(g: Game, emit: Emit): void {
  const tracks = new Map<string, TrackKind>((g.tracks ?? []).map((t) => [t.id, t.kind]));
  const poses = new Map(g.roles.flatMap((r) => ((r.portraits ?? []).length === 0 ? [] : [[r.id, { name: r.name, held: new Set((r.portraits ?? []).map((p) => p.pose)) }] as const])));

  const track = (screen: number, screenId: string | undefined, at: string, who: string, id: string | undefined, kind: TrackKind): void => {
    if (id === undefined) return;
    const is = tracks.get(id);
    if (is === kind) return;
    emit(screen, {
      kind: "unknown-track",
      ...(screenId === undefined ? {} : { screenId }),
      at,
      message: is === undefined ? `${who} plays \`${id}\`, and the game has no such track.` : `${who} plays \`${id}\` as ${kind}, and it is a track of kind ${is}.`,
    });
  };

  for (const l of g.locations) track(-1, undefined, l.id, `Location \`${l.id}\``, l.music, "music");
  g.screens.forEach((s, i) => {
    const music = s.staging?.music;
    track(i, s.id, music ?? "", s.id, music === NO_MUSIC ? undefined : music, "music");
    track(i, s.id, s.staging?.sfx ?? "", s.id, s.staging?.sfx, "sfx");
    for (const l of s.lines) {
      track(i, s.id, l.id, `Line \`${l.id}\` on ${s.id}`, l.sfx, "sfx");
      const role = poses.get(l.roleId);
      if (l.pose !== undefined && role !== undefined && !role.held.has(l.pose))
        emit(i, { kind: "unknown-pose", screenId: s.id, at: l.id, message: `Line \`${l.id}\` on ${s.id} shows ${role.name} ${l.pose}, and there is no such portrait.` });
    }
  });
}
