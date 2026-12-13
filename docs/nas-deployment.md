# Deployment auf einem NAS oder Docker-Host

Der MCP-Server läuft als Container auf einem NAS (Beispiel: Synology) oder auf einem anderen Docker-Host im lokalen Netz, Port **8095**. Die Adresse **192.168.1.50** in dieser Anleitung ist nur ein Beispiel. Überall, wo sie steht, die eigene Server-IP einsetzen.

Die Einrichtung ist für die Weboberfläche gedacht (DSM, File Station, Container Manager). Es ist kein SSH nötig. Das Image kommt fertig gebaut aus der GitHub Container Registry, ein Build auf dem NAS ist nicht nötig (Build aus Quelle als Alternative am Ende).

Vorher die Pinterest-App anlegen, siehe [pinterest-app-einrichten.md](pinterest-app-einrichten.md).

Begriffe: **DSM** ist die Weboberfläche der Synology. **File Station** ist der Dateimanager darin. **Container Manager** ist die Docker-Oberfläche. Menüpunkte können je nach DSM-Version abweichen (bitte im eigenen DSM prüfen).

## Sicherheit vorab

- Nur im lokalen Netz betreiben. Keine Portweiterleitung im Router, kein QuickConnect, kein Zugriff aus dem Internet.
- Die `.env` enthält Secrets (Pinterest-Secret, Verschlüsselungsschlüssel). Sie gehört nur dem Betreiber und nie in ein Git-Repo.
- Ohne den Schlüssel `TOKEN_ENCRYPTION_KEY` sind die gespeicherten Pinterest-Tokens wertlos. Der Schlüssel muss mit gesichert werden (siehe Backup).

## Was am Ende auf dem NAS liegt

```
pinterest-mcp/
  docker-compose.yml   aus dem Repo, zieht das fertige Image
  .env                 eigene Werte und Schlüssel (nicht aus dem Repo)
  data/                Store mit Nutzern und verschlüsselten Tokens
```

## Schritt 1: Ordner anlegen

1. DSM öffnen, **File Station** starten.
2. Im Ordner `docker` (falls nicht vorhanden: anlegen) den Ordner **pinterest-mcp** erstellen.
3. Darin den Unterordner **data** erstellen.

Ergebnis: `/volume1/docker/pinterest-mcp/data`

## Schritt 2: docker-compose.yml hochladen

Die Datei `docker-compose.yml` aus dem Projekt mit **Hochladen** in den Ordner `/volume1/docker/pinterest-mcp` übertragen. Sie verweist auf das Image `ghcr.io/itzpndra/pinterest-mcp:latest`. Der Container Manager zieht es in Schritt 5. Weitere Projektdateien sind für diesen Weg nicht nötig.

## Schritt 3: .env erzeugen

Die `.env` wird auf dem PC erzeugt, danach in den Ordner hochgeladen. Dafür braucht man die Datei `.env.example` aus dem Projekt. Der Schlüssel wird dabei gleich eingetragen.

**Variante A: PowerShell (PowerShell 7 bzw. `pwsh`) im Ordner, in dem `.env.example` liegt:**

```
$k=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)); (Get-Content .env.example) -replace '^TOKEN_ENCRYPTION_KEY=.*',"TOKEN_ENCRYPTION_KEY=$k" | Set-Content -Encoding utf8NoBOM .env
```

Der Befehl schreibt eine Datei `.env` mit einem neuen Schlüssel. Die Endung ist `.env` ohne `.txt`.

**Variante B: mit Node.js 22:**

1. Im Terminal ausführen:

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

2. Die ausgegebene Zeile kopieren. `.env.example` als `.env` speichern (Dateiname exakt `.env`, kein `.txt` am Ende).
3. In der `.env` den Wert hinter `TOKEN_ENCRYPTION_KEY=` durch die kopierte Zeile ersetzen.

**Danach die Werte in der `.env` eintragen:**

| Variable | Wert |
|---|---|
| `PORT` | `8095` |
| `PUBLIC_BASE_URL` | `http://192.168.1.50:8095` (eigene Server-IP einsetzen) |
| `PINTEREST_APP_ID` | aus dem Pinterest-Portal |
| `PINTEREST_APP_SECRET` | aus dem Pinterest-Portal |
| `PINTEREST_REDIRECT_URI` | `http://192.168.1.50:8095/oauth/callback` (eigene Server-IP einsetzen; oder die localhost-Variante, siehe Pinterest-Anleitung) |
| `PINTEREST_API_BASE` | `https://api-sandbox.pinterest.com/v5` bei Trial, sonst `https://api.pinterest.com/v5` (bitte im Portal prüfen) |
| `TOKEN_ENCRYPTION_KEY` | siehe oben, nicht ändern, sobald Nutzer verbunden sind |
| `ALLOW_DELETE` | `false` (Standard, siehe Abschnitt ALLOW_DELETE) |
| `DATA_DIR` | `/data` (nicht ändern) |
| `ALLOWED_HOSTS` | leer lassen |

Die Pinterest-Werte können leer bleiben, der Server startet dann trotzdem. Die Verbindung von Nutzern geht erst, wenn App ID und Secret gesetzt sind.

Die fertige `.env` mit **Hochladen** in `/volume1/docker/pinterest-mcp` übertragen.

## Schritt 4: Berechtigungen für den Datenordner

Der Container läuft als Benutzer mit der UID **1000**. Der Ordner `data` muss für diese UID beschreibbar sein. Sonst meldet der Server beim Start, dass er nicht schreiben kann.

Wichtig auf der Synology: Ordner in freigegebenen Ordnern werden über ACLs gesteuert. Nur den Eigentümer auf 1000 zu setzen reicht deshalb meist nicht. Im Protokoll steht dann weiter `DATA_DIR /data ist nicht beschreibbar`.

Variante A, über File Station (einfach):

1. Rechtsklick auf den Ordner `data`, **Eigenschaften**, Reiter **Berechtigung**.
2. **Erstellen**, Benutzer oder Gruppe **Everyone**, **Lesen** und **Schreiben** anhaken, **OK**, **Speichern**.
3. Container neu starten.

Folge: Andere DSM-Benutzer mit Zugriff auf den freigegebenen Ordner könnten `store.json` lesen. Die Pinterest-Tokens darin sind verschlüsselt, API-Keys liegen nur als Hash vor.

Variante B, einmalig über den Aufgabenplaner (nur der Container hat Zugriff):

1. DSM, **Systemsteuerung**, **Aufgabenplaner**, **Erstellen**, **Geplante Aufgabe**, **Benutzerdefiniertes Skript**.
2. Benutzer: **root**. Aufgabe: `pinterest-mcp Rechte`.
3. Befehl:

   ```
   synoacltool -del /volume1/docker/pinterest-mcp/data
   chown 1000:1000 /volume1/docker/pinterest-mcp/data
   chmod 700 /volume1/docker/pinterest-mcp/data
   ```

4. Speichern, dann die Aufgabe **Ausführen** lassen. Danach die Aufgabe wieder löschen.
5. Container neu starten.

## Schritt 5: Projekt im Container Manager anlegen

1. DSM, **Container Manager**, Menüpunkt **Projekt**.
2. **Erstellen** klicken.
3. Projektname: `pinterest-mcp`.
4. Pfad: `/volume1/docker/pinterest-mcp`.
5. Quelle: **Vorhandene docker-compose.yml** verwenden (die Datei im Ordner wird erkannt).
6. Weiter, dann **Fertig** bzw. **Erstellen**. Der Container Manager zieht das Image `ghcr.io/itzpndra/pinterest-mcp:latest` und startet den Container (kann einige Minuten dauern).

Ist das Projekt fertig, steht der Container `pinterest-mcp` im Status **Läuft**.

## Schritt 6: Prüfen

1. Im Browser http://192.168.1.50:8095/health öffnen (eigene Server-IP einsetzen).
2. Erwartete Antwort: `{"status":"ok"}`.
3. Schlägt das fehl, im Container Manager unter **Container**, **pinterest-mcp**, **Protokoll** nachsehen. Häufige Ursachen:
   - `TOKEN_ENCRYPTION_KEY` fehlt oder ist kein 32 Byte großer Base64-Wert. Der Server bricht dann beim Start ab.
   - `/data` ist nicht beschreibbar (Schritt 4 wiederholen).
   - Ein Tippfehler in der `.env` (Name oder Leerzeichen).
   - Die Meldung `Failed to load .env`: siehe Abschnitt unten.

## Schritt 7: Ersten Nutzer anlegen

Jede Person bekommt einen eigenen API-Key. Dazu wird ein Befehl im Container ausgeführt. Die Anlage übernimmt der Betreiber.

1. Container Manager, **Container**, **pinterest-mcp** anklicken.
2. Reiter **Terminal** öffnen (bzw. **Befehl ausführen**, je nach DSM-Version; bitte im eigenen DSM prüfen). Erstellen, Shell `/bin/sh` wählen.
3. Befehl eingeben, Name im Format `^[a-z0-9][a-z0-9._-]{1,31}$` (nur Kleinbuchstaben, Ziffern, Punkt, Bindestrich, Unterstrich). Beispiel:

   ```
   node dist/cli.js user add nutzer-a
   ```

4. Die Ausgabe enthält den API-Key **genau einmal**. Ihn sofort in einen Passwortmanager übernehmen und dem Nutzer auf sicherem Weg geben (nicht per Chat oder unverschlüsselter Mail).

Der Key wird nur als SHA-256-Hash gespeichert. Ein verlorener Key kann nicht angezeigt werden, nur durch `user rotate` ersetzt werden.

## CLI-Befehle

Alle Befehle laufen im Container, wie in Schritt 7 beschrieben: `node dist/cli.js <Befehl>`.

| Befehl | Wirkung |
|---|---|
| `node dist/cli.js user add <name>` | Legt einen Nutzer an und gibt den API-Key **einmal** aus. |
| `node dist/cli.js user list` | Zeigt Name, Anlagedatum, ob verbunden (ja/nein) und das Pinterest-Konto. Tokens werden nie angezeigt. |
| `node dist/cli.js user remove <name>` | Löscht den Nutzer samt Pinterest-Tokens. |
| `node dist/cli.js user rotate <name>` | Erzeugt einen neuen API-Key. Der alte ist danach ungültig. Der neue Key wird einmal ausgegeben. |
| `node dist/cli.js user disconnect <name>` | Löscht nur die Pinterest-Tokens. Der Nutzer bleibt und kann sich neu verbinden. |

Ein Exit-Code ungleich 0 zeigt einen Fehler an. Bei Fehlern meldet der Befehl einen Text, aber nie Tokens oder Schlüssel.

## Fehler: Failed to load .env

Der Container startet nicht, und das Protokoll zeigt `Failed to load .env`. Die Datei wird beim Start nicht gefunden. Ursachen:

- **Die Datei fehlt.** Im Ordner `/volume1/docker/pinterest-mcp` muss eine Datei `.env` liegen.
- **Die Datei heißt `.env.txt`.** Windows blendet Dateiendungen oft aus, deshalb sieht der Name im Explorer wie `.env` aus. Im Explorer unter **Ansicht** die Dateinamenerweiterungen einblenden und umbenennen in `.env`. Die Variante A oben erzeugt die Datei ohne `.txt`.
- **Die Datei liegt im falschen Ordner.** Sie muss neben der `docker-compose.yml` liegen, nicht in `data/` und nicht im Ordner darüber.

Nach dem Beheben das Projekt im Container Manager neu starten.

## Update-Ablauf

Der Ordner `data` und die `.env` bleiben beim Update erhalten.

1. Sicherung machen (Abschnitt Backup).
2. Im Container Manager unter **Projekt** das Projekt `pinterest-mcp` **Stoppen**.
3. Bei einer neuen Version die `docker-compose.yml` ersetzen. **Nicht** `data/` und **nicht** `.env` löschen oder überschreiben.
4. Im Container Manager **Projekt aktualisieren** bzw. das Image neu ziehen (bitte im eigenen DSM prüfen), danach **Starten**.
5. http://192.168.1.50:8095/health prüfen (eigene Server-IP einsetzen).

Bei Änderungen an der `.env` (z. B. nach Standard access) ebenfalls Schritt 4 bis 5 ausführen. Die Änderung wirkt erst nach dem Neustart.

## Backup

Zu sichern sind zusammen:

- `/volume1/docker/pinterest-mcp/data/store.json` (Nutzer, verschlüsselte Pinterest-Tokens)
- `/volume1/docker/pinterest-mcp/.env` (enthält den Schlüssel)

Beide Dateien gehören immer zusammen in dieselbe Sicherung. Ohne `.env` ist `store.json` unbrauchbar, ohne `store.json` fehlen alle Nutzer.

Empfehlung: Hyper Backup mit Verschlüsselung, Ziel außerhalb dieses NAS (bitte im eigenen DSM prüfen). Die Sicherung wie ein Passwort behandeln.

## ALLOW_DELETE

- Standard: `ALLOW_DELETE=false`. Dann gibt es die Tools `pinterest_pins_delete`, `pinterest_boards_delete` und `pinterest_board_sections_delete` nicht. Nutzer können dann nichts löschen.
- Auf `true` setzen, nur wenn der Betreiber das Löschen von Pins, Boards und Abschnitten über den Assistenten ausdrücklich freigeben will.
- Nach der Änderung: `.env` speichern, Projekt neu starten bzw. aktualisieren (Update-Ablauf, Schritt 4 bis 5).
- Die Freigabe wieder auf `false` setzen, sobald sie nicht mehr gebraucht wird.

## Optional: HTTPS über den DSM-Reverse-Proxy

Das ist nicht nötig, der Betrieb im lokalen Netz per http funktioniert. Wer HTTPS im lokalen Netz möchte:

1. DSM, **Systemsteuerung**, **Anmeldeportal**, **Erweitert**, **Reverse Proxy**, **Erstellen**.
2. Quelle: HTTPS, Hostname (z. B. `pinterest.<hausdomäne>`), Port 443. Ziel: HTTP, `localhost`, Port 8095.
3. Zertifikat für diesen Namen eintragen (bitte im eigenen DSM prüfen, z. B. über Let's Encrypt oder ein eigenes Zertifikat).
4. In der `.env` anpassen:

   ```
   PUBLIC_BASE_URL=https://pinterest.<hausdomäne>
   PINTEREST_REDIRECT_URI=https://pinterest.<hausdomäne>/oauth/callback
   ALLOWED_HOSTS=pinterest.<hausdomäne>,192.168.1.50:8095
   ```

5. Dieselbe Redirect-URI im Pinterest-Portal eintragen (**Configure**, **Redirect URIs**). Pinterest muss die neue Adresse akzeptieren (bitte im Portal prüfen).
6. Projekt neu starten bzw. aktualisieren. Alle Nutzer verwenden danach die neue Adresse in `/connect` und in ihren Client-Einstellungen.

Die `ALLOWED_HOSTS` wehrt Anfragen mit fremden Host-Namen ab (DNS-Rebinding-Schutz). Leer heißt: nur der Host aus `PUBLIC_BASE_URL` und localhost.

## Sicherheitsmodell im Betrieb

- Nur lokales Netz. Keine Portweiterleitung, kein QuickConnect, kein DDNS.
- Optional in der DSM-Firewall den Zugriff auf Port 8095 auf das lokale Netz beschränken (Beispiel: 192.168.1.0/24).
- Jeder Nutzer hat einen eigenen API-Key. Bei Verdacht auf Missbrauch: `user rotate <name>` oder `user remove <name>`.
- Die Logs im Container Manager zeigen eine Zeile pro Anfrage (Zeit, Methode, Pfad, Status, Name, Tool). Keine Keys, keine Tokens.

## Alternative: Build aus Quelle

Wer das Image nicht aus der Registry ziehen, sondern selbst bauen möchte:

1. Den Projektordner mit diesen Dateien hochladen: `Dockerfile`, `.dockerignore`, `package.json`, `package-lock.json`, `tsconfig.json`, `src/`, `.env.example`, `docker-compose.yml`. Nicht hochladen: `node_modules/`, `dist/`, `data/`, `.git/` und `.env`.
2. In der `docker-compose.yml` die Zeile mit `image:` auskommentieren und den Block `build:` aktivieren. Die Kommentare in der Datei beschreiben die Stellen.
3. Im Container Manager das Projekt **Erstellen** bzw. **Neu bauen** (bitte im eigenen DSM prüfen). Der Build dauert mehrere Minuten.

Die Schritte 3 bis 7 gelten unverändert. `data/` und `.env` bleiben an ihrem Platz.
