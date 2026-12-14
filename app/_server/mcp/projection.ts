import "server-only";

import { z } from "zod";

import { MCP_FAMILIES, PROJECTION_MODES, type McpAnnotations, type McpFamily, type ProjectionMode } from "@gt/domain/mcp";

import type { McpToolSpec } from "./op.ts";
import { familyAnnotations, opsOf, REGISTRY } from "./registry.ts";

// THE PROJECTION - how the one registry (./registry.ts) is published (catalog-projection-modes).
//
//   family     ten routing tools, `gt_read`, `gt_launch`, `gt_job`, `gt_spend`, `gt_songlab`, `gt_release`, `gt_canvas`,
//              `gt_games`, `gt_trees`, `gt_mix`, each taking
//              `{op, ...args}`; its inputSchema is the ops' doors as one JSON-Schema `oneOf`
//              discriminated by `op`, its annotations the most severe of its ops'. The default:
//              a model choosing among five tools reads five descriptions.
//   operation  one tool per op, `gt_<family>_<op>`, its inputSchema that op's door alone.
//
// Either way a call resolves to the SAME row and its handler gets the SAME args, so the result and
// the ledger events cannot differ by projection. The mode is read ONCE, when this module loads,
// from GRAVITONE_MCP_PROJECTION (server-only; never spelled in a client module - check:bundle).

export const PROJECTION_VAR = "GRAVITONE_MCP_PROJECTION";

function modeFrom(raw: string | undefined): ProjectionMode {
  if (raw === undefined || raw.trim() === "") return "family";
  const v = raw.trim();
  if ((PROJECTION_MODES as readonly string[]).includes(v)) return v as ProjectionMode;
  console.error(`[mcp] ${PROJECTION_VAR}="${v}" is not ${PROJECTION_MODES.join("|")}; publishing the family projection`);
  return "family";
}

export const PROJECTION: ProjectionMode = modeFrom(process.env[PROJECTION_VAR]);

export type JsonSchema = { readonly [k: string]: unknown };

/** One tool as tools/list publishes it (MCP 2025-06-18 Tool). */
export type PublishedTool = {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly annotations: McpAnnotations;
};

const FAMILY_WORDS: { readonly [F in McpFamily]: { readonly title: string; readonly lead: string } } = {
  // Trimmed for the audio studio's ops (spark audio-agent-studio S2): lead + op names fit DESCRIPTION_MAX.
  read: { title: "Read the studio", lead: "Reads." },
  launch: { title: "Compose and launch", lead: "Launches; paid live asks to spend." },
  job: { title: "Act on jobs", lead: "Pause, resume, retry, reorder, re-route or cancel a job; acknowledge a held lane." },
  spend: { title: "Spend requests", lead: "Spend requests this token filed, and the operator's verdicts." },
  // The YuE2 song lab (spark yue2-song-lab): renders, scores, post-chains and blind pairs; never a verdict.
  // A release's packaging (spark studio-to-release): read it with what the session knows, propose field values.
  release: { title: "Releases", lead: "A release's packaging: read it with what the conversation knows; propose field values the operator accepts or dismisses." },
  // The scout canvas conversation (spark canvas-agent): the person's turns, the map projected small, an answer.
  canvas: { title: "Scout canvas", lead: "The scout canvas conversation: read the person's turns and the map, answer with places, media, tallies and proposals they accept." },
  // The music rubric's song trees (2026-11-23): read, place, start, send back, group same titles.
  trees: { title: "Song trees", lead: "The music song trees: read songs and loose tracks, place a track under another, start a song, send one back, group same titles." },
  // A part's view and its op log (tiger S2): the editors' own ops, at a rev, under the token's name.
  edit: { title: "Edit a part", lead: "A part's view and its op log: read it, edit it at a rev, undo this token's own op, read a cut's credentials. Nothing here spends." },
  songlab: { title: "Song lab", lead: "YuE2 song lab, $0: render, list scored takes, post-chain, queue blind pairs, draw a knockout, answer the owner's directions." },
  // Decision-story games (spark games): an outside agent writes the graph and prices art and lines; the owner picks and pays.
  games: { title: "Games", lead: "Story games." },
  // A /scout production's mix (spark audio-control): lines, effects, bus; a lay-only remix over the last cut. Never spends.
  mix: { title: "Production mix", lead: "A /scout production's mix, $0: read the plan and placeable effects, write levels, pan, nudges, presets and the bus, place an effect, remix over the last cut." },
};

const familyName = (f: McpFamily): string => `gt_${f}`;
const opName = (s: McpToolSpec): string => `gt_${s.family}_${s.op}`;

function schemaOf(input: z.ZodObject): { [k: string]: unknown } {
  const { $schema: _drop, ...rest } = z.toJSONSchema(input, { io: "input", unrepresentable: "any" }) as { [k: string]: unknown };
  return rest;
}

function familySchema(f: McpFamily): JsonSchema {
  const ops = opsOf(f);
  const oneOf = ops.map((s) => {
    const js = schemaOf(s.input);
    const props = typeof js["properties"] === "object" && js["properties"] !== null ? js["properties"] : {};
    const required = Array.isArray(js["required"]) ? (js["required"] as unknown[]) : [];
    return { ...js, type: "object", properties: { op: { const: s.op }, ...props }, required: ["op", ...required] };
  });
  return { type: "object", properties: { op: { type: "string", enum: ops.map((s) => s.op) } }, required: ["op"], oneOf };
}

function familyDescription(f: McpFamily): string {
  return `${FAMILY_WORDS[f].lead} op: ${opsOf(f)
    .map((s) => s.op)
    .join(", ")}.`;
}

/** The tools a projection publishes, built once per mode. */
const BUILT = new Map<ProjectionMode, readonly PublishedTool[]>();
export function toolsOf(mode: ProjectionMode): readonly PublishedTool[] {
  const hit = BUILT.get(mode);
  if (hit !== undefined) return hit;
  const tools: readonly PublishedTool[] =
    mode === "family"
      ? MCP_FAMILIES.map((f) => ({ name: familyName(f), title: FAMILY_WORDS[f].title, description: familyDescription(f), inputSchema: familySchema(f), annotations: familyAnnotations(f) }))
      : REGISTRY.map((s) => ({ name: opName(s), title: s.title, description: s.description, inputSchema: { ...schemaOf(s.input), type: "object" }, annotations: s.annotations }));
  BUILT.set(mode, tools);
  return tools;
}

/** A tools/call resolved: the row and the args its door reads, or why the name or op is unknown. */
export type Resolved = { readonly ok: true; readonly spec: McpToolSpec; readonly args: unknown } | { readonly ok: false; readonly message: string };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function resolveCall(mode: ProjectionMode, name: string, args: unknown): Resolved {
  const known = (): string => toolsOf(mode)
    .map((t) => t.name)
    .join(", ");
  if (mode === "operation") {
    const spec = REGISTRY.find((s) => opName(s) === name);
    return spec === undefined ? { ok: false, message: `unknown tool "${name}"; known: ${known()}` } : { ok: true, spec, args: args ?? {} };
  }
  const family = MCP_FAMILIES.find((f) => familyName(f) === name);
  if (family === undefined) return { ok: false, message: `unknown tool "${name}"; known: ${known()}` };
  const ops = opsOf(family);
  const raw = isRecord(args) ? args : {};
  const op = raw["op"];
  const spec = ops.find((s) => s.op === op);
  if (spec === undefined) return { ok: false, message: `${name}: unknown op ${JSON.stringify(op ?? null)}; known ops: ${ops.map((s) => s.op).join(", ")}` };
  const { op: _op, ...rest } = raw;
  return { ok: true, spec, args: rest };
}

/** The tool name a row is called by under a projection (for a refusal that names the surface). */
export const toolNameOf = (mode: ProjectionMode, s: McpToolSpec): string => (mode === "family" ? `${familyName(s.family)} ${s.op}` : opName(s));
