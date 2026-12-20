import { Pool } from "pg";
import type { NormalizedMessage } from "@whatsflow/core";

export class MessageStore {
  private readonly pool: Pool | null;

  constructor(databaseUrl?: string) {
    this.pool = databaseUrl ? new Pool({ connectionString: databaseUrl, max: 5 }) : null;
  }

  get enabled(): boolean {
    return this.pool !== null;
  }

  async initialize(): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_messages (
        chat_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        body TEXT NOT NULL,
        direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
        occurred_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (chat_id, message_id)
      )
    `);
    await this.pool.query(
      "CREATE INDEX IF NOT EXISTS whatsapp_messages_chat_time_idx ON whatsapp_messages (chat_id, occurred_at DESC)",
    );
    await this.pool.query(`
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
      )
    `);
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ai_reply_drafts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        chat_id TEXT NOT NULL,
        source_message_id TEXT,
        draft_text TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        reviewed_at TIMESTAMPTZ
      )
    `);
    await this.pool.query(
      "ALTER TABLE ai_reply_drafts DROP CONSTRAINT IF EXISTS ai_reply_drafts_status_check",
    );
    await this.pool.query(
      "ALTER TABLE ai_reply_drafts ADD CONSTRAINT ai_reply_drafts_status_check CHECK (status IN ('pending', 'approved', 'rejected', 'sending', 'sent', 'failed'))",
    );
    await this.pool.query(
      "ALTER TABLE ai_reply_drafts ADD COLUMN IF NOT EXISTS sent_message_id TEXT",
    );
    await this.pool.query(
      "CREATE INDEX IF NOT EXISTS ai_reply_drafts_status_created_idx ON ai_reply_drafts (status, created_at DESC)",
    );
  }

  async upsertContactFromInbound(chatId: string, senderId: string): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO whatsapp_contacts (chat_id, display_name)
       VALUES ($1, $2)
       ON CONFLICT (chat_id) DO NOTHING`,
      [chatId, senderId || chatId],
    );
  }

  async listContacts(search = ""): Promise<Array<{
    chatId: string;
    displayName: string;
    consentGranted: boolean;
    aiRepliesEnabled: boolean;
    automationEnabled: boolean;
    lastMessageAt: string | null;
    lastMessagePreview: string | null;
  }>> {
    if (!this.pool) return [];
    const result = await this.pool.query(
      `SELECT c.chat_id AS "chatId", c.display_name AS "displayName",
              c.consent_granted AS "consentGranted",
              c.ai_replies_enabled AS "aiRepliesEnabled",
              c.automation_enabled AS "automationEnabled",
              latest.occurred_at AS "lastMessageAt",
              latest.body AS "lastMessagePreview"
       FROM whatsapp_contacts c
       LEFT JOIN LATERAL (
         SELECT occurred_at, body FROM whatsapp_messages
         WHERE chat_id = c.chat_id
         ORDER BY occurred_at DESC LIMIT 1
       ) latest ON TRUE
       WHERE c.chat_id ILIKE $1 OR c.display_name ILIKE $1
       ORDER BY latest.occurred_at DESC NULLS LAST, c.chat_id
       LIMIT 100`,
      [`%${search}%`],
    );
    return result.rows;
  }

  async getContactPermissions(chatId: string): Promise<{
    consentGranted: boolean;
    aiRepliesEnabled: boolean;
    automationEnabled: boolean;
  } | null> {
    if (!this.pool) return null;
    const result = await this.pool.query(
      `SELECT consent_granted AS "consentGranted",
              ai_replies_enabled AS "aiRepliesEnabled",
              automation_enabled AS "automationEnabled"
       FROM whatsapp_contacts WHERE chat_id = $1`,
      [chatId],
    );
    return result.rows[0] ?? null;
  }

  async updateContactPermissions(input: {
    chatId: string;
    displayName?: string;
    consentGranted: boolean;
    aiRepliesEnabled: boolean;
    automationEnabled: boolean;
  }): Promise<void> {
    if (!this.pool) throw new Error("PostgreSQL persistence is not configured.");
    await this.pool.query(
      `INSERT INTO whatsapp_contacts
        (chat_id, display_name, consent_granted, ai_replies_enabled, automation_enabled, updated_at)
       VALUES ($1, COALESCE(NULLIF($2, ''), $1), $3, $4, $5, NOW())
       ON CONFLICT (chat_id) DO UPDATE SET
         display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), whatsapp_contacts.display_name),
         consent_granted = EXCLUDED.consent_granted,
         ai_replies_enabled = EXCLUDED.ai_replies_enabled,
         automation_enabled = EXCLUDED.automation_enabled,
         updated_at = NOW()`,
      [input.chatId, input.displayName ?? "", input.consentGranted, input.aiRepliesEnabled, input.automationEnabled],
    );
  }

  async saveInbound(message: NormalizedMessage): Promise<boolean> {
    if (!this.pool) return false;
    const result = await this.pool.query(
      `INSERT INTO whatsapp_messages
        (chat_id, message_id, sender_id, body, direction, occurred_at)
       VALUES ($1, $2, $3, $4, 'inbound', $5)
       ON CONFLICT (chat_id, message_id) DO NOTHING
       RETURNING message_id`,
      [message.chatId, message.id, message.senderId, message.text, message.timestamp],
    );
    return result.rowCount === 1;
  }

  async listRecent(chatId: string, limit = 50): Promise<Array<{
    id: string;
    chatId: string;
    senderId: string;
    text: string;
    timestamp: string;
    direction: "inbound" | "outbound";
  }>> {
    if (!this.pool) return [];
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 50, 1), 100);
    const result = await this.pool.query(
      `SELECT message_id AS id, chat_id AS "chatId", sender_id AS "senderId",
              body AS text, occurred_at AS timestamp, direction
       FROM whatsapp_messages
       WHERE chat_id = $1
       ORDER BY occurred_at DESC
       LIMIT $2`,
      [chatId, safeLimit],
    );
    return result.rows;
  }

  async listDraftsForChat(chatId: string): Promise<Array<{
    id: string;
    chatId: string;
    draftText: string;
    status: string;
    createdAt: string;
    reviewedAt: string | null;
  }>> {
    if (!this.pool) return [];
    const result = await this.pool.query(
      `SELECT id, chat_id AS "chatId", draft_text AS "draftText",
              status, created_at AS "createdAt", reviewed_at AS "reviewedAt"
       FROM ai_reply_drafts
       WHERE chat_id = $1
       ORDER BY created_at DESC
       LIMIT 100`,
      [chatId],
    );
    return result.rows;
  }

  async createDraft(chatId: string, sourceMessageId: string | null, draftText: string): Promise<{ id: string; chatId: string; draftText: string; status: string; createdAt: string }> {
    if (!this.pool) throw new Error("PostgreSQL persistence is not configured.");
    const result = await this.pool.query(
      `INSERT INTO ai_reply_drafts (chat_id, source_message_id, draft_text)
       VALUES ($1, $2, $3)
       RETURNING id, chat_id AS "chatId", draft_text AS "draftText", status, created_at AS "createdAt"`,
      [chatId, sourceMessageId, draftText],
    );
    return result.rows[0];
  }

  async listDrafts(status = "pending"): Promise<Array<{ id: string; chatId: string; draftText: string; status: string; createdAt: string }>> {
    if (!this.pool) return [];
    const result = await this.pool.query(
      `SELECT id, chat_id AS "chatId", draft_text AS "draftText", status, created_at AS "createdAt"
       FROM ai_reply_drafts WHERE status = $1 ORDER BY created_at DESC LIMIT 50`,
      [status],
    );
    return result.rows;
  }

  async reviewDraft(id: string, status: "approved" | "rejected"): Promise<boolean> {
    if (!this.pool) throw new Error("PostgreSQL persistence is not configured.");
    const result = await this.pool.query(
      `UPDATE ai_reply_drafts SET status = $2, reviewed_at = NOW()
       WHERE id = $1 AND status = 'pending' RETURNING id`,
      [id, status],
    );
    return result.rowCount === 1;
  }

  async claimApprovedDraft(id: string): Promise<{ chatId: string; draftText: string } | null> {
    if (!this.pool) throw new Error("PostgreSQL persistence is not configured.");
    const result = await this.pool.query(
      `UPDATE ai_reply_drafts SET status = 'sending'
       WHERE id = $1 AND status = 'approved'
       RETURNING chat_id AS "chatId", draft_text AS "draftText"`,
      [id],
    );
    return result.rows[0] ?? null;
  }

  async markDraftSent(id: string, messageId: string): Promise<void> {
    if (!this.pool) throw new Error("PostgreSQL persistence is not configured.");
    const draft = await this.pool.query(
      `UPDATE ai_reply_drafts SET status = 'sent', sent_message_id = $2
       WHERE id = $1 AND status = 'sending'
       RETURNING chat_id, draft_text`,
      [id, messageId],
    );
    const row = draft.rows[0] as { chat_id: string; draft_text: string } | undefined;
    if (row) {
      await this.pool.query(
        `INSERT INTO whatsapp_messages
          (chat_id, message_id, sender_id, body, direction, occurred_at)
         VALUES ($1, $2, 'me', $3, 'outbound', NOW())
         ON CONFLICT (chat_id, message_id) DO NOTHING`,
        [row.chat_id, messageId, row.draft_text],
      );
    }
  }

  async markDraftFailed(id: string): Promise<void> {
    if (!this.pool) throw new Error("PostgreSQL persistence is not configured.");
    await this.pool.query(
      "UPDATE ai_reply_drafts SET status = 'failed' WHERE id = $1 AND status = 'sending'",
      [id],
    );
  }

  async close(): Promise<void> {
    await this.pool?.end();
  }
}
