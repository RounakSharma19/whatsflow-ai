import Fastify from "fastify";
import cors from "@fastify/cors";
import { config } from "./config.js";
import { MessageStore } from "./messages/message-store.js";
import { BaileysAdapter } from "./whatsapp/baileys-adapter.js";

const app = Fastify({
  logger: { level: config.logLevel },
  bodyLimit: 16 * 1024,
});

const whatsapp = new BaileysAdapter(
  config.sessionDir,
  config.sendEnabled,
  config.allowedContacts,
);
const messageStore = new MessageStore(config.databaseUrl);

whatsapp.onMessage(async (message) => {
  try {
    const inserted = await messageStore.saveInbound(message);
    app.log.info(
      {
        messageId: message.id,
        chatId: message.chatId,
        textLength: message.text.length,
        persisted: inserted,
        duplicate: messageStore.enabled && !inserted,
      },
      "Incoming WhatsApp message processed",
    );
  } catch (error) {
    app.log.error(
      { messageId: message.id, error },
      "Failed to persist incoming WhatsApp message",
    );
  }
});

whatsapp.onStatus((status) => {
  app.log.info({ connected: status.connected, hasQr: Boolean(status.qr) }, "WhatsApp connection status changed");
});

await app.register(cors, {
  origin: config.allowedOrigins,
  methods: ["GET", "POST"],
});

app.get("/health", async () => ({
  status: "ok",
  service: "whatsflow-api",
  persistence: messageStore.enabled ? "postgres-configured" : "disabled",
  timestamp: new Date().toISOString(),
}));

app.get("/whatsapp/status", async () => whatsapp.getConnectionDetails());

app.get<{ Querystring: { chatId?: string; limit?: string } }>(
  "/whatsapp/messages",
  async (request, reply) => {
    const chatId = request.query.chatId;
    if (!chatId || chatId.length > 200) {
      return reply.code(400).send({ error: "A valid chatId query parameter is required." });
    }
    if (!messageStore.enabled) {
      return reply.code(503).send({ error: "Message history is unavailable. Configure DATABASE_URL to enable PostgreSQL persistence." });
    }
    const requestedLimit = Number(request.query.limit ?? 50);
    const messages = await messageStore.listRecent(chatId, Number.isFinite(requestedLimit) ? requestedLimit : 50);
    return { messages };
  },
);

app.post("/whatsapp/connect", async (_request, reply) => {
  try {
    await whatsapp.connect();
    return reply.code(202).send({
      message: "Connection started. Poll /whatsapp/status for the QR code and connection state.",
      status: whatsapp.getConnectionDetails(),
    });
  } catch (error) {
    app.log.error({ error }, "Failed to start WhatsApp connection");
    return reply.code(500).send({ error: "Failed to start WhatsApp connection." });
  }
});

app.post("/whatsapp/disconnect", async (_request, reply) => {
  await whatsapp.disconnect();
  return reply.code(200).send({ status: "disconnected" });
});

app.post<{ Body: { chatId: string; text: string; approved?: boolean } }>(
  "/whatsapp/messages",
  async (request, reply) => {
    const { chatId, text, approved = false } = request.body ?? {};

    if (!chatId || !text || typeof chatId !== "string" || typeof text !== "string") {
      return reply.code(400).send({ error: "chatId and text are required." });
    }

    if (text.length > 4_000) {
      return reply.code(400).send({ error: "Message exceeds the 4000 character limit." });
    }

    try {
      const result = await whatsapp.sendMessage({
        chatId,
        text,
        requiresApproval: !approved,
      });
      return reply.code(202).send(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Message could not be sent.";
      return reply.code(403).send({ error: message });
    }
  },
);

const shutdown = async () => {
  await whatsapp.disconnect();
  await messageStore.close();
  await app.close();
};

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void shutdown().finally(() => process.exit(0));
  });
}

try {
  await messageStore.initialize();
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
