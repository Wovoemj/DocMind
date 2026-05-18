"use client";

import { useState, useEffect, useCallback } from "react";

export default function AdminPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadStats = useCallback(async () => {
    try {
      const token = localStorage.getItem("docmind_token");
      const resp = await fetch("/api/admin/stats", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        window.location.href = "/login";
        return;
      }
      if (resp.status === 403) {
        setError("Access denied. Admin only.");
        return;
      }
      const data = await resp.json();
      setStats(data);
    } catch (e) {
      setError("Failed to load stats");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  if (loading) {
    return (
      <div className="admin-page">
        <div className="admin-page-inner">
          <h1>{"\u{1F4CA}"} Admin Dashboard</h1>
          <p style={{ color: "var(--text-secondary)" }}>Loading...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="admin-page">
        <div className="admin-page-inner">
          <h1>{"\u{1F4CA}"} Admin Dashboard</h1>
          <div className="empty-state">
            <div className="empty-state-icon">{"\u{1F512}"}</div>
            <h3>{error}</h3>
          </div>
        </div>
      </div>
    );
  }

  const maxDocCount = stats?.top_documents?.reduce((m, d) => Math.max(m, d.upload_count), 1) || 1;

  return (
    <div className="admin-page">
      <div className="admin-page-inner">
        <h1>{"\u{1F4CA}"} Admin Dashboard</h1>

        <div className="admin-grid">
          <div className="admin-card">
            <div className="admin-card-icon">{"\u{1F465}"}</div>
            <div className="admin-card-label">Total Users</div>
            <div className="admin-stat-number">{stats?.total_users || 0}</div>
          </div>
          <div className="admin-card">
            <div className="admin-card-icon">{"\u{1F4C4}"}</div>
            <div className="admin-card-label">Total Documents</div>
            <div className="admin-stat-number">{stats?.total_documents || 0}</div>
          </div>
          <div className="admin-card">
            <div className="admin-card-icon">{"\u{1F4AC}"}</div>
            <div className="admin-card-label">Total Conversations</div>
            <div className="admin-stat-number">{stats?.total_conversations || 0}</div>
          </div>
          <div className="admin-card">
            <div className="admin-card-icon">{"\u{1F9E9}"}</div>
            <div className="admin-card-label">Indexed Chunks</div>
            <div className="admin-stat-number">{stats?.total_chunks || 0}</div>
          </div>
        </div>

        {stats?.top_documents && stats.top_documents.length > 0 && (
          <div className="admin-section">
            <h2>Top Documents</h2>
            <div className="admin-chart">
              {stats.top_documents.map((doc, i) => (
                <div key={i} className="admin-chart-row">
                  <div className="admin-chart-label" title={doc.filename}>
                    {doc.filename}
                  </div>
                  <div className="admin-chart-bar-track">
                    <div
                      className="admin-chart-bar-fill"
                      style={{ width: `${(doc.upload_count / maxDocCount) * 100}%` }}
                    />
                  </div>
                  <div className="admin-chart-value">{doc.upload_count}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {stats?.recent_activity && stats.recent_activity.length > 0 && (
          <div className="admin-section">
            <h2>Recent Activity</h2>
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Detail</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {stats.recent_activity.map((act, i) => (
                  <tr key={i}>
                    <td>{act.action}</td>
                    <td>{act.detail}</td>
                    <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>{act.time}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
