import { mkdir } from "node:fs/promises";
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  type WASocket,
  type WAMessage,
} from "baileys";
import type {
  NormalizedMessage,
  OutboundMessage,
  WhatsAppAdapter,
  WhatsAppConnectionStatus,
} from "@whatsflow/core";

type ConnectionListener = (status: WhatsAppConnectionStatus & { qr?: string }) => void;

const getMessageText = (message: WAMessage): string | undefined => {
  const content = message.message;
  if (!content) return undefined;

  return (
    content.conversation ??
    content.extendedTextMessage?.text ??
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    content.documentMessage?.caption ??
    undefined
  );
};

export class BaileysAdapter implements WhatsAppAdapter {
  private socket: WASocket | null = null;
  private status: WhatsAppConnectionStatus = { connected: false };
  private qr: string | undefined;
  private connectPromise: Promise<void> | null = null;
  private connecting = false;
  private messageHandlers = new Set<(message: NormalizedMessage) => void | Promise<void>>();
  private statusHandlers = new Set<ConnectionListener>();
  private manuallyDisconnected = false;

  constructor(
    private readonly sessionDir: string,
    private readonly sendEnabled: boolean,
    private readonly allowedContacts: string[],
  ) {}

  async connect(): Promise<void> {
    if (this.status.connected || this.connecting) return;
    if (this.connectPromise) return this.connectPromise;

    this.manuallyDisconnected = false;
    this.connecting = true;
    this.connectPromise = this.openSocket();

    try {
      await this.connectPromise;
    } catch (error) {
      this.connecting = false;
      throw error;
    } finally {
      this.connectPromise = null;
    }
  }

  private async openSocket(): Promise<void> {
    await mkdir(this.sessionDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(this.sessionDir);

    const socket = makeWASocket({
      auth: state,
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    this.socket = socket;
    socket.ev.on("creds.update", saveCreds);

    socket.ev.on("connection.update", (update) => {
      if (update.qr) {
        this.qr = update.qr;
        this.emitStatus();
      }

      if (update.connection === "open") {
        this.connecting = false;
        this.qr = undefined;
        this.status = { connected: true, lastConnectedAt: new Date() };
        this.emitStatus();
      }

      if (update.connection === "close") {
        this.connecting = false;
        const statusCode = (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
          ?.output?.statusCode;
        const loggedOut = statusCode === DisconnectReason.loggedOut;

        this.socket = null;
        this.status = this.manuallyDisconnected
          ? { connected: false }
          : {
              connected: false,
              lastError: loggedOut ? "WhatsApp session logged out. Clear the session and pair again." : "Connection closed.",
            };
        this.emitStatus();

        if (!loggedOut && !this.manuallyDisconnected) {
          const delay = statusCode === DisconnectReason.restartRequired ? 250 : 2_000;
          setTimeout(() => {
            if (!this.manuallyDisconnected && !this.socket) {
              void this.connect().catch((error: unknown) => {
                this.status = {
                  connected: false,
                  lastError: error instanceof Error ? error.message : "Reconnect failed.",
                };
                this.emitStatus();
              });
            }
          }, delay);
        }
      }
    });

    socket.ev.on("messages.upsert", ({ messages, type }) => {
      if (type !== "notify") return;

      for (const message of messages) {
        const jid = message.key.remoteJid;
        const text = getMessageText(message);
        if (!jid || !text || message.key.fromMe || jid.endsWith("@g.us") || jid === "status@broadcast") {
          continue;
        }

        const timestamp = message.messageTimestamp;
        const normalized: NormalizedMessage = {
          id: message.key.id ?? `${jid}-${Date.now()}`,
          chatId: jid,
          senderId: message.key.participant ?? jid,
          text,
          timestamp: new Date(
            typeof timestamp === "number" ? timestamp * 1000 : Number(timestamp ?? Date.now() / 1000) * 1000,
          ),
          direction: "inbound",
        };

        for (const handler of this.messageHandlers) {
          void Promise.resolve(handler(normalized)).catch((error: unknown) => {
            console.error("WhatsApp message handler failed:", error);
          });
        }
      }
    });
  }

  async disconnect(): Promise<void> {
    this.manuallyDisconnected = true;
    this.connecting = false;
    const socket = this.socket;
    this.socket = null;
    this.qr = undefined;

    if (socket) socket.end(undefined);

    this.status = { connected: false };
    this.emitStatus();
  }

  async getStatus(): Promise<WhatsAppConnectionStatus> {
    return this.status;
  }

  getConnectionDetails(): WhatsAppConnectionStatus & { qr?: string } {
    return { ...this.status, ...(this.qr ? { qr: this.qr } : {}) };
  }

  onStatus(handler: ConnectionListener): void {
    this.statusHandlers.add(handler);
  }

  onMessage(handler: (message: NormalizedMessage) => void | Promise<void>): void {
    this.messageHandlers.add(handler);
  }

  async sendMessage(message: OutboundMessage): Promise<{ messageId: string }> {
    if (!this.sendEnabled) {
      throw new Error("Outbound messaging is disabled. Set WHATSAPP_SEND_ENABLED=true only after reviewing the safety settings.");
    }
    if (!this.socket || !this.status.connected) throw new Error("WhatsApp is not connected.");
    if (message.requiresApproval) throw new Error("This message requires human approval before it can be sent.");
    if (this.allowedContacts.length === 0 || !this.allowedContacts.includes(message.chatId)) {
      throw new Error("Recipient is not in WHATSAPP_ALLOWED_CONTACTS.");
    }

    const result = await this.socket.sendMessage(message.chatId, { text: message.text });
    if (!result?.key.id) throw new Error("WhatsApp did not return a message ID.");
    return { messageId: result.key.id };
  }

  private emitStatus(): void {
    const details = this.getConnectionDetails();
    for (const handler of this.statusHandlers) handler(details);
  }
}
