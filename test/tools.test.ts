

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
    expect(names).toHaveLength(20);
    await client.close();
  });

  it("mit ALLOW_DELETE sind sie da, mit destructiveHint", async () => {
    const { client } = await withUser({ allowDelete: true });
    const tools = (await client.listTools()).tools;
    const del = tools.filter((t) => t.name.endsWith("_delete"));
    expect(del.map((t) => t.name).sort()).toEqual(["pinterest_board_sections_delete", "pinterest_boards_delete", "pinterest_pins_delete"]);
    expect(del.every((t) => t.annotations?.destructiveHint === true)).toBe(true);
    expect(tools).toHaveLength(23);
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

  it("neue Tools: Methode, Pfad und Query gehen an Pinterest", async () => {
    const { r, client } = await withUser({ allowDelete: true });
    const ok = async (name: string, args: Record<string, unknown>) => {
      const res = await client.callTool({ name, arguments: args });
      expect(res.isError).toBeFalsy();
      return r.fake.requests.at(-1)!;
    };
    expect(await ok("pinterest_board_sections_update", { board_id: "b1", section_id: "s1", name: "Neu" })).toMatchObject({
      method: "PATCH", path: "/v5/boards/b1/sections/s1", body: JSON.stringify({ name: "Neu" }),
    });
    expect(await ok("pinterest_board_section_pins_list", { board_id: "b1", section_id: "s1", page_size: 5, bookmark: "bm" })).toMatchObject({
      method: "GET", path: "/v5/boards/b1/sections/s1/pins", query: { page_size: "5", bookmark: "bm" },
    });
    expect(await ok("pinterest_user_top_pins", { start_date: "2026-01-01", end_date: "2026-01-31", sort_by: "SAVE" })).toMatchObject({
      method: "GET", path: "/v5/user_account/analytics/top_pins",
      query: { start_date: "2026-01-01", end_date: "2026-01-31", sort_by: "SAVE", num_of_pins: "10" },
    });
    expect(await ok("pinterest_board_sections_delete", { board_id: "b1", section_id: "s1" })).toMatchObject({
      method: "DELETE", path: "/v5/boards/b1/sections/s1",
    });
    await client.close();
  });

  it("top_pins: sort_by und num_of_pins werden geprüft", async () => {
    const { r, client } = await withUser();
    const base = { start_date: "2026-01-01", end_date: "2026-01-31" };
    const bad: Array<Record<string, unknown>> = [
      { ...base, sort_by: "LIKES" },
      { ...base },
      { ...base, sort_by: "SAVE", num_of_pins: 0 },
      { ...base, sort_by: "SAVE", num_of_pins: 51 },
      { ...base, sort_by: "SAVE", num_of_pins: 1.5 },
    ];
    for (const args of bad) {
      const res = await client.callTool({ name: "pinterest_user_top_pins", arguments: args }).catch(() => ({ isError: true }));
      expect(res.isError).toBe(true);
    }
    expect(r.fake.seenAuth).toEqual([]);
    for (const n of [1, 50]) {
      const res = await client.callTool({ name: "pinterest_user_top_pins", arguments: { ...base, sort_by: "SAVE", num_of_pins: n } });
      expect(res.isError).toBeFalsy();
    }
    await client.close();
  });

  it("board_sections_delete fehlt ohne ALLOW_DELETE", async () => {
    const { client } = await withUser();
    const res = await client.callTool({ name: "pinterest_board_sections_delete", arguments: { board_id: "b", section_id: "s" } }).catch(() => ({ isError: true }));
    expect(res.isError).toBe(true);
    await client.close();
  });
});
