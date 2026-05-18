"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";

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

export default function ChatPage() {
  const searchParams = useSearchParams();
  const conversationId = searchParams.get("conversation");

  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [currentConvoId, setCurrentConvoId] = useState(conversationId);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const abortControllerRef = useRef(null);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, streamingContent, scrollToBottom]);

  useEffect(() => {
    setCurrentConvoId(conversationId);
    if (conversationId) {
      loadHistory(conversationId);
    } else {
      setMessages([]);
    }
  }, [conversationId]);

  // Abort on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const loadHistory = async (convoId) => {
    try {
      const token = localStorage.getItem("docmind_token");
      const resp = await fetch(`/api/chat/history/${convoId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.history) {
        setMessages(data.history.map((h) => ({
          role: h.role,
          content: h.content,
          sources: h.sources || [],
          model: h.model,
        })));
      }
    } catch (e) {
      console.error("Failed to load history:", e);
    }
  };

  // --- STREAMING CHAT ---
  const handleSend = async () => {
    const q = question.trim();
    if (!q || loading) return;

    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setQuestion("");
    setLoading(true);
    setStreamingContent("");

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const token = localStorage.getItem("docmind_token");
      const params = new URLSearchParams({ question: q, token: token || "" });
      if (currentConvoId) params.set("conversation_id", currentConvoId);

      const resp = await fetch(`/api/chat/stream?${params.toString()}`, {
        method: "GET",
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.error || `Stream failed (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullContent = "";
      let sources = [];
      let model = null;
      let newConvoId = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (payload === "[DONE]") continue;

          try {
            const event = JSON.parse(payload);

            // Backend sends: {"token": "..."}, {"sources": [...]}, {"model": "..."}, {"conversation_id": N}, {"error": "..."}, {"done": true, ...}
            if (event.token !== undefined) {
              fullContent += event.token;
              setStreamingContent(fullContent);
            }
            if (event.sources) {
              sources = event.sources;
            }
            if (event.model) {
              model = event.model;
            }
            if (event.conversation_id) {
              newConvoId = event.conversation_id;
            }
            if (event.error) {
              throw new Error(event.error || "Stream error");
            }
            if (event.done) {
              if (event.sources) sources = event.sources;
              if (event.model) model = event.model;
              if (event.conversation_id) newConvoId = event.conversation_id;
            }
          } catch (parseErr) {
            // skip unparseable lines
          }
        }
      }

      if (newConvoId && !currentConvoId) {
        setCurrentConvoId(newConvoId);
      }

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: fullContent,
          sources,
          model,
        },
      ]);
      setStreamingContent("");
    } catch (e) {
      if (e.name === "AbortError") return;
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Sorry, an error occurred: ${e.message}`, sources: [] },
      ]);
      setStreamingContent("");
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCopy = (text) => {
    navigator.clipboard.writeText(text).catch(() => {});
  };

  const handleSuggestion = (text) => {
    setQuestion(text);
    textareaRef.current?.focus();
  };

  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 140) + "px";
    }
  }, [question]);

  return (
    <>
      {messages.length === 0 && !loading ? (
        <div className="welcome-screen">
          <div className="welcome-icon">{"\u{1F916}"}</div>
          <h2>Welcome to DocMind</h2>
          <p>
            Upload documents and ask questions. I&apos;ll find answers from your files
            and cite the sources.
          </p>
          <div className="welcome-suggestions">
            {[
              "What are the key findings?",
              "Summarize the main points",
              "What methodology was used?",
              "List the important conclusions",
            ].map((s, i) => (
              <button key={i} className="welcome-suggestion" onClick={() => handleSuggestion(s)}>
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="chat-area">
          <div className="chat-messages">
            {messages.map((msg, i) => (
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
                    dangerouslySetInnerHTML={{ __html: msg.role === "assistant" ? renderMarkdown(msg.content) : msg.content }}
                  />
                  {msg.role === "assistant" && (
                    <div className="message-actions">
                      <button
                        className="message-action-btn"
                        onClick={() => handleCopy(msg.content)}
                        title="Copy answer"
                      >
                        {"\u{1F4CB}"} Copy
                      </button>
                      {msg.model && (
                        <span className="message-action-btn" style={{ cursor: "default", opacity: 0.5 }}>
                          {msg.model}
                        </span>
                      )}
                    </div>
                  )}
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="sources-section">
                      <div className="sources-label">
                        {"\u{1F517}"} Sources
                      </div>
                      {msg.sources.map((s, j) => (
                        <SourceCard key={j} source={s} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {/* Streaming message */}
            {loading && streamingContent && (
              <div className="message message-assistant">
                <div className="message-avatar"><span>{"\u{1F916}"}</span></div>
                <div className="message-body">
                  <div
                    className="message-bubble"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(streamingContent) }}
                  />
                  <span className="streaming-cursor">{"\u258C"}</span>
                </div>
              </div>
            )}
            {/* Loading indicator (before any tokens arrive) */}
            {loading && !streamingContent && (
              <div className="message message-assistant">
                <div className="message-avatar"><span>{"\u{1F916}"}</span></div>
                <div className="message-body">
                  <div className="typing-indicator">
                    <div className="typing-dots">
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                      <div className="typing-dot" />
                    </div>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>
      )}

      <div className="chat-input-area">
        <div className="chat-input-wrapper">
          <textarea
            ref={textareaRef}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a question about your documents..."
            rows={1}
          />
          <button
            className="send-btn"
            onClick={handleSend}
            disabled={loading || !question.trim()}
            title="Send message"
          >
            {loading ? "\u23F9" : "\u{27A4}"}
          </button>
        </div>
      </div>
    </>
  );
}
