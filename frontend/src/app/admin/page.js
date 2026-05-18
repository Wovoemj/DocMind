"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { apiGet } from "@/lib/api";

export default function AdminPage() {
  const router = useRouter();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem("docmind_token");
    if (!token) {
      router.replace("/login");
      return;
    }

    const fetchStats = async () => {
      try {
        const data = await apiGet("/admin/stats");
        setStats(data);
      } catch (e) {
        if (e.message === "Session expired") return;
        setError(e.message || "Access denied");
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [router]);

  if (loading) {
    return (
      <div className="admin-page">
        <div className="admin-page-inner">
          <h1 style={{ marginBottom: 24 }}>Admin Dashboard</h1>
          <div className="admin-grid">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="admin-card">
                <div className="skeleton skeleton-line" style={{ width: "60%", height: 16, marginBottom: 12 }} />
                <div className="skeleton skeleton-line" style={{ width: "40%", height: 32 }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="admin-page">
        <div className="admin-page-inner">
          <div className="empty-state">
            <div className="empty-state-icon">{"\u{1F6AB}"}</div>
            <h3>Access Denied</h3>
            <p>{error}</p>
            <button className="btn btn-primary" onClick={() => router.push("/app")} style={{ marginTop: 16 }}>
              Back to App
            </button>
          </div>
        </div>
      </div>
    );
  }

  const statCards = [
    { label: "Total Users", value: stats?.total_users ?? 0, icon: "\u{1F465}" },
    { label: "Total Conversations", value: stats?.total_conversations ?? 0, icon: "\u{1F4AC}" },
    { label: "Total Documents", value: stats?.total_documents ?? 0, icon: "\u{1F4C4}" },
    { label: "Total Messages", value: stats?.total_messages ?? 0, icon: "\u{1F4E8}" },
  ];

  const topDocuments = stats?.top_documents || [];
  const maxChunks = topDocuments.length > 0
    ? Math.max(...topDocuments.map((d) => d.chunk_count || 0), 1)
    : 1;

  return (
    <div className="admin-page">
      <div className="admin-page-inner">
        <h1 style={{ marginBottom: 8 }}>Admin Dashboard</h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 14, marginBottom: 24 }}>
          System overview and statistics
        </p>

        <div className="admin-grid">
          {statCards.map((card, i) => (
            <div key={i} className="admin-card">
              <div className="admin-card-icon">{card.icon}</div>
              <div className="admin-card-label">{card.label}</div>
              <div className="admin-stat-number">{card.value.toLocaleString()}</div>
            </div>
          ))}
        </div>

        {topDocuments.length > 0 && (
          <div className="admin-section">
            <h2>Top Documents by Chunks</h2>
            <div className="admin-chart">
              {topDocuments.map((doc, i) => (
                <div key={i} className="admin-chart-row">
                  <div className="admin-chart-label" title={doc.filename}>
                    {doc.filename?.length > 30
                      ? doc.filename.substring(0, 27) + "..."
                      : doc.filename || "Unknown"}
                  </div>
                  <div className="admin-chart-bar-track">
                    <div
                      className="admin-chart-bar-fill"
                      style={{
                        width: `${Math.max(((doc.chunk_count || 0) / maxChunks) * 100, 2)}%`,
                      }}
                    />
                  </div>
                  <div className="admin-chart-value">{doc.chunk_count || 0}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
