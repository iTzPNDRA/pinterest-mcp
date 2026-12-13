import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Config } from "../src/config.js";
import { Store, type PinterestTokens } from "../src/store.js";
import { generateApiKey, hashKey } from "../src/auth.js";

export function testConfig(over: Partial<Config> = {}): Config {
  return {
    port: 0,
    publicBaseUrl: "http://nas.test:8095",
    appId: "app-id",
    appSecret: "app-secret",
    redirectUri: "http://nas.test:8095/oauth/callback",
    apiBase: "http://127.0.0.1:1/v5",
    encryptionKey: randomBytes(32),
    allowDelete: false,
    dataDir: "",
    allowedHostnames: ["localhost", "127.0.0.1", "nas.test"],
    ...over,
  };
}

export async function tmpStore(key: Buffer): Promise<{ store: Store; dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), "pmcp-"));
  const store = new Store(dir, key);
  await store.init();
  return { store, dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}

export async function addUser(store: Store, name: string): Promise<{ id: string; key: string }> {
  const key = generateApiKey();
  const id = randomBytes(8).toString("hex");
  await store.update((d) => {
    d.users[id] = { name, keyHash: hashKey(key), createdAt: new Date().toISOString(), pinterest: null };
  });
  return { id, key };
}

export function tokens(over: Partial<PinterestTokens> = {}): PinterestTokens {
  return {
    accessToken: "acc-old",
    refreshToken: "ref-old",
    expiresAt: Date.now() + 3600_000,
    refreshExpiresAt: Date.now() + 86400_000,
    scope: "x",
    ...over,
  };
}

/** Lokaler Fake-Pinterest-Server. Access-Token "acc-<n>" gehört zu Nutzer n. */
export class FakePinterest {
  server!: Server;
  base = "";
  refreshCalls = 0;
  failRefresh = false;
  rejectTokens = new Set<string>();
  seenAuth: string[] = [];
  lastPinBody: unknown;
  /** Alle Anfragen an die API (ohne OAuth): Methode, Pfad, Query, Body. */
  requests: Array<{ method: string; path: string; query: Record<string, string>; body: string }> = [];

  async start(): Promise<void> {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString();
        const url = new URL(req.url!, "http://x");
        const send = (status: number, json: unknown) => {
          res.writeHead(status, { "Content-Type": "application/json" });
          res.end(JSON.stringify(json));
        };
        if (url.pathname === "/v5/oauth/token") {
          const p = new URLSearchParams(body);
          if (p.get("grant_type") === "refresh_token") {
            this.refreshCalls++;
            if (this.failRefresh) return send(400, { message: "bad refresh" });
            const who = (p.get("refresh_token") ?? "").replace(/^ref-/, "").replace(/-\d+$/, "");
            return send(200, {
              access_token: `acc-${who}-new${this.refreshCalls}`,
              refresh_token: `ref-${who}-${this.refreshCalls}`,
              expires_in: 3600,
              refresh_token_expires_in: 86400,
              scope: "s",
            });
          }
          const who = p.get("code")!.replace(/^code-/, "");
          return send(200, {
            access_token: `acc-${who}`,
            refresh_token: `ref-${who}`,
            expires_in: 3600,
            refresh_token_expires_in: 86400,
            scope: "s",
          });
        }
        const auth = req.headers.authorization ?? "";
        const tok = auth.replace(/^Bearer /, "");
        this.seenAuth.push(tok);
        this.requests.push({ method: req.method ?? "", path: url.pathname, query: Object.fromEntries(url.searchParams), body });
        if (this.rejectTokens.has(tok)) return send(401, { message: "expired" });
        const who = tok.replace(/^acc-/, "").replace(/-new\d+$/, "");
        if (url.pathname === "/v5/user_account") return send(200, { username: `pin-${who}` });
        if (url.pathname === "/v5/boards") return send(200, { items: [{ id: "1", name: `boards-of-${who}` }] });
        if (url.pathname === "/v5/pins" && req.method === "POST") {
          this.lastPinBody = JSON.parse(body);
          return send(201, { id: "99" });
        }
        if (/^\/v5\/(boards\/[^/]+\/sections\/[^/]+(\/pins)?|user_account\/analytics\/top_pins)$/.test(url.pathname)) {
          return send(200, { ok: true });
        }
        send(404, { message: "not found" });
      });
    });
    await new Promise<void>((r) => this.server.listen(0, "127.0.0.1", r));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v5`;
  }

  private stopped = false;
  stop(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    this.stopped = true;
    this.server.closeAllConnections();
    return new Promise((r) => this.server.close(() => r()));
  }
}

import type { Server as HttpServer } from "node:http";
import { createApp } from "../src/server.js";

export interface Running {
  url: string;
  fake: FakePinterest;
  store: Store;
  config: Config;
  dir: string;
  logs: string[];
  stop: () => Promise<void>;
}

/** Startet die App in-process gegen einen Fake-Pinterest. */
export async function startApp(over: Partial<Config> = {}): Promise<Running> {
  const fake = new FakePinterest();
  await fake.start();
  const key = randomBytes(32);
  const t = await tmpStore(key);
  const config = testConfig({ encryptionKey: key, apiBase: fake.base, dataDir: t.dir, ...over });
  const logs: string[] = [];
  const app = createApp({ config, store: t.store, log: (l) => logs.push(l) });
  const server: HttpServer = await new Promise((r) => {
    const s = app.listen(0, "127.0.0.1", () => r(s));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url, fake, store: t.store, config, dir: t.dir, logs,
    stop: async () => {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      await fake.stop();
      await t.cleanup();
    },
  };
}

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export async function connect(r: Running, key: string): Promise<Client> {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${r.url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${key}` } } }),
  );
  return client;
}
