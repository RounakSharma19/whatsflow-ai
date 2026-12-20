# WhatsFlow dashboard

Next.js local control panel for pairing a WhatsApp linked device.

Run from the repository root:

```bash
pnpm --filter @whatsflow/web dev
```

Set `NEXT_PUBLIC_API_BASE_URL` if the API is not at `http://127.0.0.1:4000`.

The QR payload is fetched from the local API. Keep the API private and never share pairing QR codes.
