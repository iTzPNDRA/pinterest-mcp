import express from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { bearerAuth, FailLimiter, generateApiKey, hashKey } from "../src/auth.js";
import { addUser, tmpStore } from "./helpers.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function setup() {
  const t = await tmpStore(randomBytes(32));
  const u = await addUser(t.store, "anna");
  const app = express();
  app.post("/mcp", bearerAuth(t.store, new FailLimiter()), (_req, res) => res.json({ ok: true }));
  const server: Server = await new Promise((r) => {
    const s = app.listen(0, "127.0.0.1", () => r(s));
  });
  cleanups.push(t.cleanup, () => new Promise((r) => server.close(() => r())));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  return { url, key: u.key };
}

const call = (url: string, key?: string) =>
  fetch(url, { method: "POST", headers: key ? { Authorization: `Bearer ${key}` } : {} });

describe("auth", () => {
  it("Key-Format und Hash", () => {
    const k = generateApiKey();
    expect(k).toMatch(/^pmcp_[A-Za-z0-9_-]{43}$/);
    expect(hashKey(k)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("gültiger Key kommt durch", async () => {
    const { url, key } = await setup();
    expect((await call(url, key)).status).toBe(200);
  });

  it("falscher oder fehlender Key: 401 mit WWW-Authenticate", async () => {
    const { url } = await setup();
    const r = await call(url, "pmcp_falsch");
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toBe("Bearer");
    expect((await r.json()).error.code).toBeDefined();
    expect((await call(url)).status).toBe(401);
  });

  it("Bremse: nach 10 Fehlversuchen 429, auch mit gültigem Key", async () => {
    const { url, key } = await setup();
    for (let i = 0; i < 10; i++) expect((await call(url, "pmcp_x")).status).toBe(401);
    expect((await call(url, "pmcp_x")).status).toBe(429);
    expect((await call(url, key)).status).toBe(429);
  });

  it("Bremse löst sich nach dem Zeitfenster", () => {
    let t = 0;
    const l = new FailLimiter(2, 1000, () => t);
    l.fail("a");
    l.fail("a");
    expect(l.isBlocked("a")).toBe(true);
    expect(l.isBlocked("b")).toBe(false);
    t = 1001;
    expect(l.isBlocked("a")).toBe(false);
  });
});
