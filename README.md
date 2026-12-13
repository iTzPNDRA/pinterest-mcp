# pinterest-mcp

[![CI](https://github.com/iTzPNDRA/pinterest-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/iTzPNDRA/pinterest-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## In English

pinterest-mcp is an MCP server for the Pinterest API v5. It runs as a Docker container on a local network, and each person connects their own Pinterest account to an AI assistant such as Claude Code or Claude Desktop. The image is published as `ghcr.io/itzpndra/pinterest-mcp`, and the project is licensed under the MIT License. The documentation is in German and lives in the `docs/` folder.

## Was es ist

pinterest-mcp verbindet einen KI-Assistenten mit der Pinterest API v5 über das Model Context Protocol (MCP). Der Assistent kann Boards, Abschnitte und Pins lesen, anlegen, ändern und durchsuchen sowie Kennzahlen abrufen. Der Server ist für ein lokales Netz gedacht: Mehrere Nutzer betreiben ihn gemeinsam, jede Person mit eigenem API-Key und eigenem Pinterest-Konto.

## Funktionen

- 23 Tools für Konto, Boards, Abschnitte, Pins, Suche und Analytics (Liste unten).
- Pro Nutzer eine eigene Pinterest-Verbindung per OAuth. Jeder Nutzer sieht nur das eigene Konto.
- Pinterest-Tokens liegen verschlüsselt (AES-256-GCM) in einer JSON-Datei, keine Datenbank.
- CLI zum Anlegen und Verwalten der Nutzer (`node dist/cli.js`).
- Transport: Streamable HTTP im stateless Modus (`POST /mcp`).

## Schnellstart mit Docker

Voraussetzungen: Docker (oder der Container Manager einer Synology), eine Pinterest-App (siehe [docs/pinterest-app-einrichten.md](docs/pinterest-app-einrichten.md)).

1. Einen Ordner anlegen, darin die Datei `docker-compose.yml` aus diesem Repo und einen Unterordner `data`.
2. Die Datei `.env` aus `.env.example` erzeugen und die Werte eintragen. Den Schlüssel `TOKEN_ENCRYPTION_KEY` erzeugt man mit dem Befehl unter [Konfiguration](#konfiguration). Vollständige Anleitung mit PowerShell-Variante: [docs/nas-deployment.md](docs/nas-deployment.md).
3. Im Ordner starten:

   ```
   docker compose pull
   docker compose up -d
   ```

4. Prüfen: `http://localhost:8095/health` muss `{"status":"ok"}` liefern. Im lokalen Netz ist es die Adresse des Hosts, z. B. `http://192.168.1.50:8095/health` (Beispiel, eigene Server-IP einsetzen).
5. Nutzer anlegen. Der API-Key wird einmal ausgegeben:

   ```
   docker exec -it pinterest-mcp node dist/cli.js user add nutzer-a
   ```

Der Ordner `data` muss für die UID 1000 beschreibbar sein. Details dazu stehen in [docs/nas-deployment.md](docs/nas-deployment.md).

## Clients

Verbinden lässt sich der Server mit Claude Code (`claude mcp add`), Claude Desktop (über `mcp-remote`) und anderen MCP-Clients. Die Schritte stehen in [docs/clients.md](docs/clients.md).

## Tools

Die Tabelle zeigt alle 23 Tools. Die drei Lösch-Tools stehen nur zur Verfügung, wenn `ALLOW_DELETE=true` gesetzt ist.

| Tool | Methode und Pfad | Zweck |
|---|---|---|
| `pinterest_user_get` | GET /user_account | Zeigt das verbundene Pinterest-Konto. |
| `pinterest_user_analytics` | GET /user_account/analytics | Kennzahlen des Kontos für einen Zeitraum. |
| `pinterest_user_top_pins` | GET /user_account/analytics/top_pins | Die Pins mit den meisten Aufrufen, Speicherungen oder Klicks. |
| `pinterest_boards_list` | GET /boards | Listet die Boards, optional nach Sichtbarkeit gefiltert. |
| `pinterest_boards_get` | GET /boards/{board_id} | Details zu einem Board. |
| `pinterest_boards_create` | POST /boards | Legt ein Board an. |
| `pinterest_boards_update` | PATCH /boards/{board_id} | Ändert Name, Beschreibung oder Sichtbarkeit. |
| `pinterest_board_pins_list` | GET /boards/{board_id}/pins | Listet die Pins eines Boards. |
| `pinterest_board_sections_list` | GET /boards/{board_id}/sections | Listet die Abschnitte eines Boards. |
| `pinterest_board_sections_create` | POST /boards/{board_id}/sections | Legt einen Abschnitt an. |
| `pinterest_board_sections_update` | PATCH /boards/{board_id}/sections/{section_id} | Benennt einen Abschnitt um. |
| `pinterest_board_section_pins_list` | GET /boards/{board_id}/sections/{section_id}/pins | Listet die Pins eines Abschnitts. |
| `pinterest_pins_list` | GET /pins | Listet die eigenen Pins. |
| `pinterest_pins_get` | GET /pins/{pin_id} | Details zu einem Pin. |
| `pinterest_pins_create` | POST /pins | Erstellt einen Pin aus einem Bild (URL oder Base64) auf einem Board. |
| `pinterest_pins_update` | PATCH /pins/{pin_id} | Ändert Titel, Beschreibung, Link, Alternativtext oder Board. |
| `pinterest_pins_save` | POST /pins/{pin_id}/save | Speichert einen fremden Pin in einem eigenen Board. |
| `pinterest_pins_analytics` | GET /pins/{pin_id}/analytics | Kennzahlen zu einem Pin für einen Zeitraum. |
| `pinterest_search_pins` | GET /search/pins | Sucht Pins nach Begriff. |
| `pinterest_search_boards` | GET /search/boards | Sucht Boards nach Begriff. |
| `pinterest_pins_delete` | DELETE /pins/{pin_id} | Löscht einen Pin. Nur bei `ALLOW_DELETE=true`. |
| `pinterest_boards_delete` | DELETE /boards/{board_id} | Löscht ein Board. Nur bei `ALLOW_DELETE=true`. |
| `pinterest_board_sections_delete` | DELETE /boards/{board_id}/sections/{section_id} | Löscht einen Abschnitt. Nur bei `ALLOW_DELETE=true`. |

### Löschen ist standardmäßig aus

`ALLOW_DELETE` steht standardmäßig auf `false`. Dann gibt es die drei Lösch-Tools nicht, und kein Client kann Pins, Boards oder Abschnitte löschen. Der Betreiber schaltet das Löschen frei, indem er in der `.env` `ALLOW_DELETE=true` setzt und den Container neu startet. Nach Gebrauch lässt sich die Freigabe wieder auf `false` setzen.

## Konfiguration

Alle Werte stehen in der `.env`. Die Vorlage ist `.env.example`.

| Variable | Vorgabe | Bedeutung |
|---|---|---|
| `PORT` | `8095` | Port des Servers im Container. |
| `PUBLIC_BASE_URL` | `http://localhost:8095` | Adresse, unter der Nutzer den Server erreichen. Beispiel in `.env.example`: `http://192.168.1.50:8095` (Beispieladresse, eigene Server-IP einsetzen). |
| `PINTEREST_APP_ID` | leer | App ID aus dem Pinterest-Developer-Portal. |
| `PINTEREST_APP_SECRET` | leer | App Secret aus dem Pinterest-Developer-Portal. Nie in Git, Chats oder Logs. |
| `PINTEREST_REDIRECT_URI` | leer | Muss exakt so im Pinterest-Portal eingetragen sein. Beispiel: `http://192.168.1.50:8095/oauth/callback` (eigene Server-IP einsetzen). |
| `PINTEREST_API_BASE` | `https://api.pinterest.com/v5` | Standard access. Bei Trial access `https://api-sandbox.pinterest.com/v5`. |
| `TOKEN_ENCRYPTION_KEY` | leer | 32 Byte als Base64. Pflicht: Ohne gültigen Wert bricht der Server beim Start ab. |
| `ALLOW_DELETE` | `false` | `true` gibt die drei Lösch-Tools frei (siehe oben). |
| `DATA_DIR` | `/data` | Speicherort der Store-Datei im Container. Im Container nicht ändern. |
| `ALLOWED_HOSTS` | leer | Kommagetrennte Host-Namen für den DNS-Rebinding-Schutz. Leer heißt: nur der Host aus `PUBLIC_BASE_URL` und `localhost`. |

Den Schlüssel `TOKEN_ENCRYPTION_KEY` erzeugt man mit Node.js 22:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Den Schlüssel nie ändern, sobald Nutzer verbunden sind. Dann sind alle gespeicherten Pinterest-Verbindungen unlesbar und müssen neu hergestellt werden.

## Sicherheitsmodell

- API-Keys werden nur als SHA-256-Hash gespeichert und mit `crypto.timingSafeEqual` verglichen.
- Brute-Force-Bremse: pro Client-IP höchstens 10 Fehlversuche in 10 Minuten, danach HTTP 429.
- Pinterest-Tokens liegen AES-256-GCM-verschlüsselt im Store. Ohne `TOKEN_ENCRYPTION_KEY` sind sie nicht lesbar.
- OAuth-`state` ist einmalig, 10 Minuten gültig und an den Browser gebunden, der `/connect` gestartet hat.
- Keine CORS-Header. DNS-Rebinding-Schutz über `ALLOWED_HOSTS`.
- Der Server ist stateless: keine Sitzungen, jeder Request wird neu authentifiziert.
- Gedacht für den Betrieb im lokalen Netz, ohne Portweiterleitung ins Internet.

Details und Meldung von Sicherheitslücken: [SECURITY.md](SECURITY.md).

## Entwicklung

Voraussetzung: Node.js 22.

```
npm ci
npm test
npx tsc --noEmit
npm run build
```

Lokal starten: Die `.env` aus `.env.example` anlegen. Dabei `DATA_DIR` auf einen beschreibbaren Ordner setzen, z. B. `./data`, weil `/data` nur im Container existiert. Dann:

```
node --env-file=.env dist/server.js
```

Beiträge sind willkommen. Ablauf und Regeln stehen in [CONTRIBUTING.md](CONTRIBUTING.md).

## Dokumentation

- [docs/pinterest-app-einrichten.md](docs/pinterest-app-einrichten.md): Pinterest-Developer-App anlegen, Redirect-URI, Trial und Standard access.
- [docs/nas-deployment.md](docs/nas-deployment.md): Betrieb auf einem NAS oder Docker-Host, Nutzer anlegen, Update, Backup.
- [docs/clients.md](docs/clients.md): Verbindung mit Claude Code, Claude Desktop und anderen MCP-Clients.

## Stand

- Version 1.1.0: 23 Tools, Tests und Docker-Build in CI.
- Ungeprüft gegen die echte Pinterest-API: `/search/pins`, `/search/boards` und der Sandbox-Host.

## Hinweis

pinterest-mcp steht in keiner Verbindung zu Pinterest. Pinterest ist eine Marke von Pinterest, Inc.

## Lizenz

MIT. Siehe [LICENSE](LICENSE).
