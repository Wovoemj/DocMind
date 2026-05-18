"use client";

import { useState, useEffect, useCallback, use } from "react";

export default function SharePage({ params }) {
  const resolvedParams = use(params);
  const token = resolvedParams.token;
  const [conversation, setConversation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadShared = useCallback(async () => {
    try {
      const resp = await fetch(`/api/share/${token}`);
      if (!resp.ok) {
        const data = await resp.json();
        setError(data.error || "Share link not found or expired");
        return;
      }
      const data = await resp.json();
      setConversation(data);
    } catch (e) {
      setError("Failed to load shared conversation");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadShared();
  }, [loadShared]);

  if (loading) {
    return (
      <div className="chat-container" style={{ maxWidth: 800, margin: "0 auto", padding: 32 }}>
        <p style={{ color: "var(--text-secondary)", textAlign: "center" }}>Loading shared conversation...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="chat-container" style={{ maxWidth: 800, margin: "0 auto", padding: 32 }}>
        <div className="empty-state">
          <div className="empty-state-icon">{"\u{1F512}"}</div>
          <h3>{error}</h3>
          <p>This share link may have been revoked or expired.</p>
          <a href="/" className="btn btn-primary" style={{ marginTop: 16 }}>Go to DocMind</a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <div style={{
        padding: "16px 24px",
        borderBottom: "1px solid var(--border)",
        background: "var(--surface)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 600 }}>{conversation?.title || "Shared Conversation"}</h2>
          <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            Shared via DocMind {conversation?.username && `\u00b7 by ${conversation.username}`}
          </p>
        </div>
        <a href="/" className="btn btn-secondary btn-sm">Try DocMind</a>
      </div>

      <div className="chat-messages" style={{ flex: 1 }}>
        {conversation?.messages?.map((msg, i) => (
          <div key={i} className={`message ${msg.role}`}>
            <div className="message-bubble">{msg.content}</div>
            {msg.sources && msg.sources.length > 0 && (
              <div className="sources">
                {msg.sources.map((src, j) => (
                  <span key={j} className="source-tag">{src}</span>
                ))}
              </div>
            )}
          </div>
        ))}
        {(!conversation?.messages || conversation.messages.length === 0) && (
          <div className="empty-state">
            <div className="empty-state-icon">{"\u{1F4AC}"}</div>
            <h3>No messages in this conversation</h3>
          </div>
        )}
      </div>
    </div>
  );
}
