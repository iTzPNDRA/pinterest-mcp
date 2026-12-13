import type { Config } from "./config.js";
import { appConfigured } from "./config.js";
import type { PinterestTokens, Store } from "./store.js";

export type FetchFn = typeof fetch;

/** Fehler, deren Text gefahrlos an das Modell gehen darf (enthält nie Tokens). */
export class PinterestError extends Error {}

const TIMEOUT_MS = 30_000;
const REFRESH_MARGIN_MS = 5 * 60_000;

export interface RequestOptions {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  query?: Record<string, string | number | string[] | undefined>;
  body?: unknown;
}

export const msgNotConnected = (c: Config) =>
  `Pinterest-Konto nicht verbunden. Bitte unter ${c.publicBaseUrl}/connect verbinden.`;
export const msgExpired = (c: Config) =>
  `Pinterest-Verbindung abgelaufen. Bitte unter ${c.publicBaseUrl}/connect neu verbinden.`;
export const msgNoApp = "Pinterest-App noch nicht eingerichtet.";

function basicAuth(c: Config): string {
  return `Basic ${Buffer.from(`${c.appId}:${c.appSecret}`).toString("base64")}`;
}

function toTokens(json: Record<string, unknown>, old?: PinterestTokens): PinterestTokens {
  const now = Date.now();
  const access = json.access_token;
  if (typeof access !== "string" || !access) throw new Error("Antwort ohne access_token");
  const refresh = typeof json.refresh_token === "string" && json.refresh_token ? json.refresh_token : old?.refreshToken;
  if (!refresh) throw new Error("Antwort ohne refresh_token");
  const expIn = Number(json.expires_in);
  const refExpIn = Number(json.refresh_token_expires_in);
  return {
    accessToken: access,
    refreshToken: refresh,
    expiresAt: now + (Number.isFinite(expIn) && expIn > 0 ? expIn : 3600) * 1000,
    refreshExpiresAt:
      Number.isFinite(refExpIn) && refExpIn > 0 ? now + refExpIn * 1000 : (old?.refreshExpiresAt ?? now + 30 * 86400_000),
    scope: typeof json.scope === "string" ? json.scope : (old?.scope ?? ""),
  };
}

/** POST /oauth/token. Wirft bei Fehlern nur eine generische Meldung mit Status. */
export async function tokenRequest(
  c: Config,
  params: Record<string, string>,
  f: FetchFn,
  old?: PinterestTokens,
): Promise<PinterestTokens> {
  const res = await f(`${c.apiBase}/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: basicAuth(c),
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Token-Anfrage abgelehnt (Status ${res.status})`);
  return toTokens((await res.json()) as Record<string, unknown>, old);
}

export class PinterestClient {
  private refreshing = new Map<string, Promise<PinterestTokens>>();

  constructor(
    private readonly config: Config,
    private readonly store: Store,
    private readonly f: FetchFn = fetch,
  ) {}

  private refresh(userId: string, usedAccessToken?: string): Promise<PinterestTokens> {
    const running = this.refreshing.get(userId);
    if (running) return running;
    const p = (async () => {
      const cur = await this.store.getTokens(userId);
      if (!cur) throw new PinterestError(msgNotConnected(this.config));
      // Ein anderer Aufruf hat schon erneuert.
      if (usedAccessToken && cur.accessToken !== usedAccessToken) return cur;
      if (cur.refreshExpiresAt <= Date.now()) throw new PinterestError(msgExpired(this.config));
      try {
        const next = await tokenRequest(
          this.config,
          { grant_type: "refresh_token", refresh_token: cur.refreshToken },
          this.f,
          cur,
        );
        await this.store.setTokens(userId, next);
        return next;
      } catch {
        throw new PinterestError(msgExpired(this.config));
      }
    })().finally(() => this.refreshing.delete(userId));
    this.refreshing.set(userId, p);
    return p;
  }

  private async validTokens(userId: string): Promise<PinterestTokens> {
    if (!appConfigured(this.config)) throw new PinterestError(msgNoApp);
    const t = await this.store.getTokens(userId);
    if (!t) throw new PinterestError(msgNotConnected(this.config));
    return t.expiresAt - Date.now() < REFRESH_MARGIN_MS ? this.refresh(userId) : t;
  }

  private async send(tokens: PinterestTokens, o: RequestOptions): Promise<Response> {
    const url = new URL(`${this.config.apiBase}${o.path}`);
    for (const [k, v] of Object.entries(o.query ?? {})) {
      if (v === undefined) continue;
      url.searchParams.set(k, Array.isArray(v) ? v.join(",") : String(v));
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${tokens.accessToken}`, Accept: "application/json" };
    if (o.body !== undefined) headers["Content-Type"] = "application/json";
    try {
      return await this.f(url, {
        method: o.method,
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new PinterestError("Pinterest ist nicht erreichbar oder antwortet nicht rechtzeitig.");
    }
  }

  async request(userId: string, o: RequestOptions): Promise<unknown> {
    let tokens = await this.validTokens(userId);
    let res = await this.send(tokens, o);
    if (res.status === 401) {
      tokens = await this.refresh(userId, tokens.accessToken);
      res = await this.send(tokens, o);
      if (res.status === 401) throw new PinterestError(msgExpired(this.config));
    }
    const text = await res.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = undefined;
    }
    if (res.status === 429) throw new PinterestError("Rate-Limit von Pinterest erreicht, später erneut versuchen.");
    if (!res.ok) {
      const m = (json as { message?: unknown } | undefined)?.message;
      const detail = typeof m === "string" ? m.slice(0, 300) : "";
      throw new PinterestError(`Pinterest-Fehler ${res.status}${detail ? `: ${detail}` : ""}`);
    }
    return json ?? { success: true };
  }
}
