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

  async close(): Promise<void> {
    await this.pool?.end();
  }
}
