"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";

function getFormatIcon(filename) {
  if (!filename) return "\u{1F4C4}";
  const ext = filename.split(".").pop().toLowerCase();
  if (ext === "pdf") return "\u{1F4D5}";
  if (ext === "docx" || ext === "doc") return "\u{1F4D8}";
  if (ext === "md" || ext === "markdown") return "\u{1F4DD}";
  return "\u{1F4C4}";
}

function SourceCard({ source }) {
  const [expanded, setExpanded] = useState(false);
  const scorePercent = Math.round((source.score || 0) * 100);

  return (
    <div className="source-card">
      <div className="source-header" onClick={() => setExpanded(!expanded)}>
        <span className="source-file-icon">{getFormatIcon(source.source)}</span>
        <span className="source-name">{source.source || "Unknown"}</span>
        <div className="source-score-bar">
          <div className="source-score-track">
            <div
              className="source-score-fill"
              style={{
                width: `${scorePercent}%`,
                background:
                  scorePercent > 70 ? "var(--success)" :
                  scorePercent > 40 ? "var(--accent)" : "var(--warning)",
              }}
            />
          </div>
          <span className="source-score-text">{scorePercent}%</span>
        </div>
        <span className="source-toggle" style={{ transform: expanded ? "rotate(180deg)" : "none" }}>
          {"\u25BC"}
        </span>
      </div>
      {expanded && <div className="source-content">{source.content}</div>}
    </div>
  );
}

function renderMarkdown(text) {
  if (!text) return "";
  let html = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code class="lang-$1">$2</code></pre>');
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
  html = html.replace(/^### (.+)$/gm, '<h4 style="margin:12px 0 6px;font-size:15px;font-weight:700;">$1</h4>');
  html = html.replace(/^## (.+)$/gm, '<h3 style="margin:14px 0 8px;font-size:16px;font-weight:700;">$1</h3>');
  html = html.replace(/^- (.+)$/gm, "<li>$1</li>");
  html = html.replace(/(<li>.*<\/li>)/s, "<ul>$1</ul>");
  html = html.replace(/\n\n/g, "</p><p>");
  html = html.replace(/\n/g, "<br/>");
  html = "<p>" + html + "</p>";
  return html;
}

export default function SharePage() {
  const params = useParams();
  const token = params.token;

  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!token) return;

    const fetchShare = async () => {
      try {
        const resp = await fetch(`/api/share/${token}`);
        if (!resp.ok) {
          if (resp.status === 404) {
            setError("This shared conversation was not found or has expired.");
          } else {
            setError("Failed to load shared conversation.");
          }
          return;
        }
        const data = await resp.json();
        setConversation(data.conversation || data);
        setMessages(data.messages || data.conversation?.messages || []);
      } catch (e) {
        setError("Failed to load shared conversation.");
      } finally {
        setLoading(false);
      }
    };

    fetchShare();
  }, [token]);

  if (loading) {
    return (
      <div className="share-page">
        <div className="share-page-inner">
          <div className="share-page-header">
            <div className="skeleton skeleton-line" style={{ width: "40%", height: 28, marginBottom: 16 }} />
          </div>
          <div className="skeleton skeleton-line" style={{ height: 60, marginBottom: 12 }} />
          <div className="skeleton skeleton-line" style={{ height: 60, marginBottom: 12 }} />
          <div className="skeleton skeleton-line" style={{ height: 60, width: "80%" }} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="share-page">
        <div className="share-page-inner">
          <div className="empty-state">
            <div className="empty-state-icon">{"\u{1F512}"}</div>
            <h3>Conversation Unavailable</h3>
            <p>{error}</p>
            <a href="/" className="btn btn-primary" style={{ marginTop: 16, display: "inline-block", textDecoration: "none" }}>
              Go to DocMind
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="share-page">
      <div className="share-page-inner">
        <div className="share-page-header">
          <div className="share-brand">
            <span style={{ fontWeight: 800, fontSize: 20 }}>DocMind</span>
            <span style={{ color: "var(--text-secondary)", fontSize: 13, marginLeft: 8 }}>Shared Conversation</span>
          </div>
          <h1>{conversation?.title || "Shared Conversation"}</h1>
          {conversation?.created_at && (
            <p className="share-date">
              {new Date(conversation.created_at).toLocaleDateString([], {
                year: "numeric", month: "long", day: "numeric",
              })}
            </p>
          )}
        </div>

        <div className="share-messages">
          {messages.length === 0 ? (
            <div className="empty-state">
              <p>No messages in this conversation.</p>
            </div>
          ) : (
            messages.map((msg, i) => (
              <div key={i} className={`message message-${msg.role}`}>
                <div className="message-avatar">
                  {msg.role === "user" ? (
                    <span>{"\u{1F464}"}</span>
                  ) : (
                    <span>{"\u{1F916}"}</span>
                  )}
                </div>
                <div className="message-body">
                  <div
                    className="message-bubble"
                    dangerouslySetInnerHTML={{
                      __html: msg.role === "assistant" ? renderMarkdown(msg.content) : msg.content,
                    }}
                  />
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="sources-section">
                      <div className="sources-label">{"\u{1F517}"} Sources</div>
                      {msg.sources.map((s, j) => (
                        <SourceCard key={j} source={s} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="share-footer">
          <a href="/" className="btn btn-secondary" style={{ textDecoration: "none" }}>
            Try DocMind
          </a>
        </div>
      </div>
    </div>
  );
}
