// THE MIX'S CLOSED SETS AND BOUNDS (spark audio-control), zod-free so a client component can import them
// (./production.mix.ts carries the schemas and re-exports these).

/** The cleanup chain a clip is put through. `scene` is arm d (tone + small room), the line default, never re-tuned;
 *  `natural` is no tone and no room, the effect default; `distant` is arm d's off-screen reading. */
export const MIX_PRESETS = ["scene", "dry", "distant", "radio", "deessed", "natural"] as const;
export type MixPreset = (typeof MIX_PRESETS)[number];
export const MIX_CLIP_KINDS = ["line", "sfx"] as const;
export type MixClipKind = (typeof MIX_CLIP_KINDS)[number];

/** The bounds every writer (screen, MCP, CLI) is held to. */
export const MIX_LIMITS = {
  gainDb: { min: -24, max: 12 },
  pan: { min: -1, max: 1 },
  offsetMs: { min: -2000, max: 2000 },
  startS: { min: 0, max: 600 },
  duckRatio: { min: 1, max: 20 },
  duckAttackMs: { min: 1, max: 200 },
  duckReleaseMs: { min: 50, max: 2000 },
  bedDb: { min: -30, max: 0 },
  lufs: { min: -24, max: -10 },
  tpDb: { min: -3, max: -0.5 },
  clips: 32,
} as const;

/** `line:<roleId>` for a cast role's line, `sfx:<n>` for a placed effect. */
export const MIX_CLIP_ID_RE = /^(line:[A-Za-z0-9_.:-]{1,120}|sfx:[0-9]{1,4})$/;
