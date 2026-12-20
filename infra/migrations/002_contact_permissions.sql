-- WhatsFlow AI: explicit per-contact consent and feature permissions.
-- Apply with: psql "$DATABASE_URL" -f infra/migrations/002_contact_permissions.sql

CREATE TABLE IF NOT EXISTS whatsapp_contacts (
  chat_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  ai_replies_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  automation_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ai_replies_enabled = FALSE OR consent_granted = TRUE),
  CHECK (automation_enabled = FALSE OR consent_granted = TRUE)
);

CREATE INDEX IF NOT EXISTS whatsapp_contacts_display_name_idx
  ON whatsapp_contacts (display_name);
