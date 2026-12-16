# Changelog

Alle wichtigen Änderungen an diesem Projekt. Format nach
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionierung nach
[SemVer](https://semver.org/lang/de/).

## [1.1.1] - 2026-12-16

### Geändert
- Laufzeit Node.js 26 (LTS) statt 22: Docker-Image `node:26-alpine`, CI, `@types/node` 26 und Doku.
- README auf Englisch als Hauptsprache, die deutsche Fassung liegt in `README.de.md`.

### Hinzugefügt
- Header-Grafik und Vorschaubild für Links (`docs/assets/`, erzeugt mit `docs/assets/build.py`).
- Vorlagen für Issues (Fehler, Wunsch) und Pull Requests. Sicherheitslücken verweisen auf die private Meldung.

## [1.1.0] - 2026-12-13

### Hinzugefügt
- Tools `pinterest_board_sections_update`, `pinterest_board_section_pins_list`,
  `pinterest_user_top_pins` und `pinterest_board_sections_delete` (nur mit `ALLOW_DELETE=true`).
  Damit 23 Tools, davon 3 Lösch-Tools.
- Docker-Image auf GHCR (`ghcr.io/itzpndra/pinterest-mcp`, `latest` von main, `vX.Y.Z` von Tags,
  linux/amd64 und linux/arm64) mit OCI-Labels.
- GitHub Actions: CI (Typecheck, Tests, Build, Docker-Build) und Release (Multi-Arch-Image nach GHCR).
- Dependabot für npm, GitHub Actions und Docker (wöchentlich).
- Lizenz MIT, Sicherheitshinweise und Beitragsleitfaden.

### Geändert
- `PUBLIC_BASE_URL` hat jetzt den Default `http://localhost:8095` (vorher eine feste LAN-Adresse).
- `docker-compose.yml` nutzt das GHCR-Image; Bauen aus dem Quellcode bleibt als Alternative.
- `.env.example` und Compose-Kommentare verwenden die Beispieladresse `192.168.1.50`.
- `package.json`: Version 1.1.0, Lizenz, Beschreibung, Repository, Schlagwörter.

## [1.0.0] - 2026-12-13

Erste Version.

### Hinzugefügt
- MCP-Server für die Pinterest API v5 mit 19 Tools (Konto, Boards, Sections, Pins, Analytics, Suche)
  über Streamable HTTP; Lösch-Tools nur mit `ALLOW_DELETE=true`.
- Mehrbenutzerbetrieb: pro Person ein eigener API-Key (nur SHA-256-Hash gespeichert), angelegt per Admin-CLI.
- OAuth-Ablauf über `/connect` mit State-Prüfung, Token-Refresh je Nutzer.
- Pinterest-Tokens im Store mit AES-256-GCM verschlüsselt.
- Gehärteter Docker-Container (read-only, ohne Capabilities, no-new-privileges).
