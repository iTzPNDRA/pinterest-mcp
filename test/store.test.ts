import { randomBytes } from "node:crypto";
import { readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { decrypt, encrypt, Store } from "../src/store.js";
import { addUser, tmpStore, tokens } from "./helpers.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

describe("store", () => {
  it("verschlüsselt hin und zurück", () => {
    const key = randomBytes(32);
    const enc = encrypt(key, { a: "geheimer-wert" });
    expect(enc).not.toContain("geheimer");
    expect(decrypt(key, enc)).toEqual({ a: "geheimer-wert" });
  });

  it("falscher Schlüssel schlägt fehl", () => {
    const enc = encrypt(randomBytes(32), { a: 1 });
    expect(() => decrypt(randomBytes(32), enc)).toThrow();
  });

  it("legt fehlende Datei an, schreibt atomar ohne Reste, Tokens nie im Klartext", async () => {
    const key = randomBytes(32);
    const t = await tmpStore(key);
    cleanups.push(t.cleanup);
    const u = await addUser(t.store, "anna");
    await t.store.setTokens(u.id, tokens({ accessToken: "SECRET-ACCESS" }), "anna-pin");
    const raw = await readFile(join(t.dir, "store.json"), "utf8");
    expect(raw).not.toContain("SECRET-ACCESS");
    expect(raw).toContain("anna-pin");
    expect((await readdir(t.dir)).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    if (process.platform !== "win32") expect((await stat(join(t.dir, "store.json"))).mode & 0o777).toBe(0o600);
    expect((await t.store.getTokens(u.id))?.accessToken).toBe("SECRET-ACCESS");
    // anderer Schlüssel kann nicht lesen
    await expect(new Store(t.dir, randomBytes(32)).getTokens(u.id)).rejects.toThrow();
  });

  it("Mutex: parallele Updates gehen nicht verloren", async () => {
    const t = await tmpStore(randomBytes(32));
    cleanups.push(t.cleanup);
    await Promise.all(Array.from({ length: 25 }, (_, i) => addUser(t.store, `user${i}`)));
    expect(Object.keys((await t.store.read()).users)).toHaveLength(25);
  });

  it("sieht Änderungen einer zweiten Store-Instanz sofort (CLI-Fall)", async () => {
    const key = randomBytes(32);
    const t = await tmpStore(key);
    cleanups.push(t.cleanup);
    const other = new Store(t.dir, key);
    await addUser(other, "bob");
    expect(Object.values((await t.store.read()).users).map((u) => u.name)).toEqual(["bob"]);
  });
});
