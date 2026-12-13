import { randomBytes } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { authenticate } from "../src/auth.js";
import { runCli } from "../src/cli.js";
import { tmpStore, tokens } from "./helpers.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

it("user add/list/rotate/disconnect/remove", async () => {
  const t = await tmpStore(randomBytes(32));
  cleanups.push(t.cleanup);
  const run = async (...a: string[]) => {
    const out: string[] = [];
    return { code: await runCli(a, t.store, (s) => out.push(s)), out };
  };
  const add = await run("user", "add", "anna");
  expect(add.code).toBe(0);
  const key = add.out[0]!;
  expect(await authenticate(t.store, key)).toMatchObject({ name: "anna" });
  expect((await run("user", "add", "anna")).code).toBe(1);
  expect((await run("user", "add", "Bad Name")).code).toBe(1);

  const id = Object.keys((await t.store.read()).users)[0]!;
  await t.store.setTokens(id, tokens({ accessToken: "TOPSECRET" }), "anna-pin");
  const list = await run("user", "list");
  expect(list.out.join("\n")).toContain("verbunden (anna-pin)");
  expect(list.out.join("\n")).not.toContain("TOPSECRET");

  const rot = await run("user", "rotate", "anna");
  expect(await authenticate(t.store, key)).toBeUndefined();
  expect(await authenticate(t.store, rot.out[0]!)).toBeDefined();

  await run("user", "disconnect", "anna");
  expect(await t.store.getTokens(id)).toBeNull();
  expect((await run("user", "remove", "anna")).code).toBe(0);
  expect((await run("user", "remove", "anna")).code).toBe(1);
});
