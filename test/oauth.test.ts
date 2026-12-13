import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { esc } from "../src/oauth.js";
import { addUser, startApp, type Running } from "./helpers.js";

let run: Running | undefined;
afterEach(async () => {
  await run?.stop();
  run = undefined;
});

const post = (url: string, fields: Record<string, string>) =>
  fetch(url, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields) });

async function startFlow(r: Running, key: string): Promise<{ state: string; cookie: string }> {
  const res = await post(`${r.url}/connect`, { api_key: key });
  expect(res.status).toBe(302);
  const setCookie = res.headers.get("set-cookie") ?? "";
  expect(setCookie).toMatch(/HttpOnly/);
  expect(setCookie).toMatch(/SameSite=Lax/);
  const loc = new URL(res.headers.get("location")!);
  expect(loc.origin + loc.pathname).toBe("https://www.pinterest.com/oauth/");
  expect(loc.searchParams.get("client_id")).toBe("app-id");
  expect(loc.searchParams.get("redirect_uri")).toBe(r.config.redirectUri);
  expect(loc.searchParams.get("scope")).toContain("boards:write_secret");
  return { state: loc.searchParams.get("state")!, cookie: setCookie.split(";")[0]! };
}

const callback = (r: Running, state: string, cookie?: string) =>
  fetch(`${r.url}/oauth/callback?code=code-anna&state=${state}`, { headers: cookie ? { Cookie: cookie } : {} });

describe("oauth", () => {
  it("state wird geprüft und nur einmal akzeptiert; Tokens landen verschlüsselt im Store", async () => {
    run = await startApp();
    const u = await addUser(run.store, "anna");
    const { state, cookie } = await startFlow(run, u.key);

    expect((await callback(run, "falsch", cookie)).status).toBe(400);
    const ok = await callback(run, state, cookie);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("Verbunden als pin-anna");
    expect(ok.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(ok.headers.get("x-frame-options")).toBe("DENY");
    expect((await callback(run, state, cookie)).status).toBe(400);

    const raw = await readFile(join(run.dir, "store.json"), "utf8");
    expect(raw).not.toContain("acc-anna");
    expect(raw).toContain("pin-anna");
    expect((await run.store.getTokens(u.id))?.accessToken).toBe("acc-anna");
  });

  it("falscher API-Key: 401, kein Redirect", async () => {
    run = await startApp();
    expect((await post(`${run.url}/connect`, { api_key: "pmcp_nope" })).status).toBe(401);
  });

  it("Fallback: eingefügte Redirect-URL tauscht den Code", async () => {
    run = await startApp();
    const u = await addUser(run.store, "anna");
    const other = await addUser(run.store, "ben");
    const { state } = await startFlow(run, u.key);
    const url = `${run.config.redirectUri}?code=code-anna&state=${state}`;
    // fremder Key darf den State nicht verbrauchen
    expect((await post(`${run.url}/connect/manual`, { api_key: other.key, redirect_url: url })).status).toBe(400);
    const res = await post(`${run.url}/connect/manual`, { api_key: u.key, redirect_url: url });
    expect(res.status).toBe(200);
    expect(await run.store.getTokens(u.id)).not.toBeNull();
  });

  it("Fehlerseite verrät nichts aus Pinterest-Antworten", async () => {
    run = await startApp();
    const u = await addUser(run.store, "anna");
    const { state, cookie } = await startFlow(run, u.key);
    await run.fake.stop();
    const res = await callback(run, state, cookie);
    expect(res.status).toBe(400);
    expect(await res.text()).not.toMatch(/ECONN|127\.0\.0\.1:\d+|acc-/);
  });

  it("Callback ohne passendes Cookie wird abgewiesen (geleakte Freigabe-URL)", async () => {
    run = await startApp();
    const u = await addUser(run.store, "anna");
    const { state, cookie } = await startFlow(run, u.key);
    expect((await callback(run, state)).status).toBe(400);
    expect((await callback(run, state, "pmcp_oauth=fremd")).status).toBe(400);
    expect(await run.store.getTokens(u.id)).toBeNull();
    // State wurde dadurch nicht verbraucht: der echte Browser kommt noch durch.
    expect((await callback(run, state, cookie)).status).toBe(200);
  });

  it("escaped HTML", () => {
    expect(esc(`<script>"x"&'`)).toBe("&lt;script&gt;&quot;x&quot;&amp;&#39;");
  });
});
