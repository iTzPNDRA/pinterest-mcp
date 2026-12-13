import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { hostHeaderValidation } from "@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js";
import { bearerAuth, FailLimiter, type AuthUser } from "./auth.js";
import { ConfigError, loadConfig, type Config } from "./config.js";
import { registerOAuth } from "./oauth.js";
import { PinterestClient, type FetchFn } from "./pinterest.js";
import { Store } from "./store.js";
import { registerTools } from "./tools.js";

const version: string = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

export interface AppDeps {
  config: Config;
  store: Store;
  fetchImpl?: FetchFn;
  log?: (line: string) => void;
}

export function createApp({ config, store, fetchImpl, log = console.log }: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  const limiter = new FailLimiter();
  const client = new PinterestClient(config, store, fetchImpl);

  // Eine Zeile pro Request: nie Query-String, Header oder Body.
  app.use((req, res, next) => {
    res.on("finish", () => {
      const user = (res.locals.user as AuthUser | undefined)?.name ?? "-";
      const tool = (res.locals.tool as string | undefined) ?? "-";
      log(`${new Date().toISOString()} ${req.method} ${req.path} ${res.statusCode} user=${user} tool=${tool}`);
    });
    next();
  });
  app.use(hostHeaderValidation(config.allowedHostnames));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  registerOAuth(app, { config, store, limiter, fetchImpl });

  app.post("/mcp", bearerAuth(store, limiter), express.json({ limit: "8mb" }), async (req, res) => {
    const user = res.locals.user as AuthUser;
    const body = req.body as { method?: string; params?: { name?: unknown } } | undefined;
    if (body?.method === "tools/call" && typeof body.params?.name === "string") {
      res.locals.tool = body.params.name.replace(/[^0-9A-Za-z_-]/g, "").slice(0, 64);
    }
    const server = new McpServer({ name: "pinterest-mcp", version });
    registerTools(server, config, client, user.id);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  const notAllowed = (_req: Request, res: Response) => {
    res.setHeader("Allow", "POST");
    res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
  };
  app.get("/mcp", notAllowed);
  app.delete("/mcp", notAllowed);

  // Fehler ohne Details nach außen.
  app.use((err: { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (!res.headersSent) {
      res.status(status).json({ jsonrpc: "2.0", error: { code: status === 500 ? -32603 : -32700, message: status === 500 ? "Internal error" : "Bad request" }, id: null });
    }
  });
  return app;
}

async function main(): Promise<void> {
  try {
    const config = loadConfig();
    const store = new Store(config.dataDir, config.encryptionKey);
    await store.init();
    createApp({ config, store }).listen(config.port, () => {
      console.log(`pinterest-mcp ${version} lauscht auf Port ${config.port}`);
    });
  } catch (err) {
    console.error(err instanceof ConfigError || err instanceof Error ? err.message : "Startfehler");
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
