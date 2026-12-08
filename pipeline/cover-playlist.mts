// COVER-PLAYLIST - a YouTube playlist mirrored through the cover route (docs/audio-cover.md, "A playlist"):
// each track downloaded as mp3, transcribed by SheetSage2 and rendered as five YuE2 takes on this box's ComfyUI,
// every take copied out as a 320 kbps mp3. The /cover-playlist skill wraps it. Logic in lib/sound/cover/playlist.ts.
//
//   npx tsx pipeline/cover-playlist.mts plan <playlist-url> [--out <dir>] --rights own|licensed|third-party-uncleared [--holder "<name>"]
//   npx tsx pipeline/cover-playlist.mts run <dir> --yes [--only 1,3,5] [--limit N] [--wait-min 240]
//   npx tsx pipeline/cover-playlist.mts status <dir>
//
//   plan    lists the playlist (default <dir>: foundry-out/cover-playlist/<list id>) (nothing downloaded) into <dir>/cover-playlist.json; a re-plan keeps every style.
//           The operator writes each track's `style` (and optional `lyrics`, `startS`, `endS`) there.
//   run     per track with a style: download, a cover record + its $0 receipt confirmed, the job driven on this
//           process (gpu.local's lease: a worker already driving it is waited on, up to --wait-min), takes -> mp3.
//           A track already exported is skipped; a failed one is retried as the same job.
//   add     one more video into a manifest as its next row (npx tsx pipeline/cover-playlist.mts add <dir> <video-url>
//           [--style "<text>"]); a video already in it is refused.
//   status  the manifest beside each cover's state - a read.
//
//   --youtube-browser  (plan and run) the dedicated Chrome profile ~/.youtube-chrome (port YOUTUBE_CDP, 9337), signed
//           in to YouTube once by the operator; its cookies go to yt-dlp in a temp file deleted at exit. The working
//           route on Windows, where yt-dlp cannot read Chrome's or Edge's own cookies (measured 2026-12-05).
//   --cookies-from-browser <browser>  (plan and run; or YTDLP_COOKIES_FROM_BROWSER / YTDLP_COOKIES in the env)
//           yt-dlp uses the operator's signed-in YouTube session - the answer to "Sign in to confirm you're not a
//           bot". Off unless given; the downloads then run as that Google account.
//
// Free: local models only, no vendor billed. --yes because it holds the card for minutes per track.
// THE REAL STORE (music-video.mts's rule): the covers land on /audio's cover desk. A rehearsal sets
// GRAVITONE_STORE_PATH and SOUND_STORE_DIR to temp paths first.
// Exit 0 ok · 1 a track failed · 2 usage.

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const argv = process.argv.slice(2);
const YES = argv.includes("--yes");
const args = argv.filter((a) => a !== "--yes");
const cmd = args[0];

function loadEnv(root: string) {
  for (const f of [".env", ".env.local"]) {
    const at = path.join(root, f);
    if (!fs.existsSync(at)) continue;
    for (const line of fs.readFileSync(at, "utf8").split(/\r?\n/)) {
      if (!line || line.startsWith("#") || !line.includes("=")) continue;
      const i = line.indexOf("=");
      const k = line.slice(0, i).trim();
      const v = line.slice(i + 1).trim();
      if (v && process.env[k] === undefined) process.env[k] = v;
    }
  }
}
process.env.NEXT_PUBLIC_GRAVITONE_DATA = "real";
loadEnv(ROOT);
// Opt-in only: the operator's signed-in browser session for yt-dlp (lib/sound/cover/link/youtube.ts ytdlpCookieArgs).
{
  const i = args.indexOf("--cookies-from-browser");
  if (i >= 0) {
    const v = args[i + 1];
    if (v === undefined || v.startsWith("--")) {
      console.error("cover-playlist: --cookies-from-browser needs a browser (firefox, chrome, edge, ...)");
      process.exit(2);
    }
    process.env.YTDLP_COOKIES_FROM_BROWSER = v;
    args.splice(i, 2);
  }
}
const CALLER_CWD = process.cwd();
process.chdir(ROOT);

function usage(msg?: string): never {
  if (msg) console.error(`cover-playlist: ${msg}\n`);
  console.error(
    "usage: npx tsx pipeline/cover-playlist.mts\n" +
      "  plan <playlist-url> [--out <dir>] --rights own|licensed|third-party-uncleared [--holder <name>]\n" +
      "  run <dir> --yes [--only 1,3] [--limit N] [--wait-min 240]\n" +
      "  add <dir> <video-url> [--style <text>]\n" +
      "  status <dir>",
  );
  process.exit(2);
}
function flag(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) usage(`--${name} needs a value`);
  return v;
}

const P = await import("../lib/sound/cover/playlist.ts");
const { readCover } = await import("../lib/sound/cover/store.ts");
const { exportWarning } = await import("../lib/sound/cover/rights.ts");

const log = (s: string) => console.log(s);

// --youtube-browser: the dedicated YouTube profile's session (lib/sound/cover/link/cookies.ts), read into a temp
// cookies.txt that is deleted when this process exits, however it exits.
const YT_BROWSER = args.includes("--youtube-browser");
if (YT_BROWSER) {
  args.splice(args.indexOf("--youtube-browser"), 1);
  if (cmd === "plan" || cmd === "run" || cmd === "add") {
    const { youtubeCookies } = await import("../lib/sound/cover/link/cookies.ts");
    const yc = await youtubeCookies();
    if (!yc.ok) {
      console.error(`cover-playlist: ${yc.error.message}`);
      process.exit(1);
    }
    process.env.YTDLP_COOKIES = yc.value.file;
    delete process.env.YTDLP_COOKIES_FROM_BROWSER;
    process.on("exit", () => fs.rmSync(yc.value.file, { force: true }));
    for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => process.exit(130));
    log(`youtube: the signed-in profile's ${yc.value.count} cookies, for this run only`);
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function plan(): Promise<number> {
  const url = args[1] ?? usage("plan needs a playlist link");
  const outRaw = flag("out");
  const rights = flag("rights") ?? usage("plan needs --rights: own, licensed or third-party-uncleared (no default)");
  if (!P.isRights(rights)) usage(`--rights must be own, licensed or third-party-uncleared, not ${rights}`);
  const holder = flag("holder");
  const parsed = P.parsePlaylistUrl(url);
  if (!parsed.ok) usage(parsed.error.message);
  const out = outRaw === undefined ? path.join(ROOT, "foundry-out", "cover-playlist", parsed.value.listId) : path.resolve(CALLER_CWD, outRaw);
  const listed = await P.listPlaylist(parsed.value.url);
  if (!listed.ok) {
    console.error(listed.error.message);
    return 1;
  }
  const prev = await P.readManifest(out);
  const m = P.mergeListing(prev, { url: parsed.value.url, listId: parsed.value.listId, rights, ...(holder ? { holder } : {}), listedAt: new Date().toISOString() }, listed.value);
  await P.writeManifest(out, m);
  log(`${m.tracks.length} tracks -> ${path.join(out, P.MANIFEST)}`);
  for (const t of m.tracks) log(`  ${String(t.n).padStart(2)}  ${fmt(t.durationS)}  ${t.style ? "style" : "     "}  ${t.title}${(t.durationS ?? 0) > 360 && t.endS === undefined ? "   (first 360 s)" : ""}`);
  const warn = exportWarning(rights);
  if (warn !== undefined) log(`\n${warn}`);
  return 0;
}

const fmt = (s?: number) => (s === undefined ? "  ?  " : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`);

async function run(): Promise<number> {
  if (!YES) usage("run holds the GPU for minutes per track: add --yes");
  const out = path.resolve(CALLER_CWD, args[1] ?? usage("run needs the folder plan wrote"));
  let m = (await P.readManifest(out)) ?? usage(`no ${P.MANIFEST} in ${out}: run plan first`);
  const only = flag("only")?.split(",").map((s) => Number(s.trim()));
  const limit = flag("limit") === undefined ? Infinity : Number(flag("limit"));
  const waitMs = Number(flag("wait-min") ?? 240) * 60_000;

  const { soundKernel, driveProducer, OPERATOR } = await import("../lib/producers/sound.ts");
  const { coverProducer, launchCover } = await import("../lib/producers/cover.ts");
  const { dryOnlyFrom } = await import("@gt/kernel/dryrun");
  const { ok } = await import("@gt/domain/errors");
  const store = soundKernel().store;
  const dryOnly = dryOnlyFrom(process.env);

  const save = async (n: number, patch: Partial<import("../lib/sound/cover/playlist.ts").PlaylistTrack>, drop: readonly string[] = []) => {
    m = { ...m, tracks: m.tracks.map((t) => (t.n !== n ? t : (Object.fromEntries(Object.entries({ ...t, ...patch }).filter(([k]) => !drop.includes(k))) as typeof t))) };
    await P.writeManifest(out, m);
  };

  let failed = 0;
  let done = 0;
  for (const t0 of m.tracks) {
    if (only !== undefined && !only.includes(t0.n)) continue;
    if (done >= limit) break;
    const why = P.notReady(t0);
    if (why !== undefined) {
      log(`#${t0.n} skip: ${why} - ${t0.title}`);
      continue;
    }
    if ((t0.exported?.length ?? 0) > 0) {
      log(`#${t0.n} done already (${t0.exported?.length} takes) - ${t0.title}`);
      continue;
    }
    done++;
    const t1 = Date.now();
    log(`#${t0.n} ${t0.title}`);
    const fail = async (msg: string) => {
      failed++;
      log(`  failed: ${msg}`);
      await save(t0.n, { error: msg.slice(0, 2000) });
    };
    const c0 = await P.coverFor(out, m, t0);
    if (!c0.ok) {
      await fail(c0.error.message);
      // YouTube's sign-in check holds for every video from this address for a while; asking for the next sixteen
      // only keeps it on (measured 2026-12-04: after three downloads, all sixteen refused, still refused minutes on).
      if (/confirm you.re not a bot|Sign in to confirm/i.test(c0.error.message)) {
        log(`  YouTube asks for sign-in: stopping here. Run again later${process.env.YTDLP_COOKIES_FROM_BROWSER || process.env.YTDLP_COOKIES ? "" : ", or with --youtube-browser"}; finished tracks are skipped.`);
        break;
      }
      continue;
    }
    await save(t0.n, { coverId: c0.value.id }, ["error"]);
    const t = m.tracks.find((x) => x.n === t0.n) ?? t0;
    let c = c0.value;
    log(`  cover ${c.id} · ${Math.round(c.source.durationS)} s · ${c.state}`);
    if (c.state === "draft" || c.state === "failed") {
      const sec = P.sectionOf(t, c.source.durationS);
      if (!sec.ok) {
        await fail(sec.error.message);
        continue;
      }
      const planned = { id: c.id, startS: sec.value.startS, endS: sec.value.endS, style: t.style, lyrics: t.lyrics };
      const o = { mode: "live" as const, actor: OPERATOR, dryOnly };
      const first = await launchCover(store, planned, o);
      if (!first.ok) {
        await fail(first.error.message);
        continue;
      }
      if (first.value.kind === "receipt") {
        log(`  receipt ${first.value.receipt.token.slice(0, 12)} · $0 · section ${sec.value.startS}-${Math.round(sec.value.endS)} s`);
        const conf = await launchCover(store, planned, { ...o, token: first.value.receipt.token });
        if (!conf.ok) {
          await fail(conf.error.message);
          continue;
        }
        if (conf.value.kind !== "launched" && conf.value.kind !== "existing") {
          await fail(`the launch answered ${conf.value.kind}`);
          continue;
        }
      }
    }
    const jobId = `job:cover:${c.id}`;
    const drive = await driveProducer(coverProducer({ store: () => ok(store) }), [jobId], { dryOnly });
    const rep = drive.reports[0]?.report;
    if (rep !== undefined && !rep.ok) log(`  drive: ${rep.error.message}`);
    if (drive.stopped !== undefined) log(`  ${drive.stopped} - waiting for the other driver`);
    // Whoever drove it (this process or the worker), the record says when it is over.
    const until = Date.now() + waitMs;
    for (;;) {
      c = (await readCover(c.id)) ?? c;
      if (c.state !== "queued" && c.state !== "rendering") break;
      if (Date.now() > until) break;
      await sleep(30_000);
    }
    if (c.state === "queued" || c.state === "rendering") {
      await fail(`still ${c.state} after ${Math.round(waitMs / 60_000)} min; run again to collect`);
      continue;
    }
    const ex = await P.exportTakes(out, t, c);
    if (!ex.ok) {
      await fail(ex.error.message);
      continue;
    }
    const bad = c.takes.filter((k) => k.state === "failed");
    // A job that failed before any take (the transcribe step) leaves no sentence on the record: point at the job.
    const failure = bad.length > 0 ? bad.map((k) => `take ${k.n}: ${k.error ?? "failed"}`).join(" | ") : c.state === "failed" ? `the cover job failed before a take - ${jobId} in Runs, or ComfyUI's history, has the sentence` : "";
    await save(t0.n, { exported: ex.value, ...(failure === "" ? {} : { error: failure.slice(0, 2000) }) }, failure === "" ? ["error"] : []);
    log(`  ${ex.value.length} takes -> ${path.join(out, P.trackFolder(t))} · ${Math.round((Date.now() - t1) / 1000)} s${c.state === "failed" ? ` · cover failed` : ""}`);
    if (ex.value.length === 0) failed++;
  }
  log(`\n${done} tracks run, ${failed} failed`);
  return failed > 0 ? 1 : 0;
}

async function add(): Promise<number> {
  const out = path.resolve(CALLER_CWD, args[1] ?? usage("add needs the folder plan wrote"));
  const raw = args[2] ?? usage("add needs a video link");
  const m = (await P.readManifest(out)) ?? usage(`no ${P.MANIFEST} in ${out}: run plan first`);
  const { parseYouTubeUrl, canonicalYouTubeUrl } = await import("../lib/sound/cover/link/youtube.ts");
  const link = parseYouTubeUrl(raw);
  if (!link.ok) usage(link.error.message);
  const listed = await P.listPlaylist(canonicalYouTubeUrl(link.value.id));
  if (!listed.ok) {
    console.error(listed.error.message);
    return 1;
  }
  const first = listed.value[0];
  if (first === undefined) return 1;
  const { n: _n, ...row } = first;
  const next = P.addTrack(m, row, flag("style") ?? "");
  if (!next.ok) {
    console.error(next.error.message);
    return 1;
  }
  await P.writeManifest(out, next.value);
  const t = next.value.tracks[next.value.tracks.length - 1];
  log(`#${t?.n} ${fmt(t?.durationS)} ${t?.title}${t?.style ? "" : " - no style yet"}`);
  return 0;
}

async function status(): Promise<number> {
  const out = path.resolve(CALLER_CWD, args[1] ?? usage("status needs the folder plan wrote"));
  const m = (await P.readManifest(out)) ?? usage(`no ${P.MANIFEST} in ${out}`);
  log(`${m.url} · rights ${m.rights} · ${m.tracks.length} tracks`);
  for (const t of m.tracks) {
    const c = t.coverId === undefined ? undefined : await readCover(t.coverId);
    const state = c === undefined ? (t.style ? "ready" : "no style") : `${c.state} ${c.takes.filter((k) => k.state === "done").length}/5`;
    log(`  ${String(t.n).padStart(2)}  ${state.padEnd(14)} ${t.exported?.length ? `${t.exported.length} mp3` : "     "}  ${t.title}${t.error ? `\n        ${t.error}` : ""}`);
  }
  return 0;
}

const code = cmd === "add" ? await add() : cmd === "plan" ? await plan() : cmd === "run" ? await run() : cmd === "status" ? await status() : usage();
process.exit(code);
