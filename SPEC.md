# Spezifikation pinterest-mcp

Verbindliche Vorgabe für die Umsetzung. Abweichungen nur mit Begründung im Bericht.

## Stack
- Node 22, TypeScript (strict), ESM (`"type": "module"`), Build mit `tsc` nach `dist/`.
- Laufzeit-Abhängigkeiten, möglichst wenige: `@modelcontextprotocol/sdk` (aktuelle 1.x), `zod`
  (die Version, die das SDK erwartet), `express`. Kein axios: native `fetch`. Kein dotenv:
  Variablen kommen über Docker `env_file`; lokal `node --env-file`.
- Tests: `vitest`. `npm test` muss ohne Netzwerk laufen (fetch gemockt bzw. Fake-Pinterest
  als lokaler HTTP-Server).
- Keine SQLite, kein natives Modul. Speicher ist eine JSON-Datei.

## Dateien
```
src/config.ts        Env lesen und prüfen (zod), Fehler mit klarer Meldung, kein Secret im Log
src/store.ts         JSON-Store mit atomarem Schreiben (tmp + rename), Mutex, AES-256-GCM
src/auth.ts          API-Keys erzeugen/hashen, Bearer-Middleware, Brute-Force-Bremse
src/pinterest.ts     API-Client pro Nutzer: fetch, Refresh, Fehler-Mapping
src/oauth.ts         /connect und /oauth/callback (inkl. manuellem Einfügen der Redirect-URL)
src/tools.ts         Registrierung aller MCP-Tools
src/server.ts        Express-App: /health, /mcp, /connect, /oauth/callback; Start
src/cli.ts           Admin-CLI
test/*.test.ts
Dockerfile, docker-compose.yml, .dockerignore, .env.example, .gitignore
```

## Konfiguration (.env.example, alle Namen genau so)
```
PORT=8095
PUBLIC_BASE_URL=http://192.168.1.50:8095
PINTEREST_APP_ID=
PINTEREST_APP_SECRET=
# Muss exakt so im Pinterest-Developer-Portal eingetragen sein.
PINTEREST_REDIRECT_URI=http://192.168.1.50:8095/oauth/callback
# Trial Access: https://api-sandbox.pinterest.com/v5
PINTEREST_API_BASE=https://api.pinterest.com/v5
# 32 Byte als Base64, erzeugen mit: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
TOKEN_ENCRYPTION_KEY=
ALLOW_DELETE=false
DATA_DIR=/data
# Kommagetrennt, für den DNS-Rebinding-Schutz. Leer = nur Host aus PUBLIC_BASE_URL + localhost.
ALLOWED_HOSTS=
```
`TOKEN_ENCRYPTION_KEY` muss genau 32 Byte nach Base64-Dekodierung ergeben, sonst Startabbruch.
`PINTEREST_APP_ID/SECRET` dürfen leer sein: Der Server startet dann trotzdem, /connect zeigt
"Pinterest-App noch nicht eingerichtet", Tools melden das ebenfalls.

## Store (DATA_DIR/store.json, Dateirechte 0600)
```json
{ "version": 1,
  "users": { "<userId>": {
      "name": "anna", "keyHash": "<sha256 hex>", "createdAt": "...",
      "pinterest": null | { "enc": "<base64 iv|tag|ciphertext>", "connectedAt": "...",
                            "accountName": "..." } } } }
```
- userId: zufällige 16 Hex-Zeichen. name: `^[a-z0-9][a-z0-9._-]{1,31}$`, eindeutig.
- `enc` entschlüsselt: `{ accessToken, refreshToken, expiresAt, refreshExpiresAt, scope }` (ms-Epoch).
- Schreiben über einen Promise-Mutex, damit parallele Refreshs nichts überschreiben.
- Store-Datei fehlt → leerer Store wird angelegt.
- Die CLI und der laufende Server greifen beide auf die Datei zu: Der Server liest den Store
  bei jedem Request neu (Datei ist klein) oder prüft mtime. Kein Caching, das neue Nutzer
  aus der CLI übersieht.

## API-Keys und Auth
- Key-Format: `pmcp_` + 32 Byte base64url. Nur bei Anlage einmal ausgeben, gespeichert wird
  SHA-256 hex. Vergleich mit `crypto.timingSafeEqual`.
- `/mcp` verlangt `Authorization: Bearer <key>`. Fehlt/falsch → 401 JSON-RPC-Fehler mit
  `WWW-Authenticate: Bearer`.
- Bremse: pro Client-IP max. 10 Fehlversuche in 10 Minuten, danach 429 bis Fensterende.
  In-Memory reicht.
- Keine CORS-Header. DNS-Rebinding-Schutz: Host-Header gegen ALLOWED_HOSTS prüfen
  (SDK-Option `allowedHosts`/`enableDnsRebindingProtection` oder eigene Middleware).
- Request-Body-Limit 8 MB (Base64-Bilder).

## MCP-Endpunkt
- `POST /mcp` Streamable HTTP im **stateless** Modus: pro Request neuer `McpServer` +
  `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })`, gebunden an den
  authentifizierten Nutzer. `GET/DELETE /mcp` → 405.
- Server-Name `pinterest-mcp`, Version aus package.json.
- `GET /health` → `{"status":"ok"}` ohne Auth, ohne Details.

## OAuth (Verbinden)
- `GET /connect`: schlichte HTML-Seite (deutsch, ohne externe Ressourcen, inline-CSS) mit
  Formular: API-Key eingeben → `POST /connect`.
- `POST /connect` (urlencoded): Key prüfen (gleiche Bremse). Bei Erfolg `state` = 32 Byte
  zufällig, im Speicher mit userId und Ablauf 10 min. Redirect 302 auf
  `https://www.pinterest.com/oauth/?client_id=..&redirect_uri=..&response_type=code&scope=..&state=..`
- Scopes: `user_accounts:read,boards:read,boards:read_secret,boards:write,boards:write_secret,pins:read,pins:read_secret,pins:write,pins:write_secret`
- `GET /oauth/callback?code&state`: state prüfen und einmalig verbrauchen, Code tauschen:
  `POST {PINTEREST_API_BASE}/oauth/token`, Header `Authorization: Basic base64(id:secret)`,
  `Content-Type: application/x-www-form-urlencoded`, Body
  `grant_type=authorization_code&code=..&redirect_uri=..&continuous_refresh=true`.
  Antwortfelder: `access_token, refresh_token, expires_in, refresh_token_expires_in, scope`.
  Danach `GET /user_account` für `username` → `accountName`. Erfolgsseite: "Verbunden als …".
  Fehlerseite ohne Details aus Pinterest-Antworten, die Tokens enthalten könnten.
- Fallback, falls Pinterest die LAN-Redirect-URI nicht annimmt: Auf /connect gibt es ein zweites
  Formular "Redirect-Adresse einfügen" (API-Key + komplette URL aus der Browserzeile). Der Server
  liest `code` und `state` daraus und macht denselben Tausch. Die Dokumentation erklärt beides.
- HTML-Ausgaben immer escapen. Seiten mit `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://www.pinterest.com`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`.

## Pinterest-Client (pro Nutzer)
- Basis aus `PINTEREST_API_BASE`. Pfad-IDs vorher validiert und mit `encodeURIComponent`.
- Vor jedem Aufruf: läuft das Access-Token in < 5 min ab → Refresh
  (`grant_type=refresh_token&refresh_token=..`, gleicher Basic-Header). Neuer refresh_token in
  der Antwort ersetzt den alten, sonst alten behalten. Ein Refresh pro Nutzer gleichzeitig
  (Promise pro userId merken).
- 401 von Pinterest → einmal Refresh und Wiederholung. Scheitert Refresh → Fehlermeldung an das
  Modell: "Pinterest-Verbindung abgelaufen. Bitte unter <PUBLIC_BASE_URL>/connect neu verbinden."
- Nicht verbunden → gleiche Art Meldung mit Link.
- 429 → Meldung "Rate-Limit von Pinterest erreicht, später erneut versuchen".
- Andere Fehler → Status + `message` aus der Pinterest-Antwort (kein Token, keine Header).
- Timeout 30 s per AbortSignal.

## Tools
Rückgabe: `content: [{type:"text", text: JSON.stringify(data, null, 2)}]`; bei Fehlern
`isError: true` mit deutschem Text. Listen haben `page_size` (1–100, Default 25) und `bookmark`.
IDs: zod `^[0-9A-Za-z_-]{1,64}$`. Datumsfelder `YYYY-MM-DD`. Jedes Tool hat eine kurze
englische `description` und `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`).

| Tool | Methode und Pfad | Parameter |
|---|---|---|
| pinterest_user_get | GET /user_account | – |
| pinterest_user_analytics | GET /user_account/analytics | start_date, end_date, metric_types? (Liste) |
| pinterest_boards_list | GET /boards | page_size?, bookmark?, privacy? (PUBLIC, PROTECTED, SECRET, ALL) |
| pinterest_boards_get | GET /boards/{board_id} | board_id |
| pinterest_boards_create | POST /boards | name, description?, privacy? (PUBLIC, PROTECTED, SECRET) |
| pinterest_boards_update | PATCH /boards/{board_id} | board_id, name?, description?, privacy? |
| pinterest_board_pins_list | GET /boards/{board_id}/pins | board_id, page_size?, bookmark? |
| pinterest_board_sections_list | GET /boards/{board_id}/sections | board_id, page_size?, bookmark? |
| pinterest_board_sections_create | POST /boards/{board_id}/sections | board_id, name |
| pinterest_pins_list | GET /pins | page_size?, bookmark? |
| pinterest_pins_get | GET /pins/{pin_id} | pin_id |
| pinterest_pins_create | POST /pins | board_id, board_section_id?, title?, description?, link? (URL), alt_text?, image_url? ODER image_base64 + content_type (image/jpeg, image/png) – genau eins von beiden |
| pinterest_pins_update | PATCH /pins/{pin_id} | pin_id, title?, description?, link?, alt_text?, board_id?, board_section_id?, note? |
| pinterest_pins_save | POST /pins/{pin_id}/save | pin_id, board_id?, board_section_id? |
| pinterest_pins_analytics | GET /pins/{pin_id}/analytics | pin_id, start_date, end_date, metric_types (Liste, Default ["IMPRESSION","SAVE","PIN_CLICK","OUTBOUND_CLICK"]) |
| pinterest_search_pins | GET /search/pins | query, bookmark? |
| pinterest_search_boards | GET /search/boards | query, page_size?, bookmark? |
| pinterest_pins_delete | DELETE /pins/{pin_id} | pin_id – nur bei ALLOW_DELETE=true |
| pinterest_boards_delete | DELETE /boards/{board_id} | board_id – nur bei ALLOW_DELETE=true |

pins_create baut `media_source` als `{source_type:"image_url", url}` bzw.
`{source_type:"image_base64", content_type, data}`. image_url nur http/https.
Query-Parameter-Listen (metric_types) kommagetrennt.

## Admin-CLI (`node dist/cli.js`, im Container per `docker exec`)
```
user add <name>         legt Nutzer an, gibt den API-Key EINMAL aus
user list               Name, angelegt, verbunden ja/nein + Pinterest-Konto (nie Tokens)
user remove <name>      löscht Nutzer samt Tokens
user rotate <name>      neuer API-Key, alter ungültig
user disconnect <name>  löscht nur die Pinterest-Tokens
```
Exit-Code ≠ 0 bei Fehlern. Kein Secret außer dem neuen Key auf stdout.

## Logging
Eine Zeile pro Request: Zeit, Methode, Pfad, Status, Nutzername (falls bekannt), Tool-Name.
Nie Keys, Tokens, Codes, Query-Strings von /oauth/callback oder Request-Bodys.

## Docker
- Multi-Stage: Build-Stage `node:22-alpine` mit `npm ci` und `npm run build`; Laufzeit-Stage
  `node:22-alpine` mit `npm ci --omit=dev`, nur `dist/` und package*.json, `USER node`,
  `HEALTHCHECK` per `wget -qO- http://127.0.0.1:8095/health`, `EXPOSE 8095`.
- docker-compose.yml: `build: .`, image `pinterest-mcp:latest`, container_name `pinterest-mcp`,
  `ports: "8095:8095"`, `env_file: .env`, `volumes: ./data:/data`, `restart: unless-stopped`,
  `mem_limit: 256m`, `read_only: true`, `tmpfs: /tmp`, `security_opt: no-new-privileges:true`,
  `cap_drop: [ALL]`. Kommentarkopf wie bei den anderen NAS-Projekten: nur LAN,
  keine Portweiterleitung, kein QuickConnect.
- `/data` muss für UID 1000 (node) beschreibbar sein: In der Doku erwähnen. Der Server meldet beim
  Start verständlich, wenn er nicht schreiben kann.

## Tests (mindestens)
- store: Verschlüsselung Hin/Rück, falscher Schlüssel schlägt fehl, atomares Schreiben, Mutex.
- auth: gültiger Key, falscher Key 401, Bremse 429.
- pinterest: Refresh bei bald ablaufendem Token, 401 → Refresh → Retry, Refresh-Fehler →
  Neu-verbinden-Meldung, parallele Aufrufe → nur ein Refresh.
- tools: ohne ALLOW_DELETE keine Lösch-Tools in tools/list, mit → vorhanden; ungültige ID wird
  abgewiesen; pins_create mit beiden oder keiner Bildquelle wird abgewiesen.
- e2e: App in-process starten, Fake-Pinterest als lokaler Server, MCP-Client aus dem SDK
  (`StreamableHTTPClientTransport` mit Bearer-Header) ruft tools/list und pinterest_boards_list
  auf; Nutzer A sieht nie Daten mit Token von Nutzer B.
- oauth: state wird geprüft und nur einmal akzeptiert; Callback speichert verschlüsselte Tokens.

---

# v1.1: Öffentliches Repo (Stand 2026-12-13)

Repo wird öffentlich: github.com/iTzPNDRA/pinterest-mcp, Lizenz MIT, forkbar.
Keine privaten Angaben im Repo (keine echte LAN-IP, keine Namen, keine Firma).
Beispieladresse überall: `http://192.168.1.50:8095`.

## Neue Tools
| Tool | Methode und Pfad | Parameter |
|---|---|---|
| pinterest_board_sections_update | PATCH /boards/{board_id}/sections/{section_id} | board_id, section_id, name |
| pinterest_board_section_pins_list | GET /boards/{board_id}/sections/{section_id}/pins | board_id, section_id, page_size?, bookmark? |
| pinterest_user_top_pins | GET /user_account/analytics/top_pins | start_date, end_date, sort_by (ENGAGEMENT, IMPRESSION, OUTBOUND_CLICK, PIN_CLICK, SAVE), num_of_pins? (1–50, Default 10) |
| pinterest_board_sections_delete | DELETE /boards/{board_id}/sections/{section_id} | board_id, section_id – nur bei ALLOW_DELETE=true |

Damit 23 Tools, davon 3 Lösch-Tools (pins_delete, boards_delete, board_sections_delete).
ALLOW_DELETE bleibt Standard `false`.

## Änderungen
- `PUBLIC_BASE_URL` Default `http://localhost:8095`.
- package.json: version 1.1.0, license MIT, description, repository, keywords.
- Docker-Image auf GHCR: `ghcr.io/itzpndra/pinterest-mcp` (`latest` von main, `vX.Y.Z` von Tags),
  linux/amd64 + linux/arm64, OCI-Labels (source, description, licenses).
- docker-compose.yml nutzt `image: ghcr.io/itzpndra/pinterest-mcp:latest`; Build aus Quelle als
  auskommentierte Alternative. Kommentarkopf generisch (nur LAN, kein Port ins Internet).
- `.github/workflows/ci.yml`: push/PR → npm ci, typecheck, test, build, docker build (ohne push).
- `.github/workflows/release.yml`: push auf main und Tags `v*` → buildx multi-arch → GHCR,
  `permissions: contents: read, packages: write`, Actions auf Major-Versionen gepinnt.
- `.github/dependabot.yml`: npm, github-actions, docker; wöchentlich.
- CHANGELOG.md, LICENSE (MIT, Copyright 2026 iTzPNDRA), SECURITY.md, CONTRIBUTING.md.
