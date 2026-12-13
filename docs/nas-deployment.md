# Deployment auf dem NAS

Der MCP-Server läuft als Container auf der Synology unter **192.168.69.122**, Port **8095**. Die Einrichtung erfolgt nur über die Weboberfläche (DSM, File Station, Container Manager). Es ist kein SSH nötig.

Vorher die Pinterest-App anlegen, siehe [pinterest-app-einrichten.md](pinterest-app-einrichten.md).

Begriffe: **DSM** ist die Weboberfläche der Synology. **File Station** ist der Dateimanager darin. **Container Manager** ist die Docker-Oberfläche. Menüpunkte können je nach DSM-Version abweichen (bitte im eigenen DSM prüfen).

## Sicherheit vorab

- Nur im LAN betreiben. Keine Portweiterleitung im Router, kein QuickConnect, kein Zugriff aus dem Internet.
- Die `.env` enthält Secrets (Pinterest-Secret, Verschlüsselungsschlüssel). Sie gehört niemandem außer dem Admin.
- Ohne den Schlüssel `TOKEN_ENCRYPTION_KEY` sind die gespeicherten Pinterest-Tokens wertlos. Der Schlüssel muss mit gesichert werden (siehe Backup).

## Schritt 1: Ordner anlegen

1. DSM öffnen, **File Station** starten.
2. Im Ordner `docker` (falls nicht vorhanden: anlegen) den Ordner **pinterest-mcp** erstellen.
3. Darin den Unterordner **data** erstellen.

Ergebnis: `/volume1/docker/pinterest-mcp/data`

## Schritt 2: Projektdateien hochladen

Hochgeladen werden alle Projektdateien aus dem Projektordner, außer:

- `node_modules/`
- `dist/`
- `data/`
- `.git/`
- `.env` (wird in Schritt 3 neu auf dem NAS erstellt)

Die Dateien mit **Hochladen** in den Ordner `/volume1/docker/pinterest-mcp` übertragen. Der Ordner muss am Ende mindestens `Dockerfile`, `docker-compose.yml`, `package.json`, `src/` und `.env.example` enthalten.

## Schritt 3: .env anlegen

1. Im Ordner `/volume1/docker/pinterest-mcp` die Datei `.env.example` öffnen (Rechtsklick, **Herunterladen** oder **Bearbeiten** mit dem Texteditor von DSM).
2. Eine neue Datei mit dem Namen `.env` anlegen und den Inhalt von `.env.example` übernehmen.
3. Die Werte eintragen:

   | Variable | Wert |
   |---|---|
   | `PORT` | `8095` |
   | `PUBLIC_BASE_URL` | `http://192.168.69.122:8095` |
   | `PINTEREST_APP_ID` | aus dem Pinterest-Portal |
   | `PINTEREST_APP_SECRET` | aus dem Pinterest-Portal |
   | `PINTEREST_REDIRECT_URI` | `http://192.168.69.122:8095/oauth/callback` (oder die localhost-Variante, siehe Pinterest-Anleitung) |
   | `PINTEREST_API_BASE` | `https://api-sandbox.pinterest.com/v5` bei Trial, sonst `https://api.pinterest.com/v5` |
   | `TOKEN_ENCRYPTION_KEY` | siehe unten |
   | `ALLOW_DELETE` | `false` (Standard, siehe Abschnitt ALLOW_DELETE) |
   | `DATA_DIR` | `/data` (nicht ändern) |
   | `ALLOWED_HOSTS` | leer lassen |

4. `TOKEN_ENCRYPTION_KEY` erzeugen. Der Befehl läuft auf einem PC mit installiertem Node.js 22 (Eingabe in der Eingabeaufforderung oder PowerShell):

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   Die ausgegebene Zeile (etwa 44 Zeichen, endet oft mit `=`) in `TOKEN_ENCRYPTION_KEY=` eintragen. Den Schlüssel nicht ändern, sobald Kollegen verbunden sind: Dann sind alle gespeicherten Pinterest-Verbindungen unlesbar und müssen neu verbunden werden.

5. Die Datei speichern. Der Dateiname ist exakt `.env` (kein `.txt` am Ende).

Die Pinterest-Werte können leer bleiben, der Server startet dann trotzdem. Die Verbindung von Kollegen geht erst, wenn App ID und Secret gesetzt sind.

## Schritt 4: Berechtigungen für den Datenordner

Der Container läuft als Benutzer mit der UID **1000**. Der Ordner `data` muss für diese UID beschreibbar sein. Sonst meldet der Server beim Start, dass er nicht schreiben kann.

Variante A, über File Station:

1. Rechtsklick auf den Ordner `data`, **Eigenschaften**, Reiter **Berechtigungen**.
2. Dem Benutzer oder der Gruppe, unter der der Container läuft, **Lesen/Schreiben** geben. Bei der Synology ist das oft nicht direkt auswählbar, dann Variante B nehmen.

Variante B, einmalig über den Aufgabenplaner (als root):

1. DSM, **Systemsteuerung**, **Aufgabenplaner**, **Erstellen**, **Geplante Aufgabe**, **Benutzerdefiniertes Skript**.
2. Benutzer: **root**. Aufgabe: `pinterest-mcp Rechte`.
3. Befehl:

   ```
   chown 1000:1000 /volume1/docker/pinterest-mcp/data
   ```

4. Speichern, dann die Aufgabe **Ausführen** lassen. Danach die Aufgabe wieder löschen, sie wird nicht mehr gebraucht.

## Schritt 5: Projekt im Container Manager anlegen

1. DSM, **Container Manager**, Menüpunkt **Projekt**.
2. **Erstellen** klicken.
3. Projektname: `pinterest-mcp`.
4. Pfad: `/volume1/docker/pinterest-mcp`.
5. Quelle: **Vorhandene docker-compose.yml** verwenden (die Datei im Ordner wird erkannt).
6. Weiter, dann **Fertig** bzw. **Erstellen**. Der Container Manager baut das Image aus dem `Dockerfile` und startet den Container (kann mehrere Minuten dauern).

Ist das Projekt fertig, steht der Container `pinterest-mcp` im Status **Läuft**.

## Schritt 6: Prüfen

1. Im Browser http://192.168.69.122:8095/health öffnen.
2. Erwartete Antwort: `{"status":"ok"}`.
3. Schlägt das fehl, im Container Manager unter **Container**, **pinterest-mcp**, **Protokoll** nachsehen. Häufige Ursachen:
   - `TOKEN_ENCRYPTION_KEY` fehlt oder ist kein 32 Byte großer Base64-Wert. Der Server bricht dann beim Start ab.
   - `/data` ist nicht beschreibbar (Schritt 4 wiederholen).
   - Ein Tippfehler in der `.env` (Name oder Leerzeichen).

## Schritt 7: Ersten Nutzer anlegen

Jede Person bekommt einen eigenen API-Key. Dazu wird ein Befehl im Container ausgeführt.

1. Container Manager, **Container**, **pinterest-mcp** anklicken.
2. Reiter **Terminal** öffnen (bzw. **Befehl ausführen**, je nach DSM-Version; bitte im eigenen DSM prüfen). Erstellen, Shell `/bin/sh` wählen.
3. Befehl eingeben, Name im Format `^[a-z0-9][a-z0-9._-]{1,31}$` (nur Kleinbuchstaben, Ziffern, Punkt, Bindestrich, Unterstrich):

   ```
   node dist/cli.js user add anna
   ```

4. Die Ausgabe enthält den API-Key **genau einmal**. Ihn sofort in einen Passwortmanager übernehmen und dem Kollegen auf sicherem Weg geben (nicht per Chat oder unverschlüsselter Mail).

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

## Update-Ablauf

Der Datenordner `data` bleibt beim Update erhalten. Die `.env` ebenfalls.

1. Sicherung machen (Abschnitt Backup).
2. Im Container Manager unter **Projekt** das Projekt `pinterest-mcp` **Stoppen**.
3. In File Station die Projektdateien ersetzen: `src/`, `Dockerfile`, `docker-compose.yml`, `package.json` und die übrigen Dateien aus dem neuen Stand. **Nicht** `data/` und **nicht** `.env` löschen oder überschreiben.
4. Im Container Manager das Projekt **Erstellen** bzw. **Neu bauen** (bitte im eigenen DSM prüfen) und starten.
5. http://192.168.69.122:8095/health prüfen.

Bei Änderungen an der `.env` (z. B. nach Standard access) ebenfalls Schritt 4 bis 5 ausführen. Die Änderung wirkt erst nach dem Neustart.

## Backup

Zu sichern sind zusammen:

- `/volume1/docker/pinterest-mcp/data/store.json` (Nutzer, verschlüsselte Pinterest-Tokens)
- `/volume1/docker/pinterest-mcp/.env` (enthält den Schlüssel)

Beide Dateien gehören immer zusammen in dieselbe Sicherung. Ohne `.env` ist `store.json` unbrauchbar, ohne `store.json` fehlen alle Nutzer.

Empfehlung: Hyper Backup mit Verschlüsselung, Ziel außerhalb dieses NAS (bitte im eigenen DSM prüfen). Die Sicherung wie ein Passwort behandeln.

## ALLOW_DELETE

- Standard: `ALLOW_DELETE=false`. Dann gibt es die Tools `pinterest_pins_delete` und `pinterest_boards_delete` nicht. Kollegen können dann nichts löschen.
- Auf `true` setzen, nur wenn der Admin das Löschen von Pins und Boards über den Assistenten ausdrücklich freigeben will.
- Nach der Änderung: `.env` speichern, Projekt neu bauen (Update-Ablauf, Schritt 4 bis 5).
- Die Freigabe wieder auf `false` setzen, sobald sie nicht mehr gebraucht wird.

## Optional: HTTPS über den DSM-Reverse-Proxy

Das ist nicht nötig, der Betrieb im LAN per http funktioniert. Wer HTTPS im LAN möchte:

1. DSM, **Systemsteuerung**, **Anmeldeportal**, **Erweitert**, **Reverse Proxy**, **Erstellen**.
2. Quelle: HTTPS, Hostname (z. B. `pinterest.<hausdomäne>`), Port 443. Ziel: HTTP, `localhost`, Port 8095.
3. Zertifikat für diesen Namen eintragen (bitte im eigenen DSM prüfen, z. B. über Let's Encrypt oder ein eigenes Zertifikat).
4. In der `.env` anpassen:

   ```
   PUBLIC_BASE_URL=https://pinterest.<hausdomäne>
   PINTEREST_REDIRECT_URI=https://pinterest.<hausdomäne>/oauth/callback
   ALLOWED_HOSTS=pinterest.<hausdomäne>,192.168.69.122:8095
   ```

5. Dieselbe Redirect-URI im Pinterest-Portal eintragen (**Configure**, **Redirect URIs**). Pinterest muss die neue Adresse akzeptieren (bitte im Portal prüfen).
6. Projekt neu bauen. Alle Kollegen nutzen danach die neue Adresse in `/connect` und in ihren Client-Einstellungen.

Die `ALLOWED_HOSTS` wehrt Anfragen mit fremden Host-Namen ab (DNS-Rebinding-Schutz). Leer heißt: nur der Host aus `PUBLIC_BASE_URL` und localhost.

## Sicherheitsmodell im Betrieb

- Nur LAN. Keine Portweiterleitung, kein QuickConnect, kein DDNS.
- Optional in der DSM-Firewall den Zugriff auf Port 8095 auf das LAN (192.168.69.0/24) beschränken.
- Jeder Kollege hat einen eigenen API-Key. Bei Verdacht auf Missbrauch: `user rotate <name>` oder `user remove <name>`.
- Die Logs im Container Manager zeigen eine Zeile pro Anfrage (Zeit, Methode, Pfad, Status, Name, Tool). Keine Keys, keine Tokens.
