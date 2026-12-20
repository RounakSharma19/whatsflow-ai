export type MessageDirection = "inbound" | "outbound";

export interface NormalizedMessage {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  timestamp: Date;
  direction: MessageDirection;
}

export interface ContactPermission {
  contactId: string;
  automationAllowed: boolean;
  aiRepliesAllowed: boolean;
}

export interface OutboundMessage {
  chatId: string;
  text: string;
  scheduledAt?: Date;
  requiresApproval: boolean;
}

export interface WhatsAppConnectionStatus {
  connected: boolean;
  lastConnectedAt?: Date;
  lastError?: string;
}

export interface WhatsAppAdapter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  getStatus(): Promise<WhatsAppConnectionStatus>;
  sendMessage(message: OutboundMessage): Promise<{ messageId: string }>;
  onMessage(handler: (message: NormalizedMessage) => void | Promise<void>): void;
}
