"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

type ConnectionState = {
  connected: boolean;
  qr?: string;
  lastConnectedAt?: string;
  lastError?: string;
};

type ManagedContact = {
  chatId: string;
  displayName: string;
  consentGranted: boolean;
  aiRepliesEnabled: boolean;
  automationEnabled: boolean;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
};

type ConversationMessage = {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  timestamp: string;
  direction: "inbound" | "outbound";
};

type ConversationDraft = {
  id: string;
  chatId: string;
  draftText: string;
  status: "pending" | "approved" | "rejected" | "sending" | "sent" | "failed";
  createdAt: string;
  reviewedAt: string | null;
};

type ReplyDraft = {
  id: string;
  chatId: string;
  draftText: string;
  status: "pending" | "approved" | "rejected" | "sending" | "sent" | "failed";
  createdAt: string;
};

const API = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:4000";

export default function HomePage() {
  const [state, setState] = useState<ConnectionState>({ connected: false });
  const [apiToken, setApiToken] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authError, setAuthError] = useState("");

  const apiFetch = useCallback((input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${apiToken}`);
    return fetch(input, { ...init, headers });
  }, [apiToken]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatId, setChatId] = useState("");
  const [drafts, setDrafts] = useState<ReplyDraft[]>([]);
  const [approvedDrafts, setApprovedDrafts] = useState<ReplyDraft[]>([]);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftMessage, setDraftMessage] = useState("");
  const [contacts, setContacts] = useState<ManagedContact[]>([]);
  const [contactSearch, setContactSearch] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [selectedChatId, setSelectedChatId] = useState("");
  const [conversationMessages, setConversationMessages] = useState<ConversationMessage[]>([]);
  const [conversationDrafts, setConversationDrafts] = useState<ConversationDraft[]>([]);
  const [conversationBusy, setConversationBusy] = useState(false);
  const [conversationError, setConversationError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await apiFetch(`${API}/whatsapp/status`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not read connection status.");
      setState((await response.json()) as ConnectionState);
      setError("");
    } catch {
      setError("Cannot reach the WhatsFlow API. Start the API service and try again.");
    }
  }, [apiFetch]);


  const loadDrafts = useCallback(async () => {
    try {
      const response = await apiFetch(`${API}/ai/drafts?status=pending`, { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { drafts: ReplyDraft[] };
      setDrafts(data.drafts);
      const approvedResponse = await apiFetch(`${API}/ai/drafts?status=approved`, { cache: "no-store" });
      if (approvedResponse.ok) {
        const approvedData = (await approvedResponse.json()) as { drafts: ReplyDraft[] };
        setApprovedDrafts(approvedData.drafts);
      }
    } catch {
      // Draft review remains unavailable until the API and PostgreSQL are running.
    }
  }, [apiFetch]);

  const loadContacts = useCallback(async () => {
    try {
      const response = await apiFetch(`${API}/contacts?search=${encodeURIComponent(contactSearch)}`, { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { contacts: ManagedContact[] };
      setContacts(data.contacts);
    } catch {
      // Contact management requires the local API and PostgreSQL.
    }
  }, [contactSearch, apiFetch]);

  const loadConversation = useCallback(async () => {
    if (!selectedChatId) { setConversationMessages([]); setConversationDrafts([]); return; }
    try {
      const response = await apiFetch(API + "/contacts/" + encodeURIComponent(selectedChatId) + "/conversation?limit=100", { cache: "no-store" });
      const data = await response.json() as { error?: string; messages?: ConversationMessage[]; drafts?: ConversationDraft[] };
      if (!response.ok) throw new Error(data.error ?? "Could not load conversation.");
      setConversationMessages(data.messages ?? []);
      setConversationDrafts(data.drafts ?? []);
      setConversationError("");
    } catch (cause) { setConversationError(cause instanceof Error ? cause.message : "Could not load conversation."); }
  }, [selectedChatId, apiFetch]);

  const openConversation = async (contact: ManagedContact) => {
    setSelectedChatId(contact.chatId); setChatId(contact.chatId); setConversationBusy(true); setConversationError("");
    try {
      const response = await apiFetch(API + "/contacts/" + encodeURIComponent(contact.chatId) + "/conversation?limit=100", { cache: "no-store" });
      const data = await response.json() as { error?: string; messages?: ConversationMessage[]; drafts?: ConversationDraft[] };
      if (!response.ok) throw new Error(data.error ?? "Could not load conversation.");
      setConversationMessages(data.messages ?? []); setConversationDrafts(data.drafts ?? []);
    } catch (cause) { setConversationError(cause instanceof Error ? cause.message : "Could not load conversation."); }
    finally { setConversationBusy(false); }
  };

  const saveContact = async (contact: ManagedContact, changes: Partial<ManagedContact>) => {
    const next = { ...contact, ...changes };
    if ((next.aiRepliesEnabled || next.automationEnabled) && !next.consentGranted) {
      setContactMessage("Record consent before enabling AI replies or automation.");
      return;
    }
    setContactBusy(true);
    setContactMessage("");
    try {
      const response = await apiFetch(`${API}/contacts/${encodeURIComponent(contact.chatId)}/permissions`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName: next.displayName,
          consentGranted: next.consentGranted,
          aiRepliesEnabled: next.aiRepliesEnabled,
          automationEnabled: next.automationEnabled,
        }),
      });
      const data = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save contact permissions.");
      setContactMessage(data.message ?? "Contact permissions saved.");
      await loadContacts();
    } catch (cause) {
      setContactMessage(cause instanceof Error ? cause.message : "Could not save contact permissions.");
    } finally {
      setContactBusy(false);
    }
  };

  const generateDraft = async () => {
    setDraftBusy(true);
    setDraftMessage("");
    try {
      const response = await apiFetch(`${API}/ai/drafts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chatId: chatId.trim() }),
      });
      const data = (await response.json()) as { error?: string; draft?: ReplyDraft };
      if (!response.ok) throw new Error(data.error ?? "Could not generate an AI draft.");
      setDraftMessage("Draft created. Review it below before taking any action.");
      await loadDrafts();
    } catch (cause) {
      setDraftMessage(cause instanceof Error ? cause.message : "Draft generation failed.");
    } finally {
      setDraftBusy(false);
    }
  };

  const reviewDraft = async (id: string, status: "approved" | "rejected") => {
    setDraftBusy(true);
    setDraftMessage("");
    try {
      const response = await apiFetch(`${API}/ai/drafts/${id}/review`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save review.");
      setDraftMessage(data.message ?? "Review saved. Nothing was sent.");
      await loadDrafts();
    } catch (cause) {
      setDraftMessage(cause instanceof Error ? cause.message : "Review failed.");
    } finally {
      setDraftBusy(false);
    }
  };


  const sendApprovedDraft = async (id: string) => {
    if (!window.confirm("Send this approved reply to the WhatsApp contact? This action cannot be undone.")) return;
    setDraftBusy(true);
    setDraftMessage("");
    try {
      const response = await apiFetch(`${API}/ai/drafts/${id}/send`, { method: "POST" });
      const data = (await response.json()) as { error?: string; messageId?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not send approved reply.");
      setDraftMessage(`WhatsApp accepted the message. Message ID: ${data.messageId ?? "received"}`);
      await loadDrafts();
    } catch (cause) {
      setDraftMessage(cause instanceof Error ? cause.message : "Sending failed.");
      await loadDrafts();
    } finally {
      setDraftBusy(false);
    }
  };

  useEffect(() => {
    const savedToken = window.sessionStorage.getItem("whatsflow-api-token");
    if (!savedToken) {
      setAuthReady(true);
      return;
    }
    void fetch(`${API}/whatsapp/status`, {
      cache: "no-store",
      headers: { authorization: `Bearer ${savedToken}` },
    }).then((response) => {
      if (!response.ok) throw new Error("Saved API token is invalid.");
      setApiToken(savedToken);
      setAuthenticated(true);
    }).catch(() => {
      window.sessionStorage.removeItem("whatsflow-api-token");
      setAuthError("Your saved API token was rejected. Please sign in again.");
    }).finally(() => setAuthReady(true));
  }, []);

  const signIn = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    const candidate = tokenInput.trim();
    if (!candidate) return;
    setAuthError("");
    try {
      const response = await fetch(`${API}/whatsapp/status`, {
        cache: "no-store",
        headers: { authorization: `Bearer ${candidate}` },
      });
      if (!response.ok) throw new Error(response.status === 503
        ? "API authentication is not configured. Set WHATSFLOW_API_TOKEN in the API .env file."
        : "The API token was not accepted.");
      window.sessionStorage.setItem("whatsflow-api-token", candidate);
      setApiToken(candidate);
      setAuthenticated(true);
      setTokenInput("");
    } catch (cause) {
      setAuthError(cause instanceof Error ? cause.message : "Could not authenticate with the API.");
    }
  };

  const signOut = () => {
    window.sessionStorage.removeItem("whatsflow-api-token");
    setApiToken("");
    setAuthenticated(false);
    setState({ connected: false });
    setContacts([]);
    setDrafts([]);
    setApprovedDrafts([]);
    setConversationMessages([]);
    setConversationDrafts([]);
  };

  useEffect(() => {
    if (!authenticated) return;
    void refresh();
    void loadDrafts();
    void loadContacts();
    void loadConversation();
    const timer = window.setInterval(() => {
      void refresh();
      void loadDrafts();
      void loadContacts();
      void loadConversation();
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [authenticated, refresh, loadDrafts, loadContacts, loadConversation]);

  const connect = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(`${API}/whatsapp/connect`, { method: "POST" });
      if (!response.ok) throw new Error("Could not start WhatsApp connection.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await apiFetch(`${API}/whatsapp/disconnect`, { method: "POST" });
      if (!response.ok) throw new Error("Could not disconnect WhatsApp.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Disconnection failed.");
    } finally {
      setBusy(false);
    }
  };

  if (!authReady) {
    return <main className="shell"><section className="connection-card auth-panel"><h1>WhatsFlow AI</h1><p>Checking local API access…</p></section></main>;
  }

  if (!authenticated) {
    return (
      <main className="shell">
        <header className="topbar"><a className="brand" href="/"> <span className="brand-mark">W</span> WhatsFlow <span>AI</span></a><span className="local-tag">LOCAL CONTROL PANEL</span><button className="secondary-button auth-logout" onClick={signOut}>Lock dashboard</button></header>
        <section className="connection-card auth-panel">
          <p className="eyebrow">LOCAL API SECURITY</p>
          <h1>Unlock your workspace</h1>
          <p className="intro">Enter the API token configured in your local .env file. The token is kept in this browser tab's session storage.</p>
          <form onSubmit={signIn} className="auth-form">
            <label htmlFor="api-token">API token</label>
            <input id="api-token" type="password" autoComplete="current-password" value={tokenInput} onChange={(event) => setTokenInput(event.target.value)} placeholder="Enter WHATSFLOW_API_TOKEN" />
            <button className="primary-button" type="submit" disabled={!tokenInput.trim()}>Unlock dashboard</button>
          </form>
          {authError && <p className="error" role="alert">{authError}</p>}
          <p className="qr-warning">Keep the API bound to 127.0.0.1. This local bearer-token gate is not a substitute for hardened remote authentication, HTTPS, or protection against browser XSS.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="/"> <span className="brand-mark">W</span> WhatsFlow <span>AI</span></a>
        <span className="local-tag">LOCAL CONTROL PANEL</span>
      </header>

      <section className="hero">
        <p className="eyebrow">PERSONAL AUTOMATION · CONNECTION SETUP</p>
        <h1>Your conversations,<br /><span>under your control.</span></h1>
        <p className="intro">Connect your WhatsApp account to begin setting up private, consent-based automations.</p>
      </section>

      <section className="connection-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">WHATSAPP LINKED DEVICE</p>
            <h2>Account connection</h2>
          </div>
          <span className={`status ${state.connected ? "online" : "offline"}`}>
            <i /> {state.connected ? "Connected" : "Not connected"}
          </span>
        </div>

        {state.connected ? (
          <div className="connected-state">
            <div className="success-icon">✓</div>
            <h3>WhatsApp is connected</h3>
            <p>Your session is active. You can now proceed with inbound message handling.</p>
            {state.lastConnectedAt && <small>Connected since {new Date(state.lastConnectedAt).toLocaleString()}</small>}
            <button className="secondary-button" disabled={busy} onClick={disconnect}>
              {busy ? "Please wait…" : "Disconnect device"}
            </button>
          </div>
        ) : state.qr ? (
          <div className="pairing-state">
            <div className="qr-frame"><QRCodeSVG value={state.qr} size={224} level="M" /></div>
            <div className="pairing-copy">
              <h3>Scan to link WhatsApp</h3>
              <ol>
                <li>Open WhatsApp on your phone.</li>
                <li>Go to <strong>Settings → Linked devices</strong>.</li>
                <li>Tap <strong>Link a device</strong>.</li>
                <li>Scan this QR code.</li>
              </ol>
              <p className="qr-warning">Treat this QR code like a login credential. Never share it or post a screenshot.</p>
            </div>
          </div>
        ) : (
          <div className="start-state">
            <div className="phone-icon">⌁</div>
            <h3>Link your personal account</h3>
            <p>Start a secure local pairing session. A QR code will appear here when WhatsApp is ready.</p>
            <button className="primary-button" disabled={busy} onClick={connect}>
              {busy ? "Starting connection…" : "Generate pairing QR"}
            </button>
          </div>
        )}

        {state.lastError && <p className="error">{state.lastError}</p>}
        {error && <p className="error">{error}</p>}
      </section>


      <section className="connection-card contact-manager">
        <div className="card-heading">
          <div>
            <p className="eyebrow">CONSENT · CONTACT ACCESS</p>
            <h2>Contact management</h2>
          </div>
          <span className="local-tag">DISABLED BY DEFAULT</span>
        </div>
        <p className="intro">Contacts appear after they message this account. A new contact has no permissions. Only record consent after you have actually obtained it. The environment allowlist remains an additional requirement for AI drafts and sending.</p>
        <div className="contact-tools">
          <input aria-label="Search contacts" value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder="Search by WhatsApp JID or display name" />
          <button className="secondary-button" disabled={contactBusy} onClick={() => void loadContacts()}>Refresh contacts</button>
        </div>
        {contactMessage && <p className="draft-feedback" role="status">{contactMessage}</p>}
        <div className="contact-list">
          {contacts.length === 0 ? (
            <p className="empty-drafts">No contacts found yet. Contacts are discovered from incoming one-to-one messages.</p>
          ) : contacts.map((contact) => (
            <article className="contact-item" key={contact.chatId}>
              <div className="contact-title">
                <strong>{contact.displayName || contact.chatId}</strong>
                <small>{contact.chatId}</small>
              </div>
              {contact.lastMessagePreview && <p className="contact-preview">Latest: {contact.lastMessagePreview}</p>}
              <div className="contact-open"><button className="secondary-button" disabled={contactBusy} onClick={() => void openConversation(contact)}>View conversation</button></div>
              <div className="permission-list">
                <label><input type="checkbox" checked={contact.consentGranted} disabled={contactBusy} onChange={(event) => void saveContact(contact, { consentGranted: event.target.checked, ...(event.target.checked ? {} : { aiRepliesEnabled: false, automationEnabled: false }) })} /><span>Consent recorded</span></label>
                <label><input type="checkbox" checked={contact.aiRepliesEnabled} disabled={contactBusy || !contact.consentGranted} onChange={(event) => void saveContact(contact, { aiRepliesEnabled: event.target.checked })} /><span>AI replies</span></label>
                <label><input type="checkbox" checked={contact.automationEnabled} disabled={contactBusy || !contact.consentGranted} onChange={(event) => void saveContact(contact, { automationEnabled: event.target.checked })} /><span>Automation permission (future)</span></label>
              </div>
            </article>
          ))}
        </div>
      </section>

      {selectedChatId && (
        <section className="connection-card conversation-viewer">
          <div className="card-heading"><div><p className="eyebrow">MESSAGE HISTORY · AI REVIEW</p><h2>Conversation</h2><p className="conversation-contact">{selectedChatId}</p></div><button className="secondary-button" disabled={conversationBusy} onClick={() => void loadConversation()}>Refresh</button></div>
          {conversationError && <p className="error">{conversationError}</p>}
          {conversationBusy ? <p className="empty-drafts">Loading conversation…</p> : (
            <div className="conversation-messages">
              {conversationMessages.length === 0 ? <p className="empty-drafts">No stored messages for this contact.</p> : conversationMessages.map((message) => (
                <article className={"message-bubble " + (message.direction === "outbound" ? "outbound" : "inbound")} key={message.id}>
                  <p>{message.text}</p><small>{message.direction === "outbound" ? "You" : "Contact"} · {new Date(message.timestamp).toLocaleString()}</small>
                </article>
              ))}
            </div>
          )}
          <div className="conversation-drafts"><h3>AI drafts for this contact</h3>
            {conversationDrafts.length === 0 ? <p className="empty-drafts">No AI drafts created for this conversation.</p> : conversationDrafts.map((draft) => (
              <article className="draft-item" key={draft.id}><div className="draft-meta"><strong>{draft.status.toUpperCase()}</strong><small>{new Date(draft.createdAt).toLocaleString()}</small></div><p>{draft.draftText}</p></article>
            ))}
          </div>
        </section>
      )}

      <section className="connection-card ai-review">
        <div className="card-heading">
          <div>
            <p className="eyebrow">LOCAL AI · HUMAN IN THE LOOP</p>
            <h2>AI reply drafts</h2>
          </div>
          <span className="local-tag">OLLAMA</span>
        </div>
        <p className="intro">Generate a suggested reply from a stored conversation. Only contacts in your allowlist can be used. Drafts are never sent automatically.</p>
        <div className="draft-generator">
          <input
            aria-label="WhatsApp chat ID"
            value={chatId}
            onChange={(event) => setChatId(event.target.value)}
            placeholder="WhatsApp JID, e.g. 491701234567@s.whatsapp.net"
          />
          <button className="primary-button" disabled={draftBusy || !chatId.trim()} onClick={generateDraft}>
            {draftBusy ? "Working…" : "Generate draft"}
          </button>
        </div>
        {draftMessage && <p className="draft-feedback">{draftMessage}</p>}
        <div className="draft-list">
          {drafts.length === 0 ? (
            <p className="empty-drafts">No pending drafts. Generate one after messages have been saved.</p>
          ) : drafts.map((draft) => (
            <article className="draft-item" key={draft.id}>
              <div className="draft-meta"><strong>{draft.chatId}</strong><small>{new Date(draft.createdAt).toLocaleString()}</small></div>
              <p>{draft.draftText}</p>
              <div className="draft-actions">
                <button className="secondary-button" disabled={draftBusy} onClick={() => reviewDraft(draft.id, "rejected")}>Reject</button>
                <button className="primary-button" disabled={draftBusy} onClick={() => reviewDraft(draft.id, "approved")}>Approve draft</button>
              </div>
            </article>
          ))}
        </div>
        <div className="approved-drafts">
          <h3>Approved · ready to send</h3>
          {approvedDrafts.length === 0 ? (
            <p className="empty-drafts">No approved drafts waiting to send.</p>
          ) : approvedDrafts.map((draft) => (
            <article className="draft-item" key={draft.id}>
              <div className="draft-meta"><strong>{draft.chatId}</strong><small>Approved · {new Date(draft.createdAt).toLocaleString()}</small></div>
              <p>{draft.draftText}</p>
              <div className="draft-actions">
                <button className="primary-button" disabled={draftBusy} onClick={() => sendApprovedDraft(draft.id)}>Send approved reply</button>
              </div>
            </article>
          ))}
        </div>
        <p className="qr-warning">Approval and sending are separate actions. Sending requires WHATSAPP_SEND_ENABLED=true, an allowlisted recipient, and an active WhatsApp connection. The send action asks for confirmation.</p>
      </section>

      <section className="notice">
        <strong>Privacy and safety</strong>
        <p>This personal-account connector uses an unofficial WhatsApp Web protocol library. Keep the API bound to localhost, protect the session folder, and use automation only with people who expect it. Outbound messages are disabled by default.</p>
      </section>

      <footer>WhatsFlow AI <span>·</span> Self-hosted personal automation</footer>
    </main>
  );
}
