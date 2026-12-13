import { randomBytes } from "node:crypto";
import express, { type Express, type Response } from "express";
import { authenticate, clientIp, type FailLimiter } from "./auth.js";
import { appConfigured, type Config } from "./config.js";
import { tokenRequest, type FetchFn } from "./pinterest.js";
import type { Store } from "./store.js";

export const SCOPES =
  "user_accounts:read,boards:read,boards:read_secret,boards:write,boards:write_secret,pins:read,pins:read_secret,pins:write,pins:write_secret";
const STATE_TTL_MS = 10 * 60_000;
const COOKIE = "pmcp_oauth";

/** Liest ein Cookie aus dem Header, ohne Abhängigkeit. */
function readCookie(header: string | undefined, name: string): string {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function page(res: Response, status: number, title: string, body: string): void {
  res
    .status(status)
    .set({
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://www.pinterest.com",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    })
    .send(
      `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
        `<title>${esc(title)}</title><style>body{font:16px system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#222}` +
        `input{width:100%;padding:.5rem;margin:.25rem 0 1rem;box-sizing:border-box}button{padding:.5rem 1rem}` +
        `fieldset{margin:1.5rem 0}.err{color:#a00}</style></head><body><h1>${esc(title)}</h1>${body}</body></html>`,
    );
}

const forms = (c: Config) => {
  const hint = appConfigured(c) ? "" : `<p class="err">Pinterest-App noch nicht eingerichtet.</p>`;
  return (
    hint +
    `<form method="post" action="/connect"><fieldset><legend>Mit Pinterest verbinden</legend>` +
    `<label>API-Key<input type="password" name="api_key" autocomplete="off" required></label>` +
    `<button type="submit">Weiter zu Pinterest</button></fieldset></form>` +
    `<form method="post" action="/connect/manual"><fieldset><legend>Redirect-Adresse einfügen</legend>` +
    `<p>Falls Pinterest nach der Freigabe eine Fehlerseite zeigt: komplette Adresse aus der Browserzeile hier einfügen.</p>` +
    `<label>API-Key<input type="password" name="api_key" autocomplete="off" required></label>` +
    `<label>Adresse<input type="text" name="redirect_url" autocomplete="off" required></label>` +
    `<button type="submit">Verbinden</button></fieldset></form>`
  );
};

class OAuthFail extends Error {}

export function registerOAuth(
  app: Express,
  deps: { config: Config; store: Store; limiter: FailLimiter; fetchImpl?: FetchFn },
): void {
  const { config, store, limiter } = deps;
  const f = deps.fetchImpl ?? fetch;
  const states = new Map<string, { userId: string; nonce: string; expires: number }>();
  const form = express.urlencoded({ extended: false, limit: "16kb" });

  const prune = () => {
    const now = Date.now();
    for (const [k, v] of states) if (v.expires < now) states.delete(k);
  };

  async function exchange(code: string, state: string): Promise<string> {
    prune();
    const st = states.get(state);
    states.delete(state); // einmalig
    if (!st || st.expires < Date.now()) throw new OAuthFail("state");
    try {
      const tokens = await tokenRequest(
        config,
        { grant_type: "authorization_code", code, redirect_uri: config.redirectUri, continuous_refresh: "true" },
        f,
      );
      let accountName = "";
      try {
        const r = await f(`${config.apiBase}/user_account`, {
          headers: { Authorization: `Bearer ${tokens.accessToken}`, Accept: "application/json" },
          signal: AbortSignal.timeout(30_000),
        });
        const j = (await r.json()) as { username?: unknown };
        if (typeof j.username === "string") accountName = j.username;
      } catch {
        /* Kontoname ist optional */
      }
      if (!(await store.getUser(st.userId))) throw new OAuthFail("user");
      await store.setTokens(st.userId, tokens, accountName || "unbekannt");
      return accountName || "unbekannt";
    } catch {
      throw new OAuthFail("exchange");
    }
  }

  const fail = (res: Response) =>
    page(
      res,
      400,
      "Verbindung fehlgeschlagen",
      `<p class="err">Die Verbindung mit Pinterest ist fehlgeschlagen. Bitte den Vorgang unter <a href="/connect">/connect</a> neu starten.</p>`,
    );
  const ok = (res: Response, name: string) =>
    page(res, 200, "Verbunden", `<p>Verbunden als ${esc(name)}. Dieses Fenster kann geschlossen werden.</p>`);

  async function userFromKey(req: express.Request, res: Response) {
    const ip = clientIp(req);
    if (limiter.isBlocked(ip)) {
      page(res, 429, "Zu viele Versuche", `<p class="err">Zu viele Fehlversuche. Bitte später erneut versuchen.</p>`);
      return undefined;
    }
    const key = typeof req.body?.api_key === "string" ? req.body.api_key.trim() : "";
    const user = key ? await authenticate(store, key) : undefined;
    if (!user) {
      limiter.fail(ip);
      page(res, 401, "API-Key ungültig", `<p class="err">Der API-Key ist ungültig.</p><p><a href="/connect">Zurück</a></p>`);
      return undefined;
    }
    return user;
  }

  function newState(userId: string, nonce: string): string {
    prune();
    const state = randomBytes(32).toString("base64url");
    states.set(state, { userId, nonce, expires: Date.now() + STATE_TTL_MS });
    return state;
  }

  app.get("/connect", (_req, res) => page(res, 200, "Pinterest verbinden", forms(config)));

  app.post("/connect", form, async (req, res) => {
    const user = await userFromKey(req, res);
    if (!user) return;
    if (!appConfigured(config)) return page(res, 503, "Nicht eingerichtet", `<p class="err">Pinterest-App noch nicht eingerichtet.</p>`);
    // Nonce im Cookie bindet den State an diesen Browser: Eine geleakte Freigabe-URL
    // reicht nicht, um ein fremdes Pinterest-Konto an diesen Nutzer zu hängen.
    const nonce = randomBytes(32).toString("base64url");
    const q = new URLSearchParams({
      client_id: config.appId,
      redirect_uri: config.redirectUri,
      response_type: "code",
      scope: SCOPES,
      state: newState(user.id, nonce),
    });
    const secure = config.publicBaseUrl.startsWith("https:") ? "; Secure" : "";
    res.setHeader("Set-Cookie", `${COOKIE}=${nonce}; HttpOnly; SameSite=Lax; Path=/oauth; Max-Age=${STATE_TTL_MS / 1000}${secure}`);
    res.set("Cache-Control", "no-store").redirect(302, `https://www.pinterest.com/oauth/?${q.toString()}`);
  });

  app.post("/connect/manual", form, async (req, res) => {
    const user = await userFromKey(req, res);
    if (!user) return;
    let code: string | null = null;
    let state: string | null = null;
    try {
      const u = new URL(String(req.body?.redirect_url ?? "").trim());
      code = u.searchParams.get("code");
      state = u.searchParams.get("state");
    } catch {
      /* ungültige URL */
    }
    if (!code || !state || states.get(state)?.userId !== user.id) return fail(res);
    try {
      ok(res, await exchange(code, state));
    } catch {
      fail(res);
    }
  });

  app.get("/oauth/callback", async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    if (!code || !state) return fail(res);
    const nonce = readCookie(req.headers.cookie, COOKIE);
    if (!nonce || states.get(state)?.nonce !== nonce) return fail(res);
    res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/oauth; Max-Age=0`);
    try {
      ok(res, await exchange(code, state));
    } catch {
      fail(res);
    }
  });
}
