"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";

type ConnectionState = {
  connected: boolean;
  qr?: string;
  lastConnectedAt?: string;
  lastError?: string;
};

const API = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:4000";

export default function HomePage() {
  const [state, setState] = useState<ConnectionState>({ connected: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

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

      <section className="notice">
        <strong>Privacy and safety</strong>
        <p>This personal-account connector uses an unofficial WhatsApp Web protocol library. Keep the API bound to localhost, protect the session folder, and use automation only with people who expect it. Outbound messages are disabled by default.</p>
      </section>

      <footer>WhatsFlow AI <span>·</span> Self-hosted personal automation</footer>
    </main>
  );
}
