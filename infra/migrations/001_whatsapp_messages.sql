-- WhatsFlow AI: inbound messages and AI reply drafts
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

CREATE TABLE IF NOT EXISTS ai_reply_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id TEXT NOT NULL,
  source_message_id TEXT,
  draft_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'sending', 'sent', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  sent_message_id TEXT
);

CREATE INDEX IF NOT EXISTS ai_reply_drafts_status_created_idx
  ON ai_reply_drafts (status, created_at DESC);

-- Upgrade existing installations created before explicit send review states.
ALTER TABLE ai_reply_drafts DROP CONSTRAINT IF EXISTS ai_reply_drafts_status_check;
ALTER TABLE ai_reply_drafts
  ADD CONSTRAINT ai_reply_drafts_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'sending', 'sent', 'failed'));
ALTER TABLE ai_reply_drafts ADD COLUMN IF NOT EXISTS sent_message_id TEXT;
