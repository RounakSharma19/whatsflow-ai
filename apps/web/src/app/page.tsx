"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

type ConnectionState = {
  connected: boolean;
  qr?: string;
  lastConnectedAt?: string;
  lastError?: string;
};

type ReplyDraft = {
  id: string;
  chatId: string;
  draftText: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
};

const API = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:4000";

export default function HomePage() {
  const [state, setState] = useState<ConnectionState>({ connected: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatId, setChatId] = useState("");
  const [drafts, setDrafts] = useState<ReplyDraft[]>([]);
  const [approvedDrafts, setApprovedDrafts] = useState<ReplyDraft[]>([]);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftMessage, setDraftMessage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${API}/whatsapp/status`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not read connection status.");
      setState((await response.json()) as ConnectionState);
      setError("");
    } catch {
      setError("Cannot reach the WhatsFlow API. Start the API service and try again.");
    }
  }, []);


  const loadDrafts = useCallback(async () => {
    try {
      const response = await fetch(`${API}/ai/drafts?status=pending`, { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { drafts: ReplyDraft[] };
      setDrafts(data.drafts);
      const approvedResponse = await fetch(`${API}/ai/drafts?status=approved`, { cache: "no-store" });
      if (approvedResponse.ok) {
        const approvedData = (await approvedResponse.json()) as { drafts: ReplyDraft[] };
        setApprovedDrafts(approvedData.drafts);
      }
    } catch {
      // Draft review remains unavailable until the API and PostgreSQL are running.
    }
  }, []);

  const generateDraft = async () => {
    setDraftBusy(true);
    setDraftMessage("");
    try {
      const response = await fetch(`${API}/ai/drafts`, {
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
      const response = await fetch(`${API}/ai/drafts/${id}/review`, {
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
      const response = await fetch(`${API}/ai/drafts/${id}/send`, { method: "POST" });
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
    void refresh();
    void loadDrafts();
    const timer = window.setInterval(() => {
      void refresh();
      void loadDrafts();
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [refresh, loadDrafts]);

  const connect = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${API}/whatsapp/connect`, { method: "POST" });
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
      const response = await fetch(`${API}/whatsapp/disconnect`, { method: "POST" });
      if (!response.ok) throw new Error("Could not disconnect WhatsApp.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Disconnection failed.");
    } finally {
      setBusy(false);
    }
  };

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
