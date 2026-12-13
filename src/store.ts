import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface PinterestTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  refreshExpiresAt: number;
  scope: string;
}

export interface UserRecord {
  name: string;
  keyHash: string;
  createdAt: string;
  pinterest: null | { enc: string; connectedAt: string; accountName: string };
}

export interface StoreData {
  version: 1;
  users: Record<string, UserRecord>;
}

export const NAME_RE = /^[a-z0-9][a-z0-9._-]{1,31}$/;

/** AES-256-GCM, Format base64(iv[12] | tag[16] | ciphertext). */
export function encrypt(key: Buffer, value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}

export function decrypt<T>(key: Buffer, enc: string): T {
  const buf = Buffer.from(enc, "base64");
  if (buf.length < 29) throw new Error("Ungültige verschlüsselte Daten");
  const d = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  const pt = Buffer.concat([d.update(buf.subarray(28)), d.final()]);
  return JSON.parse(pt.toString("utf8")) as T;
}

export class Store {
  private readonly file: string;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly dir: string, private readonly key: Buffer) {
    this.file = join(dir, "store.json");
  }

  /** Legt Verzeichnis und leeren Store an; wirft eine verständliche Meldung, wenn nicht schreibbar. */
  async init(): Promise<void> {
    try {
      await mkdir(this.dir, { recursive: true });
      await this.read();
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EACCES" || code === "EPERM" || code === "EROFS" || code === "ENOENT") {
        throw new Error(
          `DATA_DIR ${this.dir} ist nicht beschreibbar. Das Verzeichnis muss für UID 1000 (node) schreibbar sein.`,
        );
      }
      throw err;
    }
  }

  /** Liest die Datei bei jedem Aufruf neu, damit CLI-Änderungen sofort sichtbar sind. */
  async read(): Promise<StoreData> {
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      const empty: StoreData = { version: 1, users: {} };
      await this.write(empty);
      return empty;
    }
    const data = JSON.parse(raw) as StoreData;
    if (data.version !== 1 || typeof data.users !== "object") throw new Error("Unbekanntes Store-Format");
    return data;
  }

  private async write(data: StoreData): Promise<void> {
    const tmp = `${this.file}.${randomBytes(6).toString("hex")}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    await rename(tmp, this.file);
    await chmod(this.file, 0o600).catch(() => {});
  }

  /** Serialisierte Lese-Ändern-Schreiben-Operation. */
  update<T>(fn: (data: StoreData) => T | Promise<T>): Promise<T> {
    const run = this.chain.then(async () => {
      const data = await this.read();
      const result = await fn(data);
      await this.write(data);
      return result;
    });
    this.chain = run.catch(() => {});
    return run;
  }

  async getUser(userId: string): Promise<UserRecord | undefined> {
    return (await this.read()).users[userId];
  }

  async setTokens(userId: string, tokens: PinterestTokens, accountName?: string): Promise<void> {
    await this.update((d) => {
      const u = d.users[userId];
      if (!u) throw new Error("Nutzer nicht gefunden");
      u.pinterest = {
        enc: encrypt(this.key, tokens),
        connectedAt:
          accountName === undefined && u.pinterest ? u.pinterest.connectedAt : new Date().toISOString(),
        accountName: accountName ?? u.pinterest?.accountName ?? "",
      };
    });
  }

  async getTokens(userId: string): Promise<PinterestTokens | null> {
    const u = await this.getUser(userId);
    return u?.pinterest ? decrypt<PinterestTokens>(this.key, u.pinterest.enc) : null;
  }

  async clearTokens(userId: string): Promise<void> {
    await this.update((d) => {
      const u = d.users[userId];
      if (u) u.pinterest = null;
    });
  }
}
