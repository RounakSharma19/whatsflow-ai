-- WhatsFlow AI: inbound message persistence
-- Apply with: psql "$DATABASE_URL" -f infra/migrations/001_whatsapp_messages.sql

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  chat_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  sender_id TEXT NOT NULL,
  body TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  occurred_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (chat_id, message_id)
);

CREATE INDEX IF NOT EXISTS whatsapp_messages_chat_time_idx
  ON whatsapp_messages (chat_id, occurred_at DESC);
