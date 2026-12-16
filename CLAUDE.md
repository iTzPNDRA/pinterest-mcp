# pinterest-mcp

MCP-Server für die Pinterest API v5, Open Source (MIT). Läuft als Docker-Container im
lokalen Netz (Port 8095) und wird von mehreren Personen genutzt. Jede Person verbindet
ihr eigenes Pinterest-Konto. Node 26, TypeScript, MCP-SDK 1.x, Streamable HTTP.
Image: ghcr.io/itzpndra/pinterest-mcp.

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
- Mensch: Pinterest-App anlegen, .env füllen, Container anlegen, Nutzer anlegen,
  ALLOW_DELETE freigeben, push und Release-Tags.

## Ablauf
1. Änderung im Code, dann `npm test`, `npx tsc --noEmit` und `npm run build`.
2. Neue Tools nur mit Test. SPEC.md und die Tool-Liste in README.md, README.de.md und docs nachziehen.
3. `docker build .` lokal als Probe.
4. Commit, wenn grün. Push nur auf Ansage. Push auf main baut `latest` auf GHCR,
   ein Tag `vX.Y.Z` baut die Version. CHANGELOG.md und package.json-Version vorher anheben.

## Nicht
- .env, data/store.json oder Tokens lesen, ausgeben oder loggen.
- Zugriff ohne API-Key, CORS öffnen oder Port-Weiterleitung ins Internet empfehlen.
- Lösch-Tools ohne ALLOW_DELETE registrieren.
- Ein Nutzer darf nie mit den Pinterest-Tokens eines anderen arbeiten.
- Private Angaben ins Repo (echte IPs, Namen, Firmen). Beispieladresse: 192.168.1.50.
