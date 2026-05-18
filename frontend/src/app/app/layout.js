"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { apiPatch } from "@/lib/api";

export default function AppLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [activeConvo, setActiveConvo] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  // Rename state
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");

  // Share modal state
  const [shareModal, setShareModal] = useState(null);
  const [shareLoading, setShareLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("docmind_token");
    const saved = localStorage.getItem("docmind_user");
    if (!token) {
      router.replace("/login");
      return;
    }
    if (saved) {
      try { setUser(JSON.parse(saved)); } catch {}
    }
    setLoading(false);
  }, [router]);

  const loadConversations = useCallback(async () => {
    try {
      const token = localStorage.getItem("docmind_token");
      const resp = await fetch("/api/conversations", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        localStorage.removeItem("docmind_token");
        localStorage.removeItem("docmind_user");
        router.replace("/login");
        return;
      }
      const data = await resp.json();
      setConversations(data.conversations || []);
    } catch (e) {
      console.error("Failed to load conversations:", e);
    }
  }, [router]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  const handleNewChat = () => {
    setActiveConvo(null);
    router.push("/app");
    setSidebarOpen(false);
  };

  const handleSelectConvo = (id) => {
    if (editingId === id) return;
    setActiveConvo(id);
    router.push(`/app?conversation=${id}`);
    setSidebarOpen(false);
  };

  const handleDeleteConvo = async (e, id) => {
    e.stopPropagation();
    try {
      const token = localStorage.getItem("docmind_token");
      await fetch(`/api/conversations/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvo === id) {
        setActiveConvo(null);
        router.push("/app");
      }
    } catch (e) {
      console.error("Failed to delete conversation:", e);
    }
  };

  // --- CONVERSATION RENAME ---
  const startRename = (e, convo) => {
    e.stopPropagation();
    setEditingId(convo.id);
    setEditTitle(convo.title || "");
  };

  const commitRename = async () => {
    if (!editingId) return;
    const newTitle = editTitle.trim();
    if (newTitle) {
      try {
        await apiPatch(`/conversations/${editingId}`, { title: newTitle });
        setConversations((prev) =>
          prev.map((c) => (c.id === editingId ? { ...c, title: newTitle } : c))
        );
      } catch (e) {
        console.error("Failed to rename conversation:", e);
      }
    }
    setEditingId(null);
    setEditTitle("");
  };

  const handleRenameKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitRename();
    }
    if (e.key === "Escape") {
      setEditingId(null);
      setEditTitle("");
    }
  };

  // --- CONVERSATION EXPORT ---
  const handleExport = async (e, id) => {
    e.stopPropagation();
    try {
      const token = localStorage.getItem("docmind_token");
      const resp = await fetch(`/api/conversations/${id}/export?format=txt`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) throw new Error("Export failed");
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `conversation-${id}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error("Failed to export conversation:", e);
    }
  };

  // --- SHARE ---
  const handleShare = async (e, id) => {
    e.stopPropagation();
    setShareLoading(true);
    setShareModal({ id, url: null });
    setCopied(false);
    try {
      const token = localStorage.getItem("docmind_token");
      const resp = await fetch(`/api/conversations/${id}/share`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) throw new Error("Share failed");
      const data = await resp.json();
      const shareUrl = data.share_url || `${window.location.origin}/share/${data.share_token}`;
      setShareModal({ id, url: shareUrl });
    } catch (e) {
      console.error("Failed to share conversation:", e);
      setShareModal(null);
    } finally {
      setShareLoading(false);
    }
  };

  const handleCopyShare = async () => {
    if (shareModal?.url) {
      try {
        await navigator.clipboard.writeText(shareModal.url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {}
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("docmind_token");
    localStorage.removeItem("docmind_user");
    router.replace("/login");
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now - d;
    if (diff < 86400000) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    if (diff < 604800000) {
      return d.toLocaleDateString([], { weekday: "short" });
    }
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  };

  const getInitial = (name) => {
    return name ? name.charAt(0).toUpperCase() : "U";
  };

  if (loading) {
    return (
      <div className="app-shell">
        <div className="sidebar" style={{ padding: 20 }}>
          <div className="skeleton skeleton-line" style={{ width: "60%", height: 20, marginBottom: 20 }} />
          <div className="skeleton skeleton-line" style={{ height: 40, marginBottom: 10 }} />
          <div className="skeleton skeleton-line" style={{ height: 32, marginBottom: 6 }} />
          <div className="skeleton skeleton-line" style={{ height: 32, marginBottom: 6 }} />
          <div className="skeleton skeleton-line" style={{ height: 32, width: "80%" }} />
        </div>
        <div className="main-content" />
      </div>
    );
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div className="sidebar-overlay open" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="sidebar-brand-logo">DocMind</span>
          </div>
          <div className="sidebar-user">
            <div className="sidebar-avatar">{getInitial(user?.username)}</div>
            <span className="sidebar-user-name">{user?.username || "User"}</span>
          </div>
          <button className="new-chat-btn" onClick={handleNewChat}>
            <span>+</span> New Chat
          </button>
        </div>

        <div className="sidebar-conversations">
          <div className="sidebar-section-label">Conversations</div>
          {conversations.length === 0 ? (
            <div style={{ padding: "12px 8px", fontSize: 13, color: "var(--text-secondary)", opacity: 0.6 }}>
              No conversations yet
            </div>
          ) : (
            conversations.map((convo) => (
              <div
                key={convo.id}
                className={`conversation-item ${activeConvo === convo.id ? "active" : ""}`}
                onClick={() => handleSelectConvo(convo.id)}
              >
                <span className="conversation-item-icon">{"\u{1F4AC}"}</span>
                <div className="conversation-item-info">
                  {editingId === convo.id ? (
                    <input
                      className="rename-input"
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={handleRenameKeyDown}
                      onClick={(e) => e.stopPropagation()}
                      autoFocus
                    />
                  ) : (
                    <div
                      className="conversation-item-title"
                      onClick={(e) => startRename(e, convo)}
                      title="Click to rename"
                      style={{ cursor: "text" }}
                    >
                      {convo.title || "New Conversation"}
                    </div>
                  )}
                  <div className="conversation-item-date">{formatDate(convo.updated_at)}</div>
                </div>
                <div className="conversation-item-actions" style={{ display: "flex", gap: 2, opacity: 0, transition: "opacity 0.2s" }}>
                  <button
                    className="conversation-item-delete"
                    onClick={(e) => handleExport(e, convo.id)}
                    title="Export conversation"
                  >
                    {"\u2B07"}
                  </button>
                  <button
                    className="conversation-item-delete"
                    onClick={(e) => handleShare(e, convo.id)}
                    title="Share conversation"
                  >
                    {"\u{1F517}"}
                  </button>
                  <button
                    className="conversation-item-delete"
                    onClick={(e) => handleDeleteConvo(e, convo.id)}
                    title="Delete conversation"
                  >
                    {"\u2715"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="sidebar-footer">
          <Link
            href="/app/documents"
            className={`sidebar-nav-item ${pathname === "/app/documents" ? "active" : ""}`}
            onClick={() => setSidebarOpen(false)}
          >
            <span className="sidebar-nav-icon">{"\u{1F4C1}"}</span>
            Documents
          </Link>
          <Link
            href="/app/projects"
            className={`sidebar-nav-item ${pathname.startsWith("/app/projects") ? "active" : ""}`}
            onClick={() => setSidebarOpen(false)}
          >
            <span className="sidebar-nav-icon">{"\u{1F4E6}"}</span>
            Projects
          </Link>
          {user?.is_admin && (
            <Link
              href="/admin"
              className={`sidebar-nav-item ${pathname === "/admin" ? "active" : ""}`}
              onClick={() => setSidebarOpen(false)}
            >
              <span className="sidebar-nav-icon">{"\u2699"}</span>
              Admin
            </Link>
          )}
          <button className="sidebar-nav-item sidebar-logout" onClick={handleLogout}>
            <span className="sidebar-nav-icon">{"\u{1F6AA}"}</span>
            Sign Out
          </button>
        </div>
      </aside>

      <div className="main-content">
        <div className="mobile-header">
          <button className="hamburger" onClick={() => setSidebarOpen(true)}>
            {"\u2630"}
          </button>
          <span style={{ fontWeight: 700, fontSize: 16 }}>DocMind</span>
        </div>
        {children}
      </div>

      {/* Share Modal */}
      {shareModal && (
        <div className="share-modal-overlay" onClick={() => setShareModal(null)}>
          <div className="share-modal" onClick={(e) => e.stopPropagation()}>
            <h3>{"\u{1F517}"} Share Conversation</h3>
            {shareLoading ? (
              <div style={{ padding: "20px 0", textAlign: "center", color: "var(--text-secondary)" }}>
                Generating share link...
              </div>
            ) : shareModal.url ? (
              <>
                <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 12 }}>
                  Anyone with this link can view this conversation.
                </p>
                <div className="share-url-row">
                  <input
                    type="text"
                    className="share-url-input"
                    value={shareModal.url}
                    readOnly
                    onClick={(e) => e.target.select()}
                  />
                  <button className="btn btn-primary btn-sm" onClick={handleCopyShare}>
                    {copied ? "\u2713 Copied" : "\u{1F4CB} Copy"}
                  </button>
                </div>
              </>
            ) : null}
            <div className="modal-actions" style={{ marginTop: 16 }}>
              <button className="btn btn-secondary btn-sm" onClick={() => setShareModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
