// THE HEADLESS REEL ACTS (lib/reel/act.ts, pipeline/reel-act.mts): the /reels steps a CLI drives - over a TINY
// generated film (ffmpeg testsrc, 4 s desktop and 2 s phone, a sine bed), a temp reel root and a temp kernel, with
// the REAL release engines (mux, 2-pass encode, VMAF), because "release as I would press it" is the claim.
//
// Pinned: status names the stage and the next act as a command; an agent's keep is refused and leaves the stage
// where it was; the operator's keep moves the film to `sound`; a release launch without a token is a receipt that
// launched nothing; the token launches it and driving it here makes both copies with their bed, so the film waits
// at `release`; a second launch of an open job answers that job, never a second; the CLI's usage refusals exit 2.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const ROOT = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  const os = process.getBuiltinModule("node:os");
  const path = process.getBuiltinModule("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-reel-act-"));
  process.env["REELS_STORE_DIR"] = path.join(dir, "reels");
  process.env["PUBLISH_EXPORTS_DIR"] = path.join(dir, "exports");
  process.env["GRAVITONE_STORE_PATH"] = path.join(dir, "kernel.sqlite");
  process.env["PUBLISH_MODE"] = "dry";
  process.env["GRAVITONE_DRY_ONLY"] = "1";
  process.env["YOUTUBE_ACCOUNTS_DIR"] = path.join(dir, "youtube");
  process.env["YOUTUBE_CLIENT_ID"] = "cid";
  process.env["YOUTUBE_CLIENT_SECRET"] = "csecret";
  return dir;
});

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { Result } from "@gt/domain/errors";
import { openKernel, type Kernel } from "@gt/kernel/kernel";
import { listSlots } from "@gt/kernel/slots/read";

import { driveReelJob, launchReelJob } from "../../lib/producers/reel.ts";
import { reelSlotId } from "../../lib/producers/reelActs.ts";
import { addAccount, saveConnection } from "../../lib/publish/accounts.ts";
import { YOUTUBE_SCOPES } from "../../lib/publish/oauth.ts";
import { nextActOf, reelStatus, reelVerdict } from "../../lib/reel/act.ts";
import { probeMedia, sha256File } from "../../lib/reel/encode.ts";
import { withBed } from "../../lib/reel/film.ts";
import { parseState } from "../../lib/reel/state.ts";
import { FILM_DIR } from "../../lib/reel/types.ts";
import { importReel } from "../../pipeline/reel-import.mts";

const SRC = path.join(ROOT, "src");
const SLUG = "tiny-act";
const dir = path.join(ROOT, "reels", SLUG);
const filmDir = path.join(dir, FILM_DIR);
const OP = { kind: "operator", id: "reel-act" } as const;
const ff = (args: string[]): void => void execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const must = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.error;
  return r.value;
};
const words = <T>(r: Result<T>): string => (r.ok ? "ok" : `${r.error.code}: ${r.error.message}`);

let k: Kernel;

beforeAll(async () => {
  mkdirSync(SRC, { recursive: true });
  ff(["-f", "lavfi", "-i", "testsrc=size=320x180:rate=30:duration=4", "-pix_fmt", "yuv420p", path.join(SRC, "film-desktop.mp4")]);
  ff(["-f", "lavfi", "-i", "testsrc=size=180x320:rate=30:duration=2", "-pix_fmt", "yuv420p", path.join(SRC, "film-mobile.mp4")]);
  ff(["-f", "lavfi", "-i", "sine=frequency=440:duration=5", "-c:a", "aac", path.join(SRC, "bed.m4a")]);
  for (const page of ["reel.html", "reel-desktop.html"]) writeFileSync(path.join(SRC, page), "<!doctype html><script type=module src=./reel.js></script>");
  writeFileSync(path.join(SRC, "reel.js"), "window.REEL = { frames: 120 };");
  await importReel({ folder: SRC, slug: SLUG, title: "The Tiny Act", hook: "Who acts?", path: "A film released without a browser, by the owner on 22 November 2026.", shared: path.join(ROOT, "no-shared") });
  const bedFile = path.join(filmDir, "bed.m4a");
  writeFileSync(bedFile, readFileSync(path.join(SRC, "bed.m4a")));
  const state = parseState(JSON.parse(readFileSync(path.join(dir, "reel.json"), "utf8")));
  if (typeof state === "string") throw new Error(state);
  const bed = { file: "bed.m4a", seconds: (await probeMedia(bedFile)).seconds, sha: await sha256File(bedFile), attachedAt: "2026-11-22T12:00:00.000Z" };
  writeFileSync(path.join(dir, "reel.json"), JSON.stringify(withBed(state, bed, "2026-11-22T12:00:00.000Z"), null, 2));
  k = must(openKernel(path.join(ROOT, "kernel.sqlite"), { snapshotDir: ROOT }));
}, 180_000);

afterAll(() => {
  k?.close();
  rmSync(ROOT, { recursive: true, force: true });
});

describe("a film released without a browser", () => {
  it("status reads the stage, the bed and the next act as a command", async () => {
    const s = must(await reelStatus(SLUG, { store: k.store }));
    expect(s).toMatchObject({ stage: "review", bed: { file: "bed.m4a" }, copies: [], jobs: [], words: false });
    expect(s.next).toBe(nextActOf(SLUG, "review"));
    expect(s.next).toContain(`verdict ${SLUG} film keep --by operator`);
    expect(nextActOf(SLUG, "sound")).toContain(`launch ${SLUG} reel-release`);
  });

  it("an agent's keep is refused; the operator's keep moves the film to sound", async () => {
    expect(words(await reelVerdict(SLUG, { key: "film", verdict: "keep", by: "agent" }))).toBe(`refused: reel ${SLUG}: only an operator keeps the film stop`);
    expect(must(await reelStatus(SLUG, { store: k.store })).stage).toBe("review");
    expect(must(await reelVerdict(SLUG, { key: "film", verdict: "keep", by: "operator", who: "owner" }))).toEqual({ recorded: "written" });
    expect(must(await reelStatus(SLUG, { store: k.store })).stage).toBe("sound");
    expect(words(await reelVerdict(SLUG, { key: "release", verdict: "keep", by: "operator" }))).toBe(`not-found: reel ${SLUG}: there is nothing to judge at the release stop yet`);
  });

  it("a release is a receipt first, then launched by its token and driven here into two copies with the bed", async () => {
    const receipt = must(await launchReelJob("reel-release", SLUG, { mode: "dry", actor: OP, dryOnly: true, store: k.store }));
    if (receipt.kind !== "receipt") throw new Error(receipt.kind);
    expect(receipt.receipt.totals.usd).toBe(0);
    expect(must(await reelStatus(SLUG, { store: k.store })).jobs).toEqual([]);

    const launched = must(await launchReelJob("reel-release", SLUG, { mode: "dry", actor: OP, dryOnly: true, store: k.store, token: receipt.receipt.token }));
    if (launched.kind !== "launched") throw new Error(launched.kind);
    const twice = must(await launchReelJob("reel-release", SLUG, { mode: "dry", actor: OP, dryOnly: true, store: k.store }));
    expect(twice).toMatchObject({ kind: "existing", jobId: launched.jobId });

    const run = must(await driveReelJob(k.store, path.join(ROOT, "kernel.sqlite"), launched.jobId, { dryOnly: true }));
    expect(run.outcome).toBe("done");
    const s = must(await reelStatus(SLUG, { store: k.store }));
    expect(s.stage).toBe("release");
    expect(s.copies.map((c) => c.face)).toEqual(["desktop", "phone"]);
    expect(s.jobs).toMatchObject([{ kind: "reel-release", jobId: launched.jobId, state: "done" }]);
    for (const f of ["release-desktop.mp4", "release-phone.mp4"]) expect((await probeMedia(path.join(filmDir, f))).hasAudio, f).toBe(true);
    expect(s.next).toContain(`verdict ${SLUG} release keep --by operator --account <id>`);
  }, 240_000);

  it("a release keep on a channel account lands the phone copy as a Short and the desktop copy as a Video there; a card is refused first", async () => {
    must(addAccount({ handle: "Gravitonetest" }));
    must(addAccount({ handle: "NotYet" }));
    must(saveConnection("yt:gravitonetest", { channelId: "UCtest", title: "Gravitone test", refreshToken: "1//never-printed", scopes: [...YOUTUBE_SCOPES] }));
    const store = () => ({ ok: true as const, value: k.store });
    expect(words(await reelVerdict(SLUG, { key: "film", verdict: "reject", by: "operator", account: "@Gravitonetest", store }))).toBe("invalid: --account names the channel a kept release goes out on; only a release keep takes it");
    expect(words(await reelVerdict(SLUG, { key: "release", verdict: "keep", by: "operator", account: "yt:notyet", store }))).toBe("refused: yt:notyet is card, not connected (npx tsx pipeline/publish.mts connect NotYet)");
    expect(must(listSlots(k.store))).toEqual([]);
    expect(must(await reelStatus(SLUG, { store: k.store })).stage).toBe("release");

    const kept = must(await reelVerdict(SLUG, { key: "release", verdict: "keep", by: "operator", account: "@Gravitonetest", note: "calendar: youtube 2026-11-23T17:00:00.000Z", store }));
    expect(kept).toEqual({ recorded: "written", slots: [reelSlotId(SLUG, "desktop"), reelSlotId(SLUG, "phone")] });
    const slots = must(listSlots(k.store)).map((r) => [r.slot.id, r.slot.account, r.slot.youtubeKind, r.slot.at]);
    expect(slots).toEqual([
      [reelSlotId(SLUG, "desktop"), "yt:gravitonetest", "video", "2026-11-23T17:00:00.000Z"],
      [reelSlotId(SLUG, "phone"), "yt:gravitonetest", "short", "2026-11-23T17:00:00.000Z"],
    ]);
    expect(must(await reelStatus(SLUG, { store: k.store })).stage).toBe("released");
  }, 120_000);
});

describe("the CLI's door", () => {
  const cli = (...a: string[]): { status: number | null; err: string } => {
    const r = spawnSync(process.execPath, ["--import", "tsx", path.resolve("pipeline/reel-act.mts"), ...a], { encoding: "utf8", env: process.env });
    return { status: r.status, err: r.stderr };
  };

  it("refuses an unnamed verb, an unknown flag and a verdict nobody owns, with exit 2", () => {
    expect(cli().status).toBe(2);
    expect(cli("status", SLUG, "--bogus").status).toBe(2);
    const v = cli("verdict", SLUG, "film", "keep");
    expect(v.status).toBe(2);
    expect(v.err).toContain("say who with --by operator|agent");
  }, 60_000);
});
