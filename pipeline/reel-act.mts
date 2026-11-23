// REEL-ACT - the /reels/<slug> steps without a browser (2026-11-22, the owner: "a headless API so you can
// release similarly as I would press in UI ... we will use this headless path in the future").
//
//   npx tsx pipeline/reel-act.mts status <slug>                                   [--json]
//        the stage, the bed, the copies, the latest job of each kind, and the next act as a command
//   npx tsx pipeline/reel-act.mts verdict <slug> film|release keep|reject|drop   --by operator|agent
//        [--reason <r>]... [--note "..."] [--who <id>] [--account <yt:id|@handle>] [--json]
//        a release keep with --account lands the phone copy as a Short and the desktop copy as a Video on that
//        connected channel (as `publish.mts draft` would); without it, on the legacy environment account
//   npx tsx pipeline/reel-act.mts launch <slug> <reel-data|reel-author|reel-render|reel-release>
//        [--live] [--token <t>] [--drive] [--json]
//        without --token: the receipt (lines, price, the token) and nothing launched; with the token: launched,
//        and --drive runs it to its end on this process (the worker's rules) instead of waiting for a worker
//   npx tsx pipeline/reel-act.mts reject <slug> --by operator [--reason <r>] [--who <id>] [--dry] [--json]
//        the canvas's Reject and /reels' drop (lib/reel/reject.ts): the film stop's drop or the reel's rejected mark,
//        its prompts kept, every media file and its exports-root copies deleted and recorded, its slots cancelled;
//        --dry prints what it would delete and touches nothing
//   npx tsx pipeline/reel-act.mts drive <jobId>                                  [--json]
//        (a /reels/new moodboard job too: job:reel-moodboard:<thread>:<n>)
//        run one queued reel job on this process (a launch whose worker is not running)
//
//   --store <file>  the kernel store (default as the app: GRAVITONE_STORE_PATH, else foundry-out/gravitone.sqlite)
//   Exit 0 done · 1 refused, stale, not found or the job failed · 2 usage.
//
// THE SAME CALLS THE SCREEN MAKES, minus the HTTP: lib/reel/act.ts says which and why. pipeline/ may not import
// app/ (tests/golden-path/no-app-imports.probe.spec.ts), so the Server Actions' bodies are reached in lib/, not here.
//
// THE RECEIPT IS TWO INVOCATIONS ON PURPOSE. Every job is priced before it runs (CLAUDE.md "Spend"), a release as
// much as a seat's turn: the first call prints what the second will do and the token that confirms exactly that.
// A dry job differs from a live one only at the seat (lib/producers/reel.ts header), so a release - zero-priced
// local tools - launches dry and still makes the copies; --live is for a job whose seat spends.
//
// `--by` IS REQUIRED ON EVERY VERDICT (pipeline/decide.mts, the same rule): an agent's act is never recorded as the
// operator's because nobody said otherwise, and decideReelStop refuses a keep that is not the operator's.

import "./lib-hooks.mts";

import path from "node:path";

const args = process.argv.slice(2);
const VERBS = ["status", "verdict", "launch", "reject", "drive"] as const;
type Verb = (typeof VERBS)[number];
const VALUED = new Set(["--store", "--by", "--who", "--reason", "--note", "--token", "--account"]);
const FLAGS = new Set(["--json", "--live", "--drive", "--dry"]);

const positional = args.filter((a, i) => !a.startsWith("--") && !VALUED.has(args[i - 1] ?? ""));
const values = (name: string): string[] => args.flatMap((a, i) => (a === name && args[i + 1] !== undefined ? [args[i + 1] ?? ""] : []));
const value = (name: string): string | undefined => values(name)[0];
const json = args.includes("--json");

function usage(why: string): never {
  console.error(`reel-act: ${why}\nusage: npx tsx pipeline/reel-act.mts <${VERBS.join("|")}> <slug|jobId> ... [--json] [--store <file>]`);
  process.exit(2);
}

const verb = positional[0];
if (!VERBS.some((v) => v === verb)) usage(verb === undefined ? "name a verb" : `unknown verb ${verb}`);
const unknown = args.filter((a, i) => a.startsWith("--") && (VALUED.has(a) ? args[i + 1] === undefined : !FLAGS.has(a)));
if (unknown.length > 0) usage(`unknown or valueless flag: ${unknown.join(" ")}`);
const target = positional[1];
if (target === undefined) usage(`${verb} needs a ${verb === "drive" ? "job id" : "reel slug"}`);

// Read when the kernel opens, so set before anything below loads it.
const storeArg = value("--store");
if (storeArg !== undefined) process.env["GRAVITONE_STORE_PATH"] = path.resolve(storeArg);

const { ok } = await import("@gt/domain/errors");
const { dryOnlyFrom } = await import("@gt/kernel/dryrun");
const { closeKernel, kernel, storeLocation } = await import("../lib/kernelStore.ts");
const { driveReelJob, launchReelJob, REEL_JOB_KINDS } = await import("../lib/producers/reel.ts");
const { reelStatus, reelVerdict } = await import("../lib/reel/act.ts");
const { rejectReel } = await import("../lib/reel/reject.ts");

type Out = { readonly code: 0 | 1; readonly doc: unknown; readonly lines: readonly string[] };

function emit(o: Out): never {
  closeKernel();
  if (json) process.stdout.write(`${JSON.stringify(o.doc, null, 2)}\n`);
  else for (const l of o.lines) (o.code === 0 ? console.log : console.error)(l);
  process.exit(o.code);
}

const failed = (e: { readonly code: string; readonly message: string }): Out => ({ code: 1, doc: { error: e.message, code: e.code }, lines: [`reel-act: ${e.code}: ${e.message}`] });

const k = kernel();
if (!k.ok) emit(failed(k.error));
const store = k.value.store;

async function drive(jobId: string): Promise<Out> {
  // A /reels/new moodboard (job:reel-moodboard:<thread>:<n>) drives through its own producer, under the same rules.
  const r = jobId.startsWith("job:reel-moodboard:") ? await (await import("../lib/producers/reelMoodboard.ts")).driveMoodboardJob(store, storeLocation(), jobId, { dryOnly: dryOnlyFrom(process.env) }) : await driveReelJob(store, storeLocation(), jobId, { dryOnly: dryOnlyFrom(process.env) });
  if (!r.ok) return failed(r.error);
  const end = r.value;
  const good = end.outcome === "done";
  return { code: good ? 0 : 1, doc: { jobId, outcome: end.outcome, ...(end.reason === undefined ? {} : { reason: end.reason }) }, lines: [`${jobId}: ${end.outcome}${end.reason === undefined ? "" : ` - ${end.reason}`}`] };
}

async function run(v: Verb, slug: string): Promise<Out> {
  if (v === "drive") return drive(slug);

  if (v === "status") {
    const s = await reelStatus(slug, { store });
    if (!s.ok) return failed(s.error);
    const r = s.value;
    const lines = [
      `${r.slug} - ${r.title}`,
      `  stage   ${r.stage}`,
      `  bed     ${r.bed === undefined ? "-" : `${r.bed.file} ${r.bed.seconds.toFixed(1)} s`}`,
      ...(r.copies.length === 0 ? ["  copies  -"] : r.copies.map((c) => `  copy    ${c.face} ${c.seconds.toFixed(0)} s ${(c.bytes / 1e6).toFixed(1)} MB${c.vmaf === undefined ? "" : ` vmaf ${c.vmaf.toFixed(1)}`}`)),
      `  words   ${r.words ? "film/publish.json" : "- (derived from the idea on a release keep)"}`,
      ...r.jobs.map((j) => `  job     ${j.jobId} ${j.state}${j.error === undefined ? "" : ` - ${j.error}`}`),
      `  next    ${r.next}`,
    ];
    return { code: 0, doc: r, lines };
  }

  if (v === "verdict") {
    const key = positional[2];
    const word = positional[3];
    if (key !== "film" && key !== "release") usage("verdict needs the stop: film or release");
    if (word !== "keep" && word !== "reject" && word !== "drop") usage("verdict needs keep, reject or drop");
    const by = value("--by");
    if (by !== "operator" && by !== "agent") usage("a verdict is somebody's: say who with --by operator|agent");
    const note = value("--note");
    const who = value("--who");
    const account = value("--account");
    const d = await reelVerdict(slug, { key, verdict: word, by, reasons: values("--reason"), ...(note === undefined ? {} : { note }), ...(who === undefined ? {} : { who }), ...(account === undefined ? {} : { account }), store: () => ok(store) });
    if (!d.ok) return failed(d.error);
    const slots = d.value.slots ?? [];
    return { code: 0, doc: d.value, lines: [`${slug} ${key} ${word}: ${d.value.recorded}`, ...slots.map((s) => `  slot ${s}`)] };
  }

  if (v === "reject") {
    const by = value("--by");
    if (by !== "operator" && by !== "agent") usage("a reject is somebody's: say who with --by operator");
    const reason = value("--reason");
    const who = value("--who");
    const r = await rejectReel(slug, { by, dry: args.includes("--dry"), store, ...(reason === undefined ? {} : { reason }), ...(who === undefined ? {} : { who }) });
    if (!r.ok) return failed(r.error);
    const x = r.value;
    const lines = [
      `${slug} reject${x.dry ? " (dry)" : ""}: ${x.recorded}, ${x.deleted.length} deleted, ${(x.bytes / 1e9).toFixed(2)} GB, ${x.kept} kept`,
      ...x.deleted.map((d) => `  ${x.dry ? "would delete" : "deleted"} ${d.file} ${(d.bytes / 1e6).toFixed(1)} MB`),
      ...x.slots.map((s) => `  ${x.dry ? "would cancel" : "cancelled"} slot ${s}`),
    ];
    return { code: 0, doc: x, lines };
  }

  const kind = REEL_JOB_KINDS.find((x) => x === positional[2]);
  if (kind === undefined) usage(`launch needs a job kind: ${REEL_JOB_KINDS.join(", ")}`);
  const token = value("--token");
  const l = await launchReelJob(kind, slug, {
    mode: args.includes("--live") ? "live" : "dry",
    actor: { kind: "operator", id: value("--who") ?? "reel-act" },
    dryOnly: dryOnlyFrom(process.env),
    store,
    ...(token === undefined ? {} : { token }),
  });
  if (!l.ok) return failed(l.error);
  const a = l.value;
  if (a.kind === "existing") {
    const lines = [`${kind} is already open for ${slug}: ${a.jobId} (${a.state})`];
    return args.includes("--drive") && a.state === "queued" ? drive(a.jobId) : { code: 0, doc: a, lines };
  }
  if (a.kind === "receipt" || a.kind === "stale") {
    const r = a.kind === "receipt" ? a.receipt : a.fresh;
    const lines = [
      ...(a.kind === "stale" ? ["the token is stale: the receipt changed since it was read, nothing launched; the fresh one:"] : []),
      `${kind} ${slug} (${r.mode}): ${r.lines.length} step(s), ~${Math.round(r.totals.seconds)} s, $${r.totals.usd.toFixed(2)}${r.totals.unpriced > 0 ? ` + ${r.totals.unpriced} unpriced` : ""}`,
      ...r.lines.map((x) => `  ${x.key}  ${x.lane}  ${x.provider}  ~${Math.round(x.seconds)} s`),
      `confirm: npx tsx pipeline/reel-act.mts launch ${slug} ${kind}${r.mode === "live" ? " --live" : ""} --token ${r.token} --drive`,
    ];
    return { code: a.kind === "stale" ? 1 : 0, doc: a, lines };
  }
  if (!args.includes("--drive")) return { code: 0, doc: a, lines: [`launched ${a.jobId}: a running worker takes it, or: npx tsx pipeline/reel-act.mts drive ${a.jobId}`] };
  console.error(`launched ${a.jobId}; driving it here`);
  return drive(a.jobId);
}

emit(await run(verb as Verb, target));
