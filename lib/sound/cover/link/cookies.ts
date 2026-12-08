import { chmod, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

import { err, errorMessage, ok, type Result } from "@gt/domain/errors";
import { chromium, type Cookie } from "playwright";

import { canSpawnLocalBinaries } from "@/lib/deployment";
import { cdpAnswers, launchDetachedChrome } from "@/lib/suno/browser";

// THE OPERATOR'S YOUTUBE SESSION, FOR YT-DLP (spark playlist-mirror, 2026-12-05). After three songs of a playlist
// YouTube answered every download "Sign in to confirm you're not a bot". yt-dlp's own answer is the signed-in
// session's cookies, and on this box neither of its browser readers works: Chrome locks its cookie database while it
// runs (yt-dlp#7271) and Edge's cookies fail DPAPI decryption (yt-dlp#10927), both measured 2026-12-05.
//
// So, like the Leonardo and Suno profiles (lib/imaging/studio/browser.ts, lib/suno/browser.ts): a dedicated Chrome
// profile, ~/.youtube-chrome, with its debugging port (YOUTUBE_CDP, default 9337; Chrome 136+ refuses the port on
// the everyday profile). The operator signs in to YouTube there once. A run reads that profile's youtube.com and
// google.com cookies over CDP into a cookies.txt that only this user can read, hands it to yt-dlp, and deletes it.
//
// THE ONE RULE (lib/suno/browser.ts's): `browser.close()` on a CDP-attached browser closes the operator's Chrome,
// so it is never called; the socket is dropped and the window stays as it was. Opt-in only: nothing here runs
// unless the CLI is given --youtube-browser. The downloads then run as that Google account.

export const YOUTUBE_PROFILE_DIR = path.join(homedir(), ".youtube-chrome");
export const youtubeCdpPort = (env: Readonly<Record<string, string | undefined>> = process.env): number => {
  const n = Number(env["YOUTUBE_CDP"]?.trim() || 9337);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : 9337;
};

/** Cookies yt-dlp needs for YouTube: the site's own and the Google account's. */
const DOMAINS = /(^|\.)(youtube\.com|google\.com)$/;
/** A session that is signed in carries one of these (Google's account cookies). */
const SIGNED_IN = new Set(["SID", "__Secure-1PSID", "__Secure-3PSID", "LOGIN_INFO"]);

/** Netscape cookies.txt: the format `yt-dlp --cookies` reads. */
export function netscapeCookies(cookies: readonly Pick<Cookie, "name" | "value" | "domain" | "path" | "expires" | "secure" | "httpOnly">[]): string {
  const rows = cookies.map((c) => {
    const domain = c.httpOnly ? `#HttpOnly_${c.domain}` : c.domain;
    const sub = c.domain.startsWith(".") ? "TRUE" : "FALSE";
    const expires = c.expires > 0 ? Math.floor(c.expires) : 0;
    return [domain, sub, c.path || "/", c.secure ? "TRUE" : "FALSE", String(expires), c.name, c.value].join("\t");
  });
  return `# Netscape HTTP Cookie File\n${rows.join("\n")}\n`;
}

export const signedIn = (cookies: readonly Pick<Cookie, "name" | "domain">[]): boolean => cookies.some((c) => SIGNED_IN.has(c.name) && DOMAINS.test(c.domain.replace(/^\./, "")));

export type YouTubeCookies = { readonly file: string; readonly count: number; readonly remove: () => Promise<void> };

/** The profile's YouTube cookies in a temp cookies.txt. Launches the profile on youtube.com when nothing answers;
 *  a profile not signed in is refused in words, with the window left open to sign in. */
export async function youtubeCookies(o: { readonly env?: Readonly<Record<string, string | undefined>> } = {}): Promise<Result<YouTubeCookies>> {
  const port = youtubeCdpPort(o.env);
  if (!(await cdpAnswers(port))) {
    if (!canSpawnLocalBinaries()) return err("refused", "the YouTube profile's Chrome is not running and this machine may not launch it");
    try {
      await launchDetachedChrome("youtube browser", [`--user-data-dir=${YOUTUBE_PROFILE_DIR}`, `--remote-debugging-port=${port}`, "--no-first-run", "--no-default-browser-check", "https://www.youtube.com/"], port);
    } catch (e) {
      return err("unavailable", errorMessage(e));
    }
  }
  let all: Cookie[];
  try {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 10_000 });
    const ctx = browser.contexts()[0];
    all = ctx === undefined ? [] : await ctx.cookies();
  } catch (e) {
    return err("unavailable", `the YouTube profile's Chrome on port ${port} did not answer: ${errorMessage(e)}`);
  }
  const mine = all.filter((c) => DOMAINS.test(c.domain.replace(/^\./, "")));
  if (!signedIn(mine)) return err("refused", `the YouTube profile (${YOUTUBE_PROFILE_DIR}) is not signed in: sign in to YouTube in its Chrome window, then run again`);
  const file = path.join(tmpdir(), `gt-youtube-cookies-${process.pid}.txt`);
  await writeFile(file, netscapeCookies(mine), { encoding: "utf8", mode: 0o600 });
  await chmod(file, 0o600).catch(() => undefined /* drop: the write above already asks for 0600; this only tightens a file left under the same pid */);
  return ok({ file, count: mine.length, remove: () => rm(file, { force: true }) });
}
