# WhatsFlow AI

Self-hosted WhatsApp automation workspace for **personal-account experiments**, with AI-assisted replies, scheduled messaging, and event-driven workflows.

> **Important:** Personal WhatsApp connectivity through WhatsApp Web protocol libraries is unofficial and may break or lead to account restrictions. This project keeps the transport behind an adapter. Use only with contacts who expect and consent to automated messages. Do not use for spam, unsolicited bulk messaging, or group blasts. The official WhatsApp Business Platform is the supported route for production business messaging.

## Project goals

- Connect a personal WhatsApp session through a replaceable transport adapter.
- Receive and normalize incoming messages.
- Generate AI reply suggestions locally with Ollama.
- Require explicit approval by default before sending AI-generated replies.
- Schedule one-to-one messages with timezone-aware execution.
- Build workflows from message triggers, conditions, and actions.
- Run locally with Docker Compose and deploy the same services to a private cloud host.

## Architecture

```text
WhatsApp Web session
        |
  Transport adapter
        |
    API (Fastify) ---- Dashboard (Next.js)
        |                    |
        +---- PostgreSQL ----+
        |
    Redis / BullMQ
        |
   Background worker
     /           \
Scheduler     Workflow engine
        |
  AI service (Ollama)
```

The WhatsApp transport, AI provider, and job execution are isolated behind interfaces so they can be replaced without changing business logic.

## Repository layout

```text
apps/
  api/          Fastify HTTP API
  web/          Next.js dashboard
  worker/       BullMQ worker and scheduled jobs
packages/
  core/         Shared domain types and interfaces
infra/          Docker Compose and local infrastructure
.github/        CI workflow
```

## Prerequisites

- Node.js 22+
- pnpm 9+
- Docker Desktop / Docker Engine with Compose
- Ollama (optional for local AI)
- A dedicated test account/session is recommended; do not expose session credentials.

## Quick start

```bash
corepack enable
pnpm install
cp .env.example .env
docker compose -f infra/docker-compose.yml up -d
pnpm dev
```

Before starting the API, set `WHATSFLOW_API_TOKEN` in `.env` to a unique random secret (for example, generate one with `openssl rand -hex 32`). The API leaves `/health` public for readiness checks and requires `Authorization: Bearer <token>` for every other route. The dashboard prompts for this token and keeps it in the current browser tab session; use **Lock dashboard** to clear it. If the token is missing, protected API routes fail closed with HTTP 503. Keep the API bound to `127.0.0.1`; this shared-token gate is intended for local use and is not a complete remote deployment security solution.

The API and QR-pairing dashboard are now available:

- Dashboard: http://localhost:3000
- API health: http://127.0.0.1:4000/health
- WhatsApp status: http://127.0.0.1:4000/whatsapp/status

The first startup builds the shared core package automatically. Start with `pnpm dev` after installing dependencies and copying the environment file. Docker services are optional for initial QR pairing. To enable message history, start PostgreSQL with `docker compose -f infra/docker-compose.yml up -d postgres` and set `DATABASE_URL` in `.env`; the API creates the required table and index on startup. Without `DATABASE_URL`, the API still runs but does not retain message history or AI drafts. For local AI, install [Ollama](https://ollama.com), run `ollama pull llama3.2:3b`, and keep the Ollama service running on `http://127.0.0.1:11434`. Add the exact consenting contact JID to `WHATSAPP_ALLOWED_CONTACTS` in `.env`. The dashboard discovers one-to-one contacts from incoming messages. New contacts start with consent, AI replies, and automation all disabled. In Contact management, record consent only after obtaining it, then enable AI replies as needed. The `WHATSAPP_ALLOWED_CONTACTS` environment allowlist is a separate required gate; both the database permission and allowlist must permit a contact before draft generation or sending. The automation permission is stored for a future workflow engine and does not currently trigger automatic messages. The AI reply drafts panel can then generate a suggestion from the latest stored conversation and let you approve or reject it. Approval and sending are separate actions. To send a draft, first approve it in the dashboard, then explicitly select **Send approved reply** and confirm. Sending remains disabled unless `WHATSAPP_SEND_ENABLED=true`; the recipient must still be allowlisted and WhatsApp must be connected. The general-purpose `/whatsapp/messages` endpoint is disabled so clients cannot bypass the approved-draft flow. Select **View conversation** in Contact management to inspect the latest 100 stored messages and that contact’s AI draft history.

## Environment

See [.env.example](.env.example). Never commit real credentials, QR payloads, session files, database passwords, API keys, or encryption keys.

## Development principles

1. **Safe by default:** outbound sends are disabled until `WHATSAPP_SEND_ENABLED=true`; every send still requires an approved draft and an allowlisted, consented contact.
2. **Allowlist first:** only explicitly permitted contacts may trigger automated replies.
3. **Idempotency:** inbound event IDs and scheduled job IDs must prevent duplicate actions.
4. **Privacy:** keep message content and session material local; redact sensitive values from logs.
5. **Reliability:** reconnect with backoff, persist jobs, and expose health checks.
6. **Replaceable integrations:** WhatsApp, LLM, queue, and persistence adapters have clear contracts.

## Roadmap

- [x] Monorepo and development conventions
- [x] Local PostgreSQL + Redis Compose setup
- [x] CI baseline
- [ ] Shared domain contracts and config validation
- [x] API health endpoint and optional PostgreSQL persistence layer
- [x] WhatsApp adapter and QR pairing flow
- [x] Initial inbound message event handling
- [x] Persist and deduplicate inbound messages
- [x] Local Ollama AI draft generation and human review queue
- [x] Allowlist-gated draft generation and approve/reject review\n- [x] Separate explicit send action for approved drafts (disabled by default)
- [ ] Timezone-aware scheduling
- [ ] Trigger-condition-action workflow engine
- [x] Dashboard AI draft review panel\n- [x] Local API bearer-token gate and dashboard session lock
- [ ] Remote deployment hardening (HTTPS, stronger identity/authentication, CSRF and operational controls)

## License

MIT. See [LICENSE](LICENSE).
