# Mitwirken

Beiträge sind willkommen: Fehlerberichte, Verbesserungen an der Dokumentation und Code.

## Ablauf

1. Das Repository forken und lokal klonen.
2. Einen eigenen Branch anlegen, z. B. `feature/neues-tool` oder `fix/oauth-state`.
3. Abhängigkeiten installieren und die Prüfungen laufen lassen:

   ```
   npm ci
   npm test
   npx tsc --noEmit
   npm run build
   ```

4. Die Änderung committen. Eine kurze, aussagekräftige Commit-Nachricht reicht.
5. Einen Pull Request gegen `main` öffnen. Beschreibe, was sich ändert und wie du es geprüft hast.

Die CI führt dieselben Schritte aus. Ein PR sollte grün sein, bevor er zur Prüfung geht.

## Regeln

- **Neue Tools nur mit Test.** Der Test prüft mindestens den Aufruf gegen einen Fake-Pinterest-Server und die Eingabevalidierung. Lösch-Tools werden nur bei `ALLOW_DELETE=true` registriert. Das gilt auch für neue Lösch-Tools.
- **Tool-Liste nachziehen.** Wer ein Tool hinzufügt oder ändert, passt die Tabellen in `README.md` und `docs/clients.md` an, außerdem `SPEC.md` und `CHANGELOG.md`.
- **Keine Secrets in Logs.** Keys, Tokens, OAuth-Codes und Request-Bodies dürfen nie ausgegeben werden. Das gilt auch für Debug-Ausgaben, die nur lokal laufen.
- **Keine privaten Angaben im Repo.** Keine echten IP-Adressen, Namen oder Firmennamen. Als Beispiel dient `192.168.1.50`.
- **Keine .env-Dateien und keine Tokens committen.** Die Vorlage ist `.env.example`.
- **Nutzer-Trennung wahren.** Ein Request darf nie mit Pinterest-Tokens eines anderen Nutzers arbeiten.

## Sicherheitslücken

Keine Lücken als öffentliches Issue melden. Vorgehen siehe [SECURITY.md](SECURITY.md).

## Lizenz

Mit einem Beitrag stimmst du zu, dass er unter der MIT-Lizenz des Projekts ([LICENSE](LICENSE)) veröffentlicht wird.
