import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Config } from "./config.js";
import { PinterestError, type PinterestClient, type RequestOptions } from "./pinterest.js";

const id = z.string().regex(/^[0-9A-Za-z_-]{1,64}$/, "Ungültige ID");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format YYYY-MM-DD");
const httpUrl = z
  .string()
  .max(2048)
  .url()
  .refine((v) => /^https?:\/\//i.test(v), "Nur http/https erlaubt");
const pageSize = z.number().int().min(1).max(100).default(25);
const bookmark = z.string().max(1024).optional();
const privacy = z.enum(["PUBLIC", "PROTECTED", "SECRET"]);
const enc = encodeURIComponent;

type Args = Record<string, any>;
type Shape = Record<string, z.ZodType>;
interface Spec {
  name: string;
  description: string;
  shape: Shape;
  hints: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean };
  build: (a: Args) => RequestOptions;
  deleteOnly?: boolean;
}

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const UPDATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };
const DEL = { readOnlyHint: false, destructiveHint: true, idempotentHint: true };

/** Nur definierte Felder übernehmen. */
function pick(a: Args, keys: string[]): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const k of keys) if (a[k] !== undefined) o[k] = a[k];
  return o;
}

function mediaSource(a: Args): unknown {
  const hasUrl = a.image_url !== undefined;
  const hasB64 = a.image_base64 !== undefined;
  if (hasUrl === hasB64) throw new PinterestError("Genau eine Bildquelle angeben: image_url ODER image_base64.");
  if (hasUrl) return { source_type: "image_url", url: a.image_url };
  if (!a.content_type) throw new PinterestError("Bei image_base64 ist content_type (image/jpeg oder image/png) nötig.");
  return { source_type: "image_base64", content_type: a.content_type, data: a.image_base64 };
}

const SPECS: Spec[] = [
  {
    name: "pinterest_user_get",
    description: "Get the connected Pinterest account profile.",
    shape: {},
    hints: RO,
    build: () => ({ method: "GET", path: "/user_account" }),
  },
  {
    name: "pinterest_user_analytics",
    description: "Get account analytics for a date range.",
    shape: { start_date: date, end_date: date, metric_types: z.array(z.string().regex(/^[A-Z_]{1,40}$/)).max(30).optional() },
    hints: RO,
    build: (a) => ({
      method: "GET",
      path: "/user_account/analytics",
      query: { start_date: a.start_date, end_date: a.end_date, metric_types: a.metric_types },
    }),
  },
  {
    name: "pinterest_boards_list",
    description: "List the user's boards.",
    shape: { page_size: pageSize, bookmark, privacy: z.enum(["PUBLIC", "PROTECTED", "SECRET", "ALL"]).optional() },
    hints: RO,
    build: (a) => ({ method: "GET", path: "/boards", query: pick(a, ["page_size", "bookmark", "privacy"]) as any }),
  },
  {
    name: "pinterest_boards_get",
    description: "Get one board by ID.",
    shape: { board_id: id },
    hints: RO,
    build: (a) => ({ method: "GET", path: `/boards/${enc(a.board_id)}` }),
  },
  {
    name: "pinterest_boards_create",
    description: "Create a board.",
    shape: { name: z.string().min(1).max(180), description: z.string().max(500).optional(), privacy: privacy.optional() },
    hints: WRITE,
    build: (a) => ({ method: "POST", path: "/boards", body: pick(a, ["name", "description", "privacy"]) }),
  },
  {
    name: "pinterest_boards_update",
    description: "Update name, description or privacy of a board.",
    shape: { board_id: id, name: z.string().min(1).max(180).optional(), description: z.string().max(500).optional(), privacy: privacy.optional() },
    hints: UPDATE,
    build: (a) => ({ method: "PATCH", path: `/boards/${enc(a.board_id)}`, body: pick(a, ["name", "description", "privacy"]) }),
  },
  {
    name: "pinterest_board_pins_list",
    description: "List the pins on a board.",
    shape: { board_id: id, page_size: pageSize, bookmark },
    hints: RO,
    build: (a) => ({ method: "GET", path: `/boards/${enc(a.board_id)}/pins`, query: pick(a, ["page_size", "bookmark"]) as any }),
  },
  {
    name: "pinterest_board_sections_list",
    description: "List the sections of a board.",
    shape: { board_id: id, page_size: pageSize, bookmark },
    hints: RO,
    build: (a) => ({ method: "GET", path: `/boards/${enc(a.board_id)}/sections`, query: pick(a, ["page_size", "bookmark"]) as any }),
  },
  {
    name: "pinterest_board_sections_create",
    description: "Create a section on a board.",
    shape: { board_id: id, name: z.string().min(1).max(180) },
    hints: WRITE,
    build: (a) => ({ method: "POST", path: `/boards/${enc(a.board_id)}/sections`, body: { name: a.name } }),
  },
  {
    name: "pinterest_pins_list",
    description: "List the user's pins.",
    shape: { page_size: pageSize, bookmark },
    hints: RO,
    build: (a) => ({ method: "GET", path: "/pins", query: pick(a, ["page_size", "bookmark"]) as any }),
  },
  {
    name: "pinterest_pins_get",
    description: "Get one pin by ID.",
    shape: { pin_id: id },
    hints: RO,
    build: (a) => ({ method: "GET", path: `/pins/${enc(a.pin_id)}` }),
  },
  {
    name: "pinterest_pins_create",
    description: "Create a pin on a board. Provide exactly one of image_url or image_base64 (with content_type).",
    shape: {
      board_id: id,
      board_section_id: id.optional(),
      title: z.string().max(100).optional(),
      description: z.string().max(800).optional(),
      link: httpUrl.optional(),
      alt_text: z.string().max(500).optional(),
      image_url: httpUrl.optional(),
      image_base64: z.string().max(7_000_000).optional(),
      content_type: z.enum(["image/jpeg", "image/png"]).optional(),
    },
    hints: WRITE,
    build: (a) => ({
      method: "POST",
      path: "/pins",
      body: { ...pick(a, ["board_id", "board_section_id", "title", "description", "link", "alt_text"]), media_source: mediaSource(a) },
    }),
  },
  {
    name: "pinterest_pins_update",
    description: "Update fields of a pin.",
    shape: {
      pin_id: id,
      title: z.string().max(100).optional(),
      description: z.string().max(800).optional(),
      link: httpUrl.optional(),
      alt_text: z.string().max(500).optional(),
      board_id: id.optional(),
      board_section_id: id.optional(),
      note: z.string().max(500).optional(),
    },
    hints: UPDATE,
    build: (a) => ({
      method: "PATCH",
      path: `/pins/${enc(a.pin_id)}`,
      body: pick(a, ["title", "description", "link", "alt_text", "board_id", "board_section_id", "note"]),
    }),
  },
  {
    name: "pinterest_pins_save",
    description: "Save an existing pin to one of the user's boards.",
    shape: { pin_id: id, board_id: id.optional(), board_section_id: id.optional() },
    hints: WRITE,
    build: (a) => ({ method: "POST", path: `/pins/${enc(a.pin_id)}/save`, body: pick(a, ["board_id", "board_section_id"]) }),
  },
  {
    name: "pinterest_pins_analytics",
    description: "Get analytics for one pin and a date range.",
    shape: {
      pin_id: id,
      start_date: date,
      end_date: date,
      metric_types: z.array(z.string().regex(/^[A-Z_]{1,40}$/)).max(30).default(["IMPRESSION", "SAVE", "PIN_CLICK", "OUTBOUND_CLICK"]),
    },
    hints: RO,
    build: (a) => ({
      method: "GET",
      path: `/pins/${enc(a.pin_id)}/analytics`,
      query: { start_date: a.start_date, end_date: a.end_date, metric_types: a.metric_types },
    }),
  },
  {
    name: "pinterest_search_pins",
    description: "Search the user's pins.",
    shape: { query: z.string().min(1).max(200), bookmark },
    hints: RO,
    build: (a) => ({ method: "GET", path: "/search/pins", query: pick(a, ["query", "bookmark"]) as any }),
  },
  {
    name: "pinterest_search_boards",
    description: "Search the user's boards.",
    shape: { query: z.string().min(1).max(200), page_size: pageSize, bookmark },
    hints: RO,
    build: (a) => ({ method: "GET", path: "/search/boards", query: pick(a, ["query", "page_size", "bookmark"]) as any }),
  },
  {
    name: "pinterest_pins_delete",
    description: "Permanently delete a pin.",
    shape: { pin_id: id },
    hints: DEL,
    build: (a) => ({ method: "DELETE", path: `/pins/${enc(a.pin_id)}` }),
    deleteOnly: true,
  },
  {
    name: "pinterest_boards_delete",
    description: "Permanently delete a board and its pins.",
    shape: { board_id: id },
    hints: DEL,
    build: (a) => ({ method: "DELETE", path: `/boards/${enc(a.board_id)}` }),
    deleteOnly: true,
  },
  {
    name: "pinterest_board_sections_update",
    description: "Rename a section of a board.",
    shape: { board_id: id, section_id: id, name: z.string().min(1).max(180) },
    hints: UPDATE,
    build: (a) => ({ method: "PATCH", path: `/boards/${enc(a.board_id)}/sections/${enc(a.section_id)}`, body: { name: a.name } }),
  },
  {
    name: "pinterest_board_section_pins_list",
    description: "List the pins in a section of a board.",
    shape: { board_id: id, section_id: id, page_size: pageSize, bookmark },
    hints: RO,
    build: (a) => ({
      method: "GET",
      path: `/boards/${enc(a.board_id)}/sections/${enc(a.section_id)}/pins`,
      query: pick(a, ["page_size", "bookmark"]) as any,
    }),
  },
  {
    name: "pinterest_user_top_pins",
    description: "Get the user's top pins for a date range, ranked by the chosen metric.",
    shape: {
      start_date: date,
      end_date: date,
      sort_by: z.enum(["ENGAGEMENT", "IMPRESSION", "OUTBOUND_CLICK", "PIN_CLICK", "SAVE"]),
      num_of_pins: z.number().int().min(1).max(50).default(10),
    },
    hints: RO,
    build: (a) => ({
      method: "GET",
      path: "/user_account/analytics/top_pins",
      query: pick(a, ["start_date", "end_date", "sort_by", "num_of_pins"]) as any,
    }),
  },
  {
    name: "pinterest_board_sections_delete",
    description: "Permanently delete a section of a board.",
    shape: { board_id: id, section_id: id },
    hints: DEL,
    build: (a) => ({ method: "DELETE", path: `/boards/${enc(a.board_id)}/sections/${enc(a.section_id)}` }),
    deleteOnly: true,
  },
];

export function toolNames(allowDelete: boolean): string[] {
  return SPECS.filter((s) => allowDelete || !s.deleteOnly).map((s) => s.name);
}

const text = (t: string, isError = false) => ({ content: [{ type: "text" as const, text: t }], ...(isError ? { isError: true } : {}) });

/** Registriert alle Tools, gebunden an einen Nutzer. Lösch-Tools nur bei ALLOW_DELETE. */
export function registerTools(server: McpServer, config: Config, client: PinterestClient, userId: string): void {
  for (const s of SPECS) {
    if (s.deleteOnly && !config.allowDelete) continue;
    server.registerTool(
      s.name,
      { description: s.description, inputSchema: s.shape, annotations: s.hints },
      async (args: Args) => {
        try {
          const data = await client.request(userId, s.build(args));
          return text(JSON.stringify(data, null, 2));
        } catch (err) {
          if (err instanceof PinterestError) return text(err.message, true);
          return text("Interner Fehler bei der Anfrage an Pinterest.", true);
        }
      },
    );
  }
}
