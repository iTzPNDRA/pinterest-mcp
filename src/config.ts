import { z } from "zod";

export class ConfigError extends Error {}

export interface Config {
  port: number;
  publicBaseUrl: string;
  appId: string;
  appSecret: string;
  redirectUri: string;
  apiBase: string;
  encryptionKey: Buffer;
  allowDelete: boolean;
  dataDir: string;
  allowedHostnames: string[];
}

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8095),
  PUBLIC_BASE_URL: z.string().url().default("http://192.168.69.122:8095"),
  PINTEREST_APP_ID: z.string().default(""),
  PINTEREST_APP_SECRET: z.string().default(""),
  PINTEREST_REDIRECT_URI: z.string().url().optional(),
  PINTEREST_API_BASE: z.string().url().default("https://api.pinterest.com/v5"),
  TOKEN_ENCRYPTION_KEY: z.string().min(1, "fehlt"),
  ALLOW_DELETE: z.enum(["true", "false"]).default("false"),
  DATA_DIR: z.string().min(1).default("/data"),
  ALLOWED_HOSTS: z.string().default(""),
});

/** Liest und prüft die Umgebung. Fehlermeldungen nennen nur Variablennamen, nie Werte. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Leere Strings wie "nicht gesetzt" behandeln, damit Defaults greifen.
  const cleaned: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) cleaned[k] = v === "" ? undefined : v;
  cleaned.PINTEREST_APP_ID ??= "";
  cleaned.PINTEREST_APP_SECRET ??= "";
  cleaned.ALLOWED_HOSTS ??= "";
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "?")))];
    throw new ConfigError(`Ungültige oder fehlende Konfiguration: ${names.join(", ")}`);
  }
  const e = parsed.data;
  const key = Buffer.from(e.TOKEN_ENCRYPTION_KEY, "base64");
  if (key.length !== 32) {
    throw new ConfigError("TOKEN_ENCRYPTION_KEY muss nach Base64-Dekodierung genau 32 Byte ergeben");
  }
  const base = new URL(e.PUBLIC_BASE_URL);
  const extra = e.ALLOWED_HOSTS.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const allowedHostnames = [...new Set([...extra, base.hostname, "localhost", "127.0.0.1", "[::1]"])];
  return {
    port: e.PORT,
    publicBaseUrl: e.PUBLIC_BASE_URL.replace(/\/+$/, ""),
    appId: e.PINTEREST_APP_ID,
    appSecret: e.PINTEREST_APP_SECRET,
    redirectUri: e.PINTEREST_REDIRECT_URI ?? `${e.PUBLIC_BASE_URL.replace(/\/+$/, "")}/oauth/callback`,
    apiBase: e.PINTEREST_API_BASE.replace(/\/+$/, ""),
    encryptionKey: key,
    allowDelete: e.ALLOW_DELETE === "true",
    dataDir: e.DATA_DIR,
    allowedHostnames,
  };
}

export function appConfigured(c: Config): boolean {
  return c.appId !== "" && c.appSecret !== "";
}
