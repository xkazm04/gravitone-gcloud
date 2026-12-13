// PRODUCTION-MIX - a /scout production's mix from the shell (spark audio-control WP3): the same lib functions the mix lane's
// Server Actions and the agent door's `gt_mix` call (lib/producers/productionMix.ts), as the operator `cli`.
//
//   node pipeline/production-mix.mts read   <productionId>                       the plan as the cut lays it, and the store's effects
//   node pipeline/production-mix.mts set    <productionId> --json '<MixPatch>'   merge a patch (@gt/domain/production.mix)
//   node pipeline/production-mix.mts place  <productionId> <takeId> <startS>     a sound-store effect on the cut clock
//   node pipeline/production-mix.mts remix  <productionId> [--confirm <token>] [--dry]
//                                                                               the remix's receipt; with its token, the launch
//
// The store: `--store <file>`, else GRAVITONE_STORE_PATH (lib/kernelProcess.ts kernel()). A remix is local ffmpeg, $0; it
// lands as a cut on the Board. GRAVITONE_DRY_ONLY=1 keeps every launch dry.
//
//   Exit 0 ok · 1 refused by the door (its sentence on stderr) · 2 usage or could not run.
//
// PLAIN `node`: lib-hooks gives this process what Next gives the server.

import "./lib-hooks.mts";

const args = process.argv.slice(2);
const value = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name: string): boolean => args.includes(name);
const positional = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && ["--store", "--json", "--confirm"].includes(args[i - 1] ?? "")));

const USAGE = "usage: production-mix.mts (read <id> | set <id> --json '<MixPatch>' | place <id> <takeId> <startS> | remix <id> [--confirm <token>] [--dry]) [--store <file>]";
const ACTOR = { kind: "operator", id: "cli" } as const;

async function main(): Promise<number> {
  const [verb, id, ...rest] = positional;
  if (verb === undefined || id === undefined || !["read", "set", "place", "remix"].includes(verb)) {
    console.error(USAGE);
    return 2;
  }
  const { openKernel } = await import("@gt/kernel/kernel");
  const { kernel } = await import("../lib/kernelProcess.ts");
  const { parseAt } = await import("@gt/domain/door");
  const { mixPatchSchema } = await import("@gt/domain/production.mix");
  const { productionIdSchema } = await import("@gt/domain/production");
  const { dryOnlyFrom } = await import("@gt/kernel/dryrun");
  const mix = await import("../lib/producers/productionMix.ts");
  const storeArg = value("--store");
  const opened = storeArg === undefined ? kernel() : openKernel(storeArg);
  if (!opened.ok) {
    console.error(opened.error.message);
    return 2;
  }
  const store = opened.value.store;
  const pid = parseAt("production id", productionIdSchema, id);
  if (!pid.ok) {
    console.error(pid.error.message);
    return 2;
  }
  const out = (r: { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly error: { readonly message: string } }): number => {
    if (!r.ok) {
      console.error(r.error.message);
      return 1;
    }
    console.log(JSON.stringify(r.value, null, 2));
    return 0;
  };

  if (verb === "read") {
    const plan = await mix.resolveMixPlan(store, pid.value);
    if (!plan.ok) return out(plan);
    const sfx = await mix.sfxCandidates(40);
    return sfx.ok ? out({ ok: true, value: { plan: plan.value, sfx: sfx.value } }) : out(sfx);
  }
  if (verb === "set") {
    const raw = value("--json");
    if (raw === undefined) {
      console.error(USAGE);
      return 2;
    }
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch (e) {
      console.error(`--json is not JSON: ${e instanceof Error ? e.message : String(e)}`);
      return 2;
    }
    const patch = parseAt("mix patch", mixPatchSchema, json);
    if (!patch.ok) return out(patch);
    return out(await mix.writeMix(store, pid.value, patch.value, ACTOR));
  }
  if (verb === "place") {
    const [takeId, start] = rest;
    const startS = Number(start);
    if (takeId === undefined || start === undefined || !Number.isFinite(startS)) {
      console.error(USAGE);
      return 2;
    }
    return out(await mix.placeSfx(store, pid.value, { takeId, startS }, ACTOR));
  }
  const token = value("--confirm");
  return out(await mix.requestRemix(store, { id: pid.value, mode: flag("--dry") ? "dry" : "live", by: ACTOR.id, actor: ACTOR, dryOnly: dryOnlyFrom(process.env), ...(token === undefined ? {} : { token }) }));
}

process.exitCode = await main();
