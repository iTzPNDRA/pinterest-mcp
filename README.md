<p align="center">
  <img src="docs/assets/header.svg" width="100%" alt="pinterest-mcp – multi-user MCP server for the Pinterest API v5">
</p>

# pinterest-mcp

[![CI](https://github.com/iTzPNDRA/pinterest-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/iTzPNDRA/pinterest-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**English** · [Deutsch](README.de.md)

pinterest-mcp connects an AI assistant to the Pinterest API v5 through the Model Context Protocol (MCP). The assistant can read, create, update and search boards, sections and pins, and fetch analytics. The server is built for a local network: several people share one instance, each with their own API key and their own Pinterest account.

## Features

- 23 tools for account, boards, sections, pins, search and analytics (full list below).
- One Pinterest connection per user via OAuth. Every user only sees their own account.
- Pinterest tokens are stored encrypted (AES-256-GCM) in a JSON file. No database.
- CLI to create and manage users (`node dist/cli.js`).
- Transport: Streamable HTTP in stateless mode (`POST /mcp`).
- Multi-arch Docker image (`linux/amd64`, `linux/arm64`): `ghcr.io/itzpndra/pinterest-mcp`.

## Quick start with Docker

Requirements: Docker (or Synology Container Manager) and a Pinterest app (see [docs/pinterest-app-einrichten.md](docs/pinterest-app-einrichten.md)).

1. Create a folder containing `docker-compose.yml` from this repo and a subfolder `data`.
2. Create `.env` from `.env.example` and fill in the values. Generate `TOKEN_ENCRYPTION_KEY` with the command under [Configuration](#configuration). Full guide, including a PowerShell variant: [docs/nas-deployment.md](docs/nas-deployment.md).
3. Start it in that folder:

   ```
   docker compose pull
   docker compose up -d
   ```

4. Check: `http://localhost:8095/health` must return `{"status":"ok"}`. On the local network use the host's address, e.g. `http://192.168.1.50:8095/health` (example, use your own server IP).
5. Create a user. The API key is printed once:

   ```
   docker exec -it pinterest-mcp node dist/cli.js user add user-a
   ```

The `data` folder must be writable for UID 1000. Details in [docs/nas-deployment.md](docs/nas-deployment.md).

## Clients

The server works with Claude Code (`claude mcp add`), Claude Desktop (via `mcp-remote`) and other MCP clients. Setup steps: [docs/clients.md](docs/clients.md).

## Tools

All 23 tools. The three delete tools only exist when `ALLOW_DELETE=true` is set.

| Tool | Method and path | Purpose |
|---|---|---|
| `pinterest_user_get` | GET /user_account | Shows the connected Pinterest account. |
| `pinterest_user_analytics` | GET /user_account/analytics | Account metrics for a date range. |
| `pinterest_user_top_pins` | GET /user_account/analytics/top_pins | Pins with the most impressions, saves or clicks. |
| `pinterest_boards_list` | GET /boards | Lists boards, optionally filtered by privacy. |
| `pinterest_boards_get` | GET /boards/{board_id} | Details of a board. |
| `pinterest_boards_create` | POST /boards | Creates a board. |
| `pinterest_boards_update` | PATCH /boards/{board_id} | Changes name, description or privacy. |
| `pinterest_board_pins_list` | GET /boards/{board_id}/pins | Lists the pins of a board. |
| `pinterest_board_sections_list` | GET /boards/{board_id}/sections | Lists the sections of a board. |
| `pinterest_board_sections_create` | POST /boards/{board_id}/sections | Creates a section. |
| `pinterest_board_sections_update` | PATCH /boards/{board_id}/sections/{section_id} | Renames a section. |
| `pinterest_board_section_pins_list` | GET /boards/{board_id}/sections/{section_id}/pins | Lists the pins of a section. |
| `pinterest_pins_list` | GET /pins | Lists your own pins. |
| `pinterest_pins_get` | GET /pins/{pin_id} | Details of a pin. |
| `pinterest_pins_create` | POST /pins | Creates a pin from an image (URL or Base64) on a board. |
| `pinterest_pins_update` | PATCH /pins/{pin_id} | Changes title, description, link, alt text or board. |
| `pinterest_pins_save` | POST /pins/{pin_id}/save | Saves someone else's pin to one of your boards. |
| `pinterest_pins_analytics` | GET /pins/{pin_id}/analytics | Metrics of a pin for a date range. |
| `pinterest_search_pins` | GET /search/pins | Searches pins by keyword. |
| `pinterest_search_boards` | GET /search/boards | Searches boards by keyword. |
| `pinterest_pins_delete` | DELETE /pins/{pin_id} | Deletes a pin. Only with `ALLOW_DELETE=true`. |
| `pinterest_boards_delete` | DELETE /boards/{board_id} | Deletes a board. Only with `ALLOW_DELETE=true`. |
| `pinterest_board_sections_delete` | DELETE /boards/{board_id}/sections/{section_id} | Deletes a section. Only with `ALLOW_DELETE=true`. |

### Deleting is off by default

`ALLOW_DELETE` defaults to `false`. Then the three delete tools do not exist and no client can delete pins, boards or sections. The operator enables deleting by setting `ALLOW_DELETE=true` in `.env` and restarting the container, and can set it back to `false` afterwards.

## Configuration

All values live in `.env`. The template is `.env.example`.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8095` | Server port inside the container. |
| `PUBLIC_BASE_URL` | `http://localhost:8095` | Address under which users reach the server, e.g. `http://192.168.1.50:8095` (example, use your own server IP). |
| `PINTEREST_APP_ID` | empty | App ID from the Pinterest developer portal. |
| `PINTEREST_APP_SECRET` | empty | App secret from the Pinterest developer portal. Never in Git, chats or logs. |
| `PINTEREST_REDIRECT_URI` | empty | Must match the entry in the Pinterest portal exactly, e.g. `http://192.168.1.50:8095/oauth/callback`. |
| `PINTEREST_API_BASE` | `https://api.pinterest.com/v5` | Standard access. With Trial access use `https://api-sandbox.pinterest.com/v5`. |
| `TOKEN_ENCRYPTION_KEY` | empty | 32 bytes as Base64. Required: the server refuses to start without a valid value. |
| `ALLOW_DELETE` | `false` | `true` enables the three delete tools (see above). |
| `DATA_DIR` | `/data` | Location of the store file in the container. Do not change inside the container. |
| `ALLOWED_HOSTS` | empty | Comma-separated host names for DNS rebinding protection. Empty means: only the host from `PUBLIC_BASE_URL` and `localhost`. |

Generate `TOKEN_ENCRYPTION_KEY` with Node.js:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Never change the key once users are connected. All stored Pinterest connections become unreadable and have to be connected again.

## Security model

- API keys are stored only as SHA-256 hashes and compared with `crypto.timingSafeEqual`.
- Brute-force brake: at most 10 failed attempts per client IP in 10 minutes, then HTTP 429.
- Pinterest tokens are AES-256-GCM encrypted in the store. Without `TOKEN_ENCRYPTION_KEY` they cannot be read.
- The OAuth `state` is single-use, valid for 10 minutes and bound to the browser that started `/connect`.
- No CORS headers. DNS rebinding protection via `ALLOWED_HOSTS`.
- Stateless server: no sessions, every request is authenticated again.
- Built for the local network, without port forwarding to the internet.

Details and how to report vulnerabilities: [SECURITY.md](SECURITY.md).

## Development

Requirement: Node.js 26.

```
npm ci
npm test
npx tsc --noEmit
npm run build
```

To run locally, create `.env` from `.env.example` and set `DATA_DIR` to a writable folder such as `./data`, because `/data` only exists in the container. Then:

```
node --env-file=.env dist/server.js
```

Contributions are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentation

The detailed guides are in German:

- [docs/pinterest-app-einrichten.md](docs/pinterest-app-einrichten.md): create the Pinterest developer app, redirect URI, Trial and Standard access.
- [docs/nas-deployment.md](docs/nas-deployment.md): run it on a NAS or Docker host, create users, update, backup.
- [docs/clients.md](docs/clients.md): connect Claude Code, Claude Desktop and other MCP clients.

## Status

- 23 tools, tests and Docker build in CI. Changes per version: [CHANGELOG.md](CHANGELOG.md).
- Not yet verified against the live Pinterest API: `/search/pins`, `/search/boards` and the sandbox host.

## Disclaimer

pinterest-mcp is not affiliated with Pinterest. Pinterest is a trademark of Pinterest, Inc.

## License

MIT, see [LICENSE](LICENSE).
