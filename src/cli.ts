import { pathToFileURL } from "node:url";
import { generateApiKey, hashKey } from "./auth.js";
import { loadConfig } from "./config.js";
import { NAME_RE, Store } from "./store.js";
import { randomBytes } from "node:crypto";

const USAGE = "Verwendung: user add|list|remove|rotate|disconnect [name]";

export async function runCli(argv: string[], store: Store, out: (s: string) => void): Promise<number> {
  const [group, cmd, name] = argv;
  if (group !== "user" || !cmd) return fail(out, USAGE);
  if (cmd === "list") {
    const { users } = await store.read();
    for (const u of Object.values(users)) {
      out(`${u.name}\t${u.createdAt}\t${u.pinterest ? `verbunden (${u.pinterest.accountName})` : "nicht verbunden"}`);
    }
    return 0;
  }
  if (!["add", "remove", "rotate", "disconnect"].includes(cmd) || !name) return fail(out, USAGE);
  if (!NAME_RE.test(name)) return fail(out, "Ungültiger Name (a-z, 0-9, . _ -, 2-32 Zeichen).");

  return store.update((d) => {
    const entry = Object.entries(d.users).find(([, u]) => u.name === name);
    if (cmd === "add") {
      if (entry) return fail(out, "Nutzer existiert bereits.");
      const key = generateApiKey();
      d.users[randomBytes(8).toString("hex")] = { name, keyHash: hashKey(key), createdAt: new Date().toISOString(), pinterest: null };
      out(key);
      return 0;
    }
    if (!entry) return fail(out, "Nutzer nicht gefunden.");
    const [id, u] = entry;
    if (cmd === "remove") delete d.users[id];
    else if (cmd === "disconnect") u.pinterest = null;
    else {
      const key = generateApiKey();
      u.keyHash = hashKey(key);
      out(key);
    }
    return 0;
  });
}

function fail(out: (s: string) => void, msg: string): number {
  out(msg);
  return 1;
}

async function main(): Promise<void> {
  try {
    const config = loadConfig();
    const store = new Store(config.dataDir, config.encryptionKey);
    await store.init();
    const lines: string[] = [];
    const code = await runCli(process.argv.slice(2), store, (s) => lines.push(s));
    // Fehlermeldungen auf stderr, Ergebnisse auf stdout.
    for (const l of lines) (code === 0 ? console.log : console.error)(l);
    process.exit(code);
  } catch (err) {
    console.error(err instanceof Error ? err.message : "Fehler");
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
