# pinterest-mcp

MCP-Server für die Pinterest API v5. Läuft als Docker-Container auf dem NAS
(192.168.69.122:8095) und wird im LAN von mehreren Kollegen genutzt. Jede Person
verbindet ihr eigenes Pinterest-Konto. Node 22, TypeScript, MCP-SDK 1.x,
Streamable HTTP.

## Vokabular
Nutzer        Eine Person mit eigenem MCP-API-Key, angelegt per Admin-CLI (src/cli.ts).
API-Key       Bearer-Token am Endpunkt /mcp. Gespeichert wird nur der SHA-256-Hash.
Verbinden     OAuth-Ablauf über /connect, der Pinterest-Tokens an einen Nutzer bindet.
Store         data/store.json im Volume. Pinterest-Tokens darin mit AES-256-GCM verschlüsselt.
Sandbox       api-sandbox.pinterest.com, für Apps mit Trial Access (PINTEREST_API_BASE).
ALLOW_DELETE  Schalter in der .env. Nur bei true gibt es Lösch-Tools.

## Wer entscheidet
- Code: Auth, Validierung der IDs, Token-Refresh, ob Lösch-Tools existieren.
- Modell: welche Tools es im Auftrag des Nutzers aufruft. Der MCP-Client fragt den Nutzer.
- Mensch: Pinterest-App anlegen, .env füllen, Container im Container Manager anlegen,
  Nutzer anlegen, ALLOW_DELETE freigeben, push.

## Ablauf
1. Änderung im Code, dann `npm test` und `npm run build`.
2. `docker build .` lokal als Probe.
3. Commit, wenn grün. Push nur auf Ansage.
4. Auf dem NAS: Projektordner aktualisieren, im Container Manager Projekt neu bauen.

## Nicht
- .env, data/store.json oder Tokens lesen, ausgeben oder loggen.
- Zugriff ohne API-Key, CORS öffnen oder den Port ins Internet weiterleiten.
- Lösch-Tools ohne ALLOW_DELETE registrieren.
- Ein Nutzer darf nie mit den Pinterest-Tokens eines anderen arbeiten.
- Per SSH auf dem NAS arbeiten. Container legt der Mensch per GUI an.
