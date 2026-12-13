

import { afterEach, describe, expect, it } from "vitest";
import { addUser, connect, startApp, tokens, type Running } from "./helpers.js";

let run: Running | undefined;
afterEach(async () => {
  await run?.stop();
  run = undefined;
});


async function withUser(over = {}) {
  run = await startApp(over);
  const u = await addUser(run.store, "anna");
  await run.store.setTokens(u.id, tokens({ accessToken: "acc-anna", refreshToken: "ref-anna" }), "anna");
  return { r: run, client: await connect(run, u.key) };
}

const text = (r: any) => (r.content as Array<{ text: string }>)[0]!.text;

describe("tools", () => {
  it("ohne ALLOW_DELETE keine Lösch-Tools", async () => {
    const { client } = await withUser();
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toContain("pinterest_boards_list");
    expect(names.filter((n) => n.includes("delete"))).toEqual([]);
    expect(names).toHaveLength(17);
    await client.close();
  });

  it("mit ALLOW_DELETE sind sie da, mit destructiveHint", async () => {
    const { client } = await withUser({ allowDelete: true });
    const tools = (await client.listTools()).tools;
    const del = tools.filter((t) => t.name.endsWith("_delete"));
    expect(del.map((t) => t.name).sort()).toEqual(["pinterest_boards_delete", "pinterest_pins_delete"]);
    expect(del.every((t) => t.annotations?.destructiveHint === true)).toBe(true);
    expect(tools.every((t) => t.description && t.annotations)).toBe(true);
    await client.close();
  });

  it("ungültige ID wird abgewiesen, ohne Pinterest anzufragen", async () => {
    const { r, client } = await withUser();
    for (const bad of ["../users", "a/b", "x?y=1", "", "a".repeat(65)]) {
      const res = await client.callTool({ name: "pinterest_boards_get", arguments: { board_id: bad } }).catch(() => ({ isError: true }));
      expect(res.isError).toBe(true);
    }
    expect(r.fake.seenAuth).toEqual([]);
    await client.close();
  });

  it("pins_create: beide oder keine Bildquelle wird abgewiesen, eine geht", async () => {
    const { r, client } = await withUser();
    const base = { board_id: "123", title: "t" };
    const both = await client.callTool({
      name: "pinterest_pins_create",
      arguments: { ...base, image_url: "https://e.x/a.png", image_base64: "AAAA", content_type: "image/png" },
    });
    expect(both.isError).toBe(true);
    const none = await client.callTool({ name: "pinterest_pins_create", arguments: base });
    expect(none.isError).toBe(true);
    const noType = await client.callTool({ name: "pinterest_pins_create", arguments: { ...base, image_base64: "AAAA" } }).catch(() => ({ isError: true }));
    expect(noType.isError).toBe(true);
    expect(r.fake.seenAuth).toEqual([]);
    const ok = await client.callTool({ name: "pinterest_pins_create", arguments: { ...base, image_url: "https://e.x/a.png" } });
    expect(ok.isError).toBeFalsy();
    expect(r.fake.lastPinBody).toMatchObject({ board_id: "123", media_source: { source_type: "image_url", url: "https://e.x/a.png" } });
    const nonHttp = await client.callTool({ name: "pinterest_pins_create", arguments: { ...base, image_url: "file:///etc/passwd" } }).catch(() => ({ isError: true }));
    expect(nonHttp.isError).toBe(true);
    await client.close();
  });

  it("Fehler an das Modell enthalten keine Tokens", async () => {
    const { r, client } = await withUser();
    r.fake.rejectTokens.add("acc-anna");
    r.fake.failRefresh = true;
    const res = await client.callTool({ name: "pinterest_boards_list", arguments: {} });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain("/connect");
    expect(text(res)).not.toMatch(/acc-|ref-/);
    await client.close();
  });
});
