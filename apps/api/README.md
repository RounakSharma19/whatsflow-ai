# WhatsFlow API

Fastify service for the WhatsApp connection adapter.

## Local development

From the repository root:

```bash
pnpm install
cp .env.example .env
pnpm --filter @whatsflow/api dev
```

The API binds to `127.0.0.1:4000` by default.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Liveness check |
| GET | `/whatsapp/status` | Connection status and QR payload, if pairing is needed |
| POST | `/whatsapp/connect` | Start the WhatsApp Web connection |
| POST | `/whatsapp/disconnect` | Disconnect the session |
| POST | `/whatsapp/messages` | Send a message when explicitly enabled and approved |

Poll `GET /whatsapp/status` after connecting. The QR value is a pairing payload; a dashboard can render it with a QR-code component.

## Safety defaults

- Outbound sending is disabled unless `WHATSAPP_SEND_ENABLED=true`.
- Sending also requires the recipient JID to be listed in `WHATSAPP_ALLOWED_CONTACTS`.
- The API requires `approved: true` in the send request.
- Group chats and status broadcasts are ignored by the inbound handler.
- Bind to localhost during development. Do not expose this unauthenticated API to the public internet.

## Session storage

Baileys' multi-file auth state is used as a development baseline. The session directory contains account credentials and must be treated as a secret. Do not commit it, share it, or mount it on an untrusted host. Before production, replace or wrap this storage with encrypted, access-controlled persistence and implement authentication, authorization, backups, and audit logging.

## WhatsApp compatibility

Baileys is an unofficial WhatsApp Web protocol integration. It is not affiliated with or endorsed by WhatsApp/Meta. Protocol changes can break connectivity and automated use may lead to account restrictions. Use only for personal testing and conversations where automation is expected.
