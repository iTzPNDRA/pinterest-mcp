import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { Store } from "./store.js";

export function generateApiKey(): string {
  return `pmcp_${randomBytes(32).toString("base64url")}`;
}

export function hashKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export interface AuthUser {
  id: string;
  name: string;
}

/** Findet den Nutzer zum Key. Vergleicht alle Hashes zeitkonstant. */
export async function authenticate(store: Store, key: string): Promise<AuthUser | undefined> {
  const hash = Buffer.from(hashKey(key), "hex");
  const data = await store.read();
  let found: AuthUser | undefined;
  for (const [id, u] of Object.entries(data.users)) {
    const stored = Buffer.from(u.keyHash, "hex");
    if (stored.length === hash.length && timingSafeEqual(stored, hash)) found = { id, name: u.name };
  }
  return found;
}

/** Max. `max` Fehlversuche je IP im Fenster; In-Memory. */
export class FailLimiter {
  private fails = new Map<string, number[]>();
  constructor(
    private readonly max = 10,
    private readonly windowMs = 10 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(ip: string): number[] {
    const t = this.now();
    const list = (this.fails.get(ip) ?? []).filter((x) => t - x < this.windowMs);
    if (list.length) this.fails.set(ip, list);
    else this.fails.delete(ip);
    return list;
  }

  isBlocked(ip: string): boolean {
    return this.recent(ip).length >= this.max;
  }

  fail(ip: string): void {
    const list = this.recent(ip);
    list.push(this.now());
    this.fails.set(ip, list);
  }
}

export function clientIp(req: Request): string {
  return req.socket.remoteAddress ?? "unknown";
}

function rpcError(res: Response, status: number, message: string): void {
  if (status === 401) res.setHeader("WWW-Authenticate", "Bearer");
  res.status(status).json({ jsonrpc: "2.0", error: { code: -32001, message }, id: null });
}

export function bearerAuth(store: Store, limiter: FailLimiter) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const ip = clientIp(req);
    if (limiter.isBlocked(ip)) return rpcError(res, 429, "Zu viele Fehlversuche, bitte später erneut versuchen");
    const m = /^Bearer (\S+)$/i.exec(req.headers.authorization ?? "");
    const user = m ? await authenticate(store, m[1]!) : undefined;
    if (!user) {
      limiter.fail(ip);
      return rpcError(res, 401, "Unauthorized");
    }
    res.locals.user = user;
    next();
  };
}
