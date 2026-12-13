# pinterest-mcp

MCP-Server für die Pinterest API v5. Er läuft als Container auf dem NAS (192.168.69.122, Port 8095) und wird im LAN von mehreren Kollegen genutzt. Jede Person verbindet ihr eigenes Pinterest-Konto und nutzt einen eigenen API-Key.

## Architektur

- Node 22, TypeScript, MCP-SDK 1.x, Transport Streamable HTTP im stateless Modus (`POST /mcp`).
- Express-App mit `/health`, `/mcp`, `/connect` und `/oauth/callback`.
- Pinterest-Verbindung pro Nutzer über OAuth, Tokens werden mit AES-256-GCM verschlüsselt.
- Speicher ist eine JSON-Datei (`DATA_DIR/store.json`, im Container `/data`), keine Datenbank.
- Admin-CLI `node dist/cli.js` zum Anlegen und Verwalten der Nutzer.

## Schnellstart lokal

Voraussetzung: Node.js 22.

```
npm ci
npm test
npm run build
node --env-file=.env dist/server.js
```

Die `.env` entsteht aus `.env.example`. Werte für Pinterest und `TOKEN_ENCRYPTION_KEY` eintragen.

## Dokumentation

- [docs/pinterest-app-einrichten.md](docs/pinterest-app-einrichten.md): Pinterest-Developer-App anlegen, Redirect-URI, Trial und Standard access.
- [docs/nas-deployment.md](docs/nas-deployment.md): Deployment auf der Synology per Container Manager, Nutzer anlegen, Update, Backup.
- [docs/clients.md](docs/clients.md): Anleitung für Kollegen, Verbindung mit Claude Code, Claude Desktop und anderen MCP-Clients.

## Sicherheitsmodell

- API-Keys werden nur als SHA-256-Hash gespeichert und per `timingSafeEqual` verglichen.
- Brute-Force-Bremse: pro Client-IP höchstens 10 Fehlversuche in 10 Minuten.
- Pinterest-Tokens liegen verschlüsselt (AES-256-GCM) im Store. Ohne `TOKEN_ENCRYPTION_KEY` sind sie nicht lesbar.
- Der Server ist stateless: keine Sitzungen, jeder Request wird neu authentifiziert.
- Keine CORS-Header. DNS-Rebinding-Schutz über `ALLOWED_HOSTS`.
- Lösch-Tools (`pinterest_pins_delete`, `pinterest_boards_delete`) existieren nur bei `ALLOW_DELETE=true`.
- OAuth: `state` ist einmalig, 10 Minuten gültig und per HttpOnly-Cookie an den Browser gebunden, der `/connect` gestartet hat.
- Brute-Force-Bremse: 10 Fehlversuche je IP in 10 Minuten, danach 429.
- Betrieb nur im LAN, ohne Portweiterleitung und ohne QuickConnect.

## Stand (2026-12-13)

- v1.0.0: 19 Tools, 32 Tests grün, Docker-Build und Smoke-Test erfolgreich.
- Offen: Pinterest-App anlegen (docs/pinterest-app-einrichten.md), danach Deployment auf dem NAS und ein Test mit echtem Konto.
- Ungeprüft gegen die echte API: `/search/pins`, `/search/boards` und der Sandbox-Host.

## Lizenz

Privat / intern. Keine Weitergabe außerhalb des Betriebs.
