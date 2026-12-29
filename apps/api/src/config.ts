const numberFromEnv = (value: string | undefined, fallback: number): number => {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) {
    throw new Error(`Invalid port value: ${value}`);
  }
  return parsed;
};

export const config = {
  host: process.env.API_HOST ?? "127.0.0.1",
  apiToken: process.env.WHATSFLOW_API_TOKEN ?? "",
  port: numberFromEnv(process.env.API_PORT, 4000),
  logLevel: process.env.LOG_LEVEL ?? "info",
  sessionDir: process.env.WHATSAPP_SESSION_DIR ?? "./data/whatsapp-session",
  databaseUrl: process.env.DATABASE_URL,
  ollamaBaseUrl: process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434",
  ollamaModel: process.env.OLLAMA_MODEL ?? "llama3.2:3b",
  sendEnabled: process.env.WHATSAPP_SEND_ENABLED === "true",
  allowedOrigins: (process.env.WEB_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
  allowedContacts: (process.env.WHATSAPP_ALLOWED_CONTACTS ?? "")
    .split(",")
    .map((contact) => contact.trim())
    .filter(Boolean),
};
