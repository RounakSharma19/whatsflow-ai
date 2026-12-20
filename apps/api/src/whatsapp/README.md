# WhatsApp adapter

The API depends on the shared `WhatsAppAdapter` contract in `@whatsflow/core`. The current implementation is `BaileysAdapter`.

Keep transport-specific event shapes inside this folder. API routes should work only with normalized messages and connection status.

Future work:
- Add encrypted session storage.
- Add a QR image endpoint or dashboard QR renderer.
- Add retry/backoff tests with fake socket events.
- Persist inbound messages and deduplicate by WhatsApp message ID.
- Add a supported WhatsApp Business Platform adapter for production business use.
