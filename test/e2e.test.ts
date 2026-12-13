import { afterEach, describe, expect, it } from "vitest";
import { addUser, connect, startApp, tokens, type Running } from "./helpers.js";


let run: Running | undefined;
afterEach(async () => {
  await run?.stop();
  run = undefined;
});

describe("e2e", () => {
  it("health, 401 ohne Key, 405 bei GET /mcp, keine CORS-Header", async () => {
    run = await startApp();
    const h = await fetch(`${run.url}/health`);
    expect(h.status).toBe(200);
    expect(await h.json()).toEqual({ status: "ok" });
    const un = await fetch(`${run.url}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: "{}" });
    expect(un.status).toBe(401);
    expect(un.headers.get("access-control-allow-origin")).toBeNull();
    const u = await addUser(run.store, "anna");
    const g = await fetch(`${run.url}/mcp`, { headers: { Authorization: `Bearer ${u.key}` } });
    expect(g.status).toBe(405);
  });

  it("DNS-Rebinding: fremder Host-Header wird abgewiesen", async () => {
    run = await startApp();
    const { request } = await import("node:http");
    const status = await new Promise<number>((res) => {
      const req = request(`${run!.url}/health`, { headers: { Host: "evil.example" } }, (r) => { r.resume(); res(r.statusCode!); });
      req.end();
    });
    expect(status).toBe(403);
  });

  it("Nutzer A sieht nie Daten mit dem Token von Nutzer B; Logs ohne Secrets", async () => {
    run = await startApp();
    const a = await addUser(run.store, "anna");
    const b = await addUser(run.store, "ben");
    await run.store.setTokens(a.id, tokens({ accessToken: "acc-anna", refreshToken: "ref-anna" }), "anna");
    await run.store.setTokens(b.id, tokens({ accessToken: "acc-ben", refreshToken: "ref-ben" }), "ben");
    const ca = await connect(run, a.key);
    const cb = await connect(run, b.key);
    const ra = JSON.stringify(await ca.callTool({ name: "pinterest_boards_list", arguments: {} }));
    const rb = JSON.stringify(await cb.callTool({ name: "pinterest_boards_list", arguments: {} }));
    expect(ra).toContain("boards-of-anna");
    expect(ra).not.toContain("boards-of-ben");
    expect(rb).toContain("boards-of-ben");
    expect(rb).not.toContain("boards-of-anna");
    expect(run.fake.seenAuth).toEqual(["acc-anna", "acc-ben"]);
    const logs = run.logs.join("\n");
    expect(logs).toContain("user=anna tool=pinterest_boards_list");
    for (const secret of [a.key, b.key, "acc-", "ref-"]) expect(logs).not.toContain(secret);
    await ca.close();
    await cb.close();
  });
});
