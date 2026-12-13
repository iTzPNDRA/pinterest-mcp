import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PinterestClient, PinterestError } from "../src/pinterest.js";
import { addUser, FakePinterest, testConfig, tmpStore, tokens } from "./helpers.js";

let fake: FakePinterest;
const cleanups: Array<() => Promise<void>> = [];
beforeEach(async () => {
  fake = new FakePinterest();
  await fake.start();
});
afterEach(async () => {
  await fake.stop();
  while (cleanups.length) await cleanups.pop()!();
});

async function setup(t = tokens({ accessToken: "acc-anna", refreshToken: "ref-anna" })) {
  const key = randomBytes(32);
  const s = await tmpStore(key);
  cleanups.push(s.cleanup);
  const u = await addUser(s.store, "anna");
  await s.store.setTokens(u.id, t, "anna");
  const config = testConfig({ encryptionKey: key, apiBase: fake.base });
  return { ...s, u, client: new PinterestClient(config, s.store), config };
}

const boards = { method: "GET", path: "/boards" } as const;

describe("pinterest client", () => {
  it("ruft ohne Refresh auf, wenn das Token gültig ist", async () => {
    const { client, u } = await setup();
    expect(await client.request(u.id, boards)).toEqual({ items: [{ id: "1", name: "boards-of-anna" }] });
    expect(fake.refreshCalls).toBe(0);
  });

  it("erneuert ein Token, das in < 5 min abläuft, und speichert das neue", async () => {
    const { client, u, store } = await setup(tokens({ accessToken: "acc-anna", refreshToken: "ref-anna", expiresAt: Date.now() + 60_000 }));
    await client.request(u.id, boards);
    expect(fake.refreshCalls).toBe(1);
    expect(fake.seenAuth).toEqual(["acc-anna-new1"]);
    expect((await store.getTokens(u.id))?.refreshToken).toBe("ref-anna-1");
  });

  it("401 -> Refresh -> Wiederholung", async () => {
    const { client, u } = await setup();
    fake.rejectTokens.add("acc-anna");
    await client.request(u.id, boards);
    expect(fake.refreshCalls).toBe(1);
    expect(fake.seenAuth).toEqual(["acc-anna", "acc-anna-new1"]);
  });

  it("Refresh-Fehler -> Neu-verbinden-Meldung ohne Token", async () => {
    const { client, u } = await setup();
    fake.rejectTokens.add("acc-anna");
    fake.failRefresh = true;
    const err = await client.request(u.id, boards).catch((e) => e);
    expect(err).toBeInstanceOf(PinterestError);
    expect(err.message).toBe("Pinterest-Verbindung abgelaufen. Bitte unter http://nas.test:8095/connect neu verbinden.");
    expect(err.message).not.toContain("ref-anna");
  });

  it("parallele Aufrufe lösen nur einen Refresh aus", async () => {
    const { client, u } = await setup(tokens({ accessToken: "acc-anna", refreshToken: "ref-anna", expiresAt: Date.now() + 1000 }));
    await Promise.all(Array.from({ length: 5 }, () => client.request(u.id, boards)));
    expect(fake.refreshCalls).toBe(1);
  });

  it("nicht verbundener Nutzer bekommt Link-Meldung", async () => {
    const key = randomBytes(32);
    const s = await tmpStore(key);
    cleanups.push(s.cleanup);
    const u = await addUser(s.store, "neu");
    const client = new PinterestClient(testConfig({ encryptionKey: key, apiBase: fake.base }), s.store);
    await expect(client.request(u.id, boards)).rejects.toThrow(/nicht verbunden.*\/connect/);
  });

  it("mappt 429 und Fehler mit message", async () => {
    const { client, u } = await setup();
    await expect(client.request(u.id, { method: "GET", path: "/nope" })).rejects.toThrow("Pinterest-Fehler 404: not found");
    const s2 = await setup();
    const c2 = new PinterestClient(s2.config, s2.store, async () => new Response("{}", { status: 429 }));
    await expect(c2.request(s2.u.id, boards)).rejects.toThrow("Rate-Limit von Pinterest erreicht");
  });
});
