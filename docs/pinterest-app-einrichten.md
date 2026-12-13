# Pinterest-App einrichten

Diese Anleitung legt die Pinterest-Developer-App an, mit der sich der MCP-Server bei Pinterest anmeldet. Sie wird einmal vom Betreiber gemacht. Danach trägt der Betreiber App ID und App Secret in die `.env` ein (siehe [nas-deployment.md](nas-deployment.md)).

Die IP `192.168.1.50` in dieser Anleitung ist eine Beispieladresse. Überall die eigene Server-IP einsetzen.

Quellen: Pinterest-Doku unter https://developers.pinterest.com (Getting started, Access tiers). Was dort nicht belegt werden konnte, ist mit "(bitte im Portal prüfen)" markiert.

## Voraussetzungen

1. Ein Pinterest-**Business-Konto** (bitte im Portal prüfen: ob ein bestehendes Konto umgestellt werden kann).
2. Die E-Mail-Adresse des Kontos ist bestätigt.
3. Eine öffentlich erreichbare Website und eine Datenschutzerklärung (siehe unten).

## Zweck der App

Pinterest fragt beim Antrag nach dem Zweck der App. Der Server ist ein privates oder internes Projekt: ein MCP-Server, über den ein KI-Assistent auf Pinterest-Konten zugreift. Jede Person verbindet ihr eigenes Konto, der Betreiber hat keinen Zugriff auf fremde Konten.

Im Antrag passend eintragen (Auswahlmöglichkeiten können abweichen, bitte im Portal prüfen):

| Feld | Eintrag |
|---|---|
| Developer purpose | MCP or AI connector |
| Reads Pins/Boards | Yes, mine |
| Beschreibung | Privates oder internes Projekt: ein MCP-Server, über den ein KI-Assistent das eigene Pinterest-Konto verwaltet. Jede Person verbindet ihr eigenes Konto. |

Den App-Namen bitte neutral wählen: mindestens drei lateinische Buchstaben oder Ziffern. Das Wort "Pinterest" ist nicht erlaubt.

## Website und Datenschutzerklärung

Pinterest verlangt eine öffentlich erreichbare Website mit Datenschutzerklärung. Sie muss nicht den Server betreffen, sondern die App beschreiben. Eine einfache statische Seite reicht und lässt sich z. B. mit GitHub Pages bereitstellen (bitte im Portal prüfen, welche Angaben Pinterest genau verlangt). Die Datenschutzerklärung sollte beschreiben, welche Daten die App verarbeitet: Pinterest-Kontodaten und Tokens, die verschlüsselt auf dem eigenen Server liegen, und die Anzeige von Pins, Boards und Kennzahlen im Assistenten.

## App anlegen

1. Auf https://developers.pinterest.com anmelden.
2. Unter **My apps** auf **Connect app** klicken.
3. Das Antragsformular ausfüllen (Name, Zweck und Website siehe oben).
4. Die Entwicklerbedingungen akzeptieren.
5. **Trial access** beantragen.
6. Auf die E-Mail von Pinterest warten. Pinterest informiert über Genehmigung oder Ablehnung.

## App ID und App Secret ablesen

1. Nach der Genehmigung unter **My apps** die App öffnen.
2. **App ID** und **App Secret** notieren. Das Secret nur an den Betreiber weitergeben, nicht in Chats, Mails oder Screenshots.

## Redirect-URI eintragen

1. Unter **My apps** bei der App auf **Manage** klicken.
2. Tab **Configure** öffnen.
3. Im Bereich **Redirect URIs** eintragen:

   ```
   http://192.168.1.50:8095/oauth/callback
   ```

   Beispieladresse: die eigene Server-IP und den eigenen Port einsetzen.

4. Mit **Add** speichern.

Die URI muss im Portal und in der `.env` **exakt gleich** sein: gleiches Schema (http), gleiche Adresse, gleicher Port, gleicher Pfad, ohne Schrägstrich am Ende. Ein Unterschied führt zu einem Fehler beim Anmelden.

Lehnt Pinterest diese Adresse ab, siehe Abschnitt "Falls Pinterest die LAN-Adresse ablehnt" weiter unten (bitte im Portal prüfen, welche Adressen akzeptiert werden).

## Zugriffsstufen: Trial und Standard

| | Trial access | Standard access |
|---|---|---|
| Wofür | Ausprobieren der API | Produktiver Betrieb für Nutzer |
| Sichtbarkeit von Pins und Boards | Nur für den Ersteller sichtbar (Sandbox) | Für alle sichtbar |
| Rate-Limits | Tageslimits pro App | Höhere Limits, pro Minute, pro Nutzer und pro App |
| Antrag | Beim Anlegen der App | Nachträglich, über **Upgrade** in **My apps** |

Quelle: https://developers.pinterest.com/docs/key-concepts/access-tiers/

**Sandbox-Hinweis:** Mit Trial access landen Pins und Boards nur in der Sandbox. Für echte Pins für alle ist Standard access nötig. Die Projektvorgabe nennt für Trial `PINTEREST_API_BASE=https://api-sandbox.pinterest.com/v5`. Diese Adresse konnte nicht in der Pinterest-Doku bestätigt werden (bitte im Portal prüfen). Nach Genehmigung von Standard access gilt `PINTEREST_API_BASE=https://api.pinterest.com/v5`.

### Standard access beantragen

1. Voraussetzung: Die App hat Trial access und hält die Developer Guidelines ein.
2. Ein kurzes Video aufnehmen. Es zeigt die App bei einer Aktion mit der Pinterest-API und den Anmeldeablauf (OAuth). Auch bei wenigen Nutzern ist ein Video nötig.
3. Unter **My apps** den Button **Upgrade** an der App wählen. Er erscheint nur bei berechtigten Apps.
4. Use Case und Datenschutzerklärung prüfen und ergänzen. Die Angaben aus dem Abschnitt Zweck der App verwenden.
5. Video hochladen und den Antrag absenden.
6. Die Entscheidung kommt per E-Mail. Bei Ablehnung ist ein Einspruch über das Help Center möglich.

Die Prüfdauer nennt Pinterest nicht (bitte im Portal prüfen). Solange der Antrag läuft, funktioniert der Server mit Trial access, die Pins bleiben aber in der Sandbox.

## Werte in die .env

Der Betreiber trägt die Werte in die `.env` ein (Vorlage: `.env.example`). Die `.env` wird nie in Chats, Mails oder ins Git-Repo kopiert.

```
PINTEREST_APP_ID=<App ID aus dem Portal>
PINTEREST_APP_SECRET=<App Secret aus dem Portal>
PINTEREST_REDIRECT_URI=http://192.168.1.50:8095/oauth/callback
PINTEREST_API_BASE=https://api-sandbox.pinterest.com/v5
```

Nach Standard access `PINTEREST_API_BASE=https://api.pinterest.com/v5` setzen und den Container neu starten bzw. aktualisieren.

## Falls Pinterest die LAN-Adresse ablehnt

Falls Pinterest die Redirect-URI `http://192.168.1.50:8095/oauth/callback` nicht annimmt (bitte im Portal prüfen), wird die Anmeldung über `localhost` gemacht. Die Adresse der Seite bleibt dabei gleich, nur der Rückruf geht an den eigenen Rechner.

1. Im Portal unter **Configure**, **Redirect URIs** eintragen und mit **Add** speichern:

   ```
   http://localhost:8095/oauth/callback
   ```

2. In der `.env` auf dem Server dieselbe Adresse setzen (muss exakt gleich sein):

   ```
   PINTEREST_REDIRECT_URI=http://localhost:8095/oauth/callback
   ```

3. Container neu starten bzw. aktualisieren (Update-Ablauf in [nas-deployment.md](nas-deployment.md)).
4. Auf http://192.168.1.50:8095/connect den API-Key eintragen (erstes Formular) und bei Pinterest anmelden.
5. Nach dem Login lädt die Seite nicht (Fehler "Diese Seite ist nicht erreichbar" bei localhost). Das ist normal.
6. Die komplette Adresse aus der Adresszeile des Browsers kopieren. Sie beginnt mit `http://localhost:8095/oauth/callback?code=...`.
7. Auf http://192.168.1.50:8095/connect das zweite Formular **Redirect-Adresse einfügen** öffnen, den eigenen API-Key und die kopierte Adresse eintragen und absenden.
8. Der Server liest `code` und `state` aus der Adresse und verbindet das Konto. Erfolgsseite: "Verbunden als ...".

Die Adresse enthält einen einmaligen Code. Sie sofort nach dem Login verwenden. Wer die Redirect-URI später wieder ändert, muss Portal und `.env` gemeinsam anpassen.

## Prüfung

- http://192.168.1.50:8095/connect zeigt nicht mehr "Pinterest-App noch nicht eingerichtet", sobald App ID und Secret gesetzt sind.
- Ein Nutzer verbindet sein Konto. Erfolgsseite: "Verbunden als ...".
