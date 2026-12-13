# Pinterest im Assistenten nutzen

Mit dieser Anleitung verbindest du deinen KI-Assistenten (z. B. Claude Code oder Claude Desktop) mit deinem eigenen Pinterest-Konto. Du kannst dann im Chat Pins suchen, Boards anlegen und Pins erstellen lassen.

## Voraussetzungen

1. **Einen API-Key** vom Admin. Den Key bekommst du einmal, bitte sofort sicher speichern (Passwortmanager). Er gilt nur für dich.
2. **Ein eigenes Pinterest-Konto**, das du verbinden darfst.
3. Für Claude Desktop: **Node.js** (LTS-Version, mindestens 18) ist installiert. Download: https://nodejs.org. Prüfen mit `node -v` in der Eingabeaufforderung.

Die Adresse des Servers ist **http://192.168.69.122:8095**. Sie funktioniert nur im Firmennetz (LAN), nicht unterwegs oder über das Internet.

## Schritt 1: Pinterest verbinden

Die Verbindung zu deinem Pinterest-Konto wird einmal hergestellt.

1. Im Browser http://192.168.69.122:8095/connect öffnen.
2. Im ersten Formular deinen API-Key eingeben und absenden.
3. Du wirst zu Pinterest weitergeleitet. Dort anmelden und den Zugriff bestätigen.
4. Nach der Bestätigung erscheint die Seite "Verbunden als ...". Fertig.

Falls nach dem Login eine Seite nicht lädt oder ein Fehler erscheint: Die Adresse aus der Adresszeile des Browsers vollständig kopieren, auf http://192.168.69.122:8095/connect das zweite Formular **Redirect-Adresse einfügen** öffnen, deinen API-Key und die kopierte Adresse eintragen und absenden. Die Adresse ist nur kurz gültig, also gleich verwenden.

Eine Verbindung läuft ab, wenn Pinterest das Zugriffsrecht widerruft. Dann erscheint im Assistenten die Meldung "Pinterest-Verbindung abgelaufen". Dann Schritt 1 wiederholen.

## Schritt 2: Assistenten einrichten

Wähle den Assistenten, den du nutzt.

### a) Claude Code

Ein Befehl in der Eingabeaufforderung oder im Terminal (Ersetze `<API-KEY>` durch deinen Key, Anführungszeichen bleiben):

```
claude mcp add --transport http pinterest http://192.168.69.122:8095/mcp --header "Authorization: Bearer <API-KEY>"
```

Danach `claude` starten. Mit `/mcp` siehst du, dass der Server `pinterest` verbunden ist.

### b) Claude Desktop (Windows)

1. Claude Desktop vollständig beenden (auch im Infobereich der Taskleiste, rechts unten).
2. Die Konfigurationsdatei öffnen. Der Pfad ist:

   ```
   %APPDATA%\Claude\claude_desktop_config.json
   ```

   In den Explorer eingeben: `%APPDATA%\Claude` (Enter). Gibt es die Datei nicht, mit dem Editor neu anlegen. Alternativ in Claude Desktop unter **Einstellungen**, **Entwickler**, **Konfiguration bearbeiten** (bitte im eigenen Programm prüfen).

3. Diesen Inhalt eintragen. Falls die Datei schon andere Einträge unter `"mcpServers"` hat, nur den Block `"pinterest"` ergänzen:

   ```json
   {
     "mcpServers": {
       "pinterest": {
         "command": "npx",
         "args": [
           "-y",
           "mcp-remote",
           "http://192.168.69.122:8095/mcp",
           "--allow-http",
           "--header",
           "Authorization:${PINTEREST_MCP_AUTH}"
         ],
         "env": {
           "PINTEREST_MCP_AUTH": "Bearer <API-KEY>"
         }
       }
     }
   }
   ```

4. Ersetze `<API-KEY>` durch deinen Key. Das Wort `Bearer` und ein Leerzeichen vor dem Key bleiben.
5. Datei speichern. Claude Desktop neu starten.

Hinweis zur Schreibweise: Im Header-Argument steht **kein Leerzeichen** nach dem Doppelpunkt (`Authorization:${PINTEREST_MCP_AUTH}`). Unter Windows zerbrechen Argumente mit Leerzeichen sonst. Das Leerzeichen steht im Wert in `env`.

Die erste Verbindung kann einige Sekunden dauern, weil `npx` das Hilfsprogramm `mcp-remote` herunterlädt. Die Syntax (Flag `--allow-http`, Header über Umgebungsvariable) ist im Projekt der Quelle https://github.com/geelen/mcp-remote entnommen.

### c) Andere Clients (Cursor, VS Code und weitere)

Viele MCP-Clients nutzen dieses Schema. Der Name des Hauptschlüssels (`mcpServers` oder `servers`) und das Feld `type` können je nach Client abweichen (bitte in der Anleitung des Clients prüfen):

```json
{
  "mcpServers": {
    "pinterest": {
      "url": "http://192.168.69.122:8095/mcp",
      "headers": {
        "Authorization": "Bearer <API-KEY>"
      }
    }
  }
}
```

Wenn der Client nur Verbindungen über `stdio` kennt und kein HTTP, dann die Variante aus Buchstabe b) mit `mcp-remote` nehmen.

## Hinweis: Web-Oberfläche von claude.ai

Die Connectors im Browser (claude.ai) erreichen das Firmennetz nicht. Dort funktioniert der Server nicht. Nutze Claude Code oder Claude Desktop.

## Verfügbare Tools

Der Assistent ruft diese Funktionen selbst auf, wenn du ihn darum bittest. Bei Aktionen, die etwas ändern, fragt der Client vorher nach.

| Tool | Was es macht |
|---|---|
| `pinterest_user_get` | Zeigt dein verbundenes Pinterest-Konto. |
| `pinterest_user_analytics` | Liefert Kennzahlen deines Kontos für einen Zeitraum. |
| `pinterest_boards_list` | Listet deine Boards, auch mit Filter nach Sichtbarkeit. |
| `pinterest_boards_get` | Zeigt Details zu einem Board. |
| `pinterest_boards_create` | Legt ein neues Board an. |
| `pinterest_boards_update` | Ändert Name, Beschreibung oder Sichtbarkeit eines Boards. |
| `pinterest_board_pins_list` | Listet die Pins eines Boards. |
| `pinterest_board_sections_list` | Listet die Abschnitte eines Boards. |
| `pinterest_board_sections_create` | Legt einen neuen Abschnitt in einem Board an. |
| `pinterest_pins_list` | Listet deine Pins. |
| `pinterest_pins_get` | Zeigt Details zu einem Pin. |
| `pinterest_pins_create` | Erstellt einen Pin aus einem Bild (Web-Adresse oder hochgeladene Datei) auf einem Board. |
| `pinterest_pins_update` | Ändert Titel, Beschreibung, Link, Alternativtext oder Board eines Pins. |
| `pinterest_pins_save` | Speichert einen fremden Pin in einem eigenen Board. |
| `pinterest_pins_analytics` | Liefert Kennzahlen zu einem Pin für einen Zeitraum (Aufrufe, Speicherungen, Klicks). |
| `pinterest_search_pins` | Sucht Pins nach einem Begriff. |
| `pinterest_search_boards` | Sucht Boards nach einem Begriff. |
| `pinterest_pins_delete` | Löscht einen Pin. Nur wenn der Admin das Löschen freigegeben hat. |
| `pinterest_boards_delete` | Löscht ein Board. Nur wenn der Admin das Löschen freigegeben hat. |

Ist das Löschen nicht freigegeben, fehlen die beiden Lösch-Tools. Das ist Absicht.

## Beispiel-Anfragen

- "Zeig mir meine Boards."
- "Suche auf Pinterest nach Bildern zu Frühjahrsdekoration und liste die ersten 10 Pins."
- "Lege ein Board namens Sommerrezepte an, Sichtbarkeit privat."
- "Erstelle einen Pin auf dem Board Sommerrezepte mit diesem Bild: https://... und dem Link https://..., Titel: Erdbeertorte."
- "Wie haben sich meine Pins im Mai 2026 geschlagen?" (Zeitraum angeben, Format JJJJ-MM-TT)
- "Ändere den Titel des Pins mit der ID 123 auf Frühstücksideen."

Bei Datumsangaben immer das Format `JJJJ-MM-TT` (zum Beispiel 2026-05-01) verwenden.

## Datenschutz und Sicherheit

- Dein API-Key ist **persönlich**. Nicht teilen, nicht in Chats, Tickets oder Screenshots zeigen.
- Der Server speichert deine Pinterest-Anmeldung verschlüsselt. Der Admin sieht nur Name, Datum und ob du verbunden bist, keine Passwörter oder Tokens.
- Jeder Kollege sieht nur das eigene Pinterest-Konto.
- Verlierst du den Key oder vermutest du Missbrauch, bitte den Admin um eine neue Ausstellung (`user rotate`). Der alte Key ist danach ungültig und du musst in deinem Client den neuen Key eintragen.
- Willst du die Verbindung zu Pinterest beenden, bitte den Admin um ein Trennen (`user disconnect`).
