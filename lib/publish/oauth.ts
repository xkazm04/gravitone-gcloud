// GOOGLE OAUTH, REFRESH-TOKEN ONLY — the token provider the YouTube client
// spends in live mode. Server-only.
//
// PORTED FROM StatReel packages/publish/src/oauth.ts, and NARROWED. StatReel
// ran the whole installed-app dance (loopback redirect on 127.0.0.1, PKCE,
// tokens persisted in the OS keychain through an injected SecretStore). This
// repo has no keychain seam and no desktop shell to open a browser from, and
// the brief says so: "no keychain". So the consent step happens ONCE, outside
// the app, and its product — a refresh token — is handed in through the
// environment like every other vendor credential here (.env.example carries
// the how). What survives verbatim is the part that touches the wire: the
// token endpoint, the form body, the `invalid_grant` diagnosis, and the
// keep-the-old-refresh-token rule (oauth.ts refresh()). That narrowing still holds for the one
// legacy environment account; the channel fleet brought the loopback consent back (below), for
// the CLI only, so each channel account mints its own token.
//
// NOTHING HERE RUNS AT IMPORT TIME. `fromEnv()` reads three variables and
// returns null when any is missing — it never throws on an absent credential,
// because absence is a readiness state (channels.ts), not an error.

import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

export interface TokenProvider {
  getAccessToken(): Promise<string>;
}

const GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token";

/** The three variables that make YouTube live. Names only leave this module. */
export const YOUTUBE_ENV_VARS = ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"] as const;

export class OAuthError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "OAuthError";
  }
}

interface CachedToken {
  accessToken: string;
  /** epoch ms */
  expiresAt: number;
}

export interface RefreshTokenProviderOptions {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  tokenUri?: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export class RefreshTokenProvider implements TokenProvider {
  private cached: CachedToken | null = null;
  private refreshToken: string;

  constructor(private readonly opts: RefreshTokenProviderOptions) {
    this.refreshToken = opts.refreshToken;
  }

  /** null when any of the three variables is unset — absence, not failure. */
  static fromEnv(env: Readonly<Record<string, string | undefined>> = process.env, fetchImpl?: typeof fetch): RefreshTokenProvider | null {
    const [id, secret, refresh] = YOUTUBE_ENV_VARS.map((k) => env[k]?.trim());
    if (!id || !secret || !refresh) return null;
    return new RefreshTokenProvider({ clientId: id, clientSecret: secret, refreshToken: refresh, fetch: fetchImpl });
  }

  async getAccessToken(): Promise<string> {
    const now = (this.opts.now ?? Date.now)();
    // a minute of margin: a token that expires mid-chunk fails a request we already paid quota for
    if (this.cached && this.cached.expiresAt - 60_000 > now) return this.cached.accessToken;
    const body = new URLSearchParams({
      client_id: this.opts.clientId,
      client_secret: this.opts.clientSecret,
      grant_type: "refresh_token",
      refresh_token: this.refreshToken,
    });
    const res = await (this.opts.fetch ?? globalThis.fetch)(this.opts.tokenUri ?? GOOGLE_TOKEN_URI, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok || typeof json.access_token !== "string") {
      const code = typeof json.error === "string" ? json.error : `http_${res.status}`;
      // StatReel oauth.ts tokenRequest(): the one failure an owner hits weekly
      const hint =
        code === "invalid_grant"
          ? " (refresh token revoked or expired — an OAuth app in 'Testing' status issues 7-day refresh tokens; mint a new YOUTUBE_REFRESH_TOKEN)"
          : "";
      throw new OAuthError(`token request failed: ${code}${hint}`, code);
    }
    // Google may rotate the refresh token; keep the old one when it does not (oauth.ts refresh())
    if (typeof json.refresh_token === "string") this.refreshToken = json.refresh_token;
    this.cached = {
      accessToken: json.access_token,
      expiresAt: now + Number(json.expires_in ?? 3600) * 1000,
    };
    return this.cached.accessToken;
  }
}

// ── the installed-app consent (spark youtube-channel-fleet WP1) ──────────────
//
// THE FLEET NEEDS A REFRESH TOKEN PER CHANNEL, and the Playground recipe .env.example gives the
// one legacy account does not scale to a fleet: every channel would be a hand-copied secret,
// minted under scopes nobody checked, for a channel nobody named. So StatReel's loopback dance
// comes back, for the CLI only (`pipeline/publish.mts connect`) - RFC 8252's installed-app flow
// as StatReel ran it: a listener on 127.0.0.1, an ephemeral port, PKCE S256, a `state` the
// redirect must echo. What does NOT come back is the keychain: the token lands in
// ./accounts.ts's secrets file, the one place a per-channel token lives. `prompt=consent` every
// time, because Google issues a refresh token only on a consent - and the third scope
// (Analytics) means every channel consents afresh anyway. `select_account` beside it, because
// without it Google reused the signed-in session's DEFAULT channel and never showed the brand
// channel picker (measured 2026-11-21: the first live connect for @Gravitonetest came back as the
// operator's personal channel and verification refused it) - a fleet connects a different
// channel every time, so the picker is the step, not an option.

/** Upload, manage (captions, branding) and read Analytics - what every channel account consents to. */
export const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.force-ssl",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
] as const;

const GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/v2/auth";
const CONSENT_TIMEOUT_MS = 5 * 60_000;

export interface ConsentOptions {
  clientId: string;
  clientSecret: string;
  scopes: readonly string[];
  /** Handed the consent URL; the default prints it and tries the OS's browser (openInBrowser). */
  openUrl?: (url: string) => void;
  /** 0 (the default) = an ephemeral port the OS picks. */
  port?: number;
  timeoutMs?: number;
  /** A test's seams: the code exchange's wire, and where the consent page lives. */
  fetch?: typeof fetch;
  tokenUri?: string;
  authUri?: string;
}

export interface Consented {
  refreshToken: string;
  /** What the person actually granted - Google's granular consent lets them untick a scope. */
  scopes: string[];
}

const b64url = (b: Buffer): string => b.toString("base64url");

/**
 * Open `url` in the OS's browser, WITHOUT a shell: a consent URL is full of `&`, which cmd.exe
 * reads as a command separator - so `explorer.exe <url>` on Windows (one argv entry), `open` on
 * macOS, `xdg-open` elsewhere. Best effort: a box with no browser still has the printed URL.
 */
export function openInBrowser(url: string): void {
  if (!url.startsWith("https://")) return;
  const bin = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  try {
    const child = spawn(bin, [url], { detached: true, stdio: "ignore", windowsHide: true });
    child.on("error", () => undefined);
    child.unref();
  } catch {
    // the URL was printed; the person can paste it
  }
}

/** The consent URL for one run - exported so a test can read the parameters it sends. */
export function consentUrl(o: { clientId: string; scopes: readonly string[]; redirectUri: string; state: string; challenge: string; authUri?: string }): string {
  const q = new URLSearchParams({
    client_id: o.clientId,
    redirect_uri: o.redirectUri,
    response_type: "code",
    scope: o.scopes.join(" "),
    access_type: "offline",
    prompt: "select_account consent",
    state: o.state,
    code_challenge: o.challenge,
    code_challenge_method: "S256",
  });
  return `${o.authUri ?? GOOGLE_AUTH_URI}?${q.toString()}`;
}

function defaultOpen(url: string): void {
  console.error(`open this URL to consent:\n  ${url}`);
  openInBrowser(url);
}

/**
 * Run one consent and exchange its code for a refresh token. Settles once: a redirect whose
 * `state` is not this run's is refused (another page posting a code at our port), a denied
 * consent rejects with Google's own `error`, and five minutes without a redirect is a timeout.
 * The listener closes on every ending. The token goes to the caller and is never printed here.
 */
export async function consentLoopback(o: ConsentOptions): Promise<Consented> {
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const state = b64url(randomBytes(16));
  const timeoutMs = o.timeoutMs ?? CONSENT_TIMEOUT_MS;
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port ?? 0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (addr === null || typeof addr === "string") {
    server.close();
    throw new OAuthError("the consent listener has no port");
  }
  const redirectUri = `http://127.0.0.1:${addr.port}`;

  const code = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new OAuthError(`no consent within ${Math.round(timeoutMs / 1000)} s`, "timeout")), timeoutMs);
    const settle = (f: () => void) => {
      clearTimeout(timer);
      f();
    };
    server.on("request", (req, res) => {
      const u = new URL(req.url ?? "/", redirectUri);
      if (u.pathname !== "/") {
        res.writeHead(404).end();
        return;
      }
      const page = (status: number, text: string) => res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", Connection: "close" }).end(text);
      if (u.searchParams.get("state") !== state) {
        page(400, "state mismatch");
        settle(() => reject(new OAuthError("the consent redirect carried a state this run did not issue", "state_mismatch")));
        return;
      }
      const denied = u.searchParams.get("error");
      const got = u.searchParams.get("code");
      if (denied !== null || got === null) {
        page(400, denied ?? "no code");
        settle(() => reject(new OAuthError(`consent refused: ${denied ?? "no code in the redirect"}`, denied ?? "no_code")));
        return;
      }
      page(200, "Consent received. This tab can be closed.");
      settle(() => resolve(got));
    });
    (o.openUrl ?? defaultOpen)(consentUrl({ clientId: o.clientId, scopes: o.scopes, redirectUri, state, challenge, ...(o.authUri === undefined ? {} : { authUri: o.authUri }) }));
  }).finally(() => {
    server.closeAllConnections();
    server.close();
  });

  const res = await (o.fetch ?? globalThis.fetch)(o.tokenUri ?? GOOGLE_TOKEN_URI, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: verifier }).toString(),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = typeof json.error === "string" ? json.error : `http_${res.status}`;
    const why = typeof json.error_description === "string" ? ` (${json.error_description})` : "";
    throw new OAuthError(`code exchange failed: ${code}${why}`, code);
  }
  if (typeof json.refresh_token !== "string" || json.refresh_token === "") {
    // Google omits it when a grant already stands and no consent was shown; prompt=consent prevents that, so its absence is news
    throw new OAuthError("the code exchange returned no refresh token (remove the app at https://myaccount.google.com/permissions and connect again)", "no_refresh_token");
  }
  return { refreshToken: json.refresh_token, scopes: typeof json.scope === "string" ? json.scope.split(" ").filter(Boolean) : [] };
}
