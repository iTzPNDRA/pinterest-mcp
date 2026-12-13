# Sicherheit

## Sicherheitsmodell

pinterest-mcp ist für den Betrieb im lokalen Netz gedacht, nicht für das Internet. Folgende Schutzmaßnahmen sind umgesetzt:

- **API-Keys**: Nur der SHA-256-Hash wird gespeichert. Der Vergleich läuft mit `crypto.timingSafeEqual`. Der Klartext-Key wird einmal bei der Anlage ausgegeben.
- **Tokens**: Pinterest-Access- und Refresh-Tokens liegen AES-256-GCM-verschlüsselt im Store. Der Schlüssel `TOKEN_ENCRYPTION_KEY` liegt nur in der `.env`.
- **Brute-Force-Bremse**: Pro Client-IP höchstens 10 Fehlversuche in 10 Minuten, danach HTTP 429.
- **OAuth**: Der `state` ist 32 Byte zufällig, gilt 10 Minuten, wird nur einmal akzeptiert und ist an ein Cookie des Browsers gebunden, der `/connect` gestartet hat.
- **Keine CORS-Header**: Browser aus fremden Ursprüngen können den Endpunkt nicht aufrufen.
- **DNS-Rebinding-Schutz**: Der Host-Header wird gegen `ALLOWED_HOSTS` geprüft.
- **Lösch-Tools**: Existieren nur bei `ALLOW_DELETE=true`.
- **Nutzertrennung**: Jeder Request arbeitet nur mit den Pinterest-Tokens des authentifizierten Nutzers.
- **Logs**: Keine Keys, Tokens, OAuth-Codes oder Request-Bodies.

Nicht Teil des Modells:

- Es gibt kein TLS im Server selbst. Wer HTTPS möchte, setzt einen Reverse Proxy davor (siehe [docs/nas-deployment.md](docs/nas-deployment.md)).
- Der Server betreibt keine Benutzerverwaltung über ein Web-Portal. Anlegen, Rotieren und Entfernen von Nutzern läuft über die CLI auf dem Host.
- Wer den Port ins Internet weiterleitet, setzt die Schutzmaßnahmen einer LAN-Installation außer Kraft. Davon wird abgeraten.

## Schwachstellen melden

Bitte melde Sicherheitslücken **nicht** als öffentliches Issue, sondern über den Weg, den GitHub dafür vorsieht:

1. Im Repository auf der Seite **Security** den Button **Report a vulnerability** wählen.
2. Die Meldung läuft als private Security Advisory. Nur Maintainer sehen sie.
3. Beschreibe Version, Konfiguration (ohne echte Keys, Tokens oder Secrets), die Schritte zur Reproduktion und die mögliche Auswirkung.

Eine feste Antwortzeit gibt es nicht. Nach einer Korrektur wird die Lücke im CHANGELOG benannt, sobald sie öffentlich ist.

## Geheimnisse

Falls ein API-Key, ein App Secret oder ein `TOKEN_ENCRYPTION_KEY` versehentlich in ein Issue, einen Pull Request oder ein Commit gelangt ist: Sofort widerrufen bzw. neu erzeugen (`user rotate`, im Pinterest-Portal das Secret zurücksetzen, neuen Schlüssel erzeugen). Ein Schlüsselwechsel macht gespeicherte Verbindungen unlesbar, die Nutzer müssen dann neu verbinden.
