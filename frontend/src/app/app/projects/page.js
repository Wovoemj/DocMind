"use client";

import { useState, useEffect, useCallback, useRef } from "react";

export default function ProjectsPage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);

  // Project detail view
  const [activeProject, setActiveProject] = useState(null);
  const [projectDocs, setProjectDocs] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Delete
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Upload
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadFileCount, setUploadFileCount] = useState(0);
  const [dragover, setDragover] = useState(false);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const didDragRef = useRef(false);

  // Toast
  const [toasts, setToasts] = useState([]);
  const showToast = useCallback((text, type = "success") => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, text, type }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3000);
  }, []);

  const token = () => localStorage.getItem("docmind_token");
  const authHeaders = () => ({ Authorization: `Bearer ${token()}` });

  const loadProjects = useCallback(async () => {
    try {
      const resp = await fetch("/api/projects", { headers: authHeaders() });
      if (!resp.ok) {
        console.error("loadProjects failed:", resp.status);
        setProjects([]);
        return;
      }
      const data = await resp.json();
      setProjects(data.projects || []);
    } catch (e) {
      console.error("loadProjects error:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadProjects(); }, [loadProjects]);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const resp = await fetch("/api/projects", {
        method: "POST",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName.trim(), description: newDesc.trim() }),
      });
      if (!resp.ok) throw new Error("Create failed");
      const data = await resp.json();
      setProjects((prev) => [data.project, ...prev]);
      setShowCreate(false);
      setNewName("");
      setNewDesc("");
      showToast(`Project "${data.project.name}" created`);
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteProject = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const resp = await fetch(`/api/projects/${deleteTarget.id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!resp.ok) throw new Error("Delete failed");
      const data = await resp.json();
      setProjects((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      if (activeProject?.id === deleteTarget.id) {
        setActiveProject(null);
        setProjectDocs([]);
      }
      showToast(`Deleted "${deleteTarget.name}" and ${data.deleted_documents} files`);
      setDeleteTarget(null);
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setDeleting(false);
    }
  };

  const openProject = async (proj) => {
    setActiveProject(proj);
    setDetailLoading(true);
    try {
      const resp = await fetch(`/api/projects/${proj.id}`, { headers: authHeaders() });
      if (!resp.ok) {
        console.error("openProject fetch failed:", resp.status);
        setProjectDocs([]);
        return;
      }
      const data = await resp.json();
      setProjectDocs(data.documents || []);
    } catch (e) {
      console.error("openProject error:", e);
      setProjectDocs([]);
    } finally {
      setDetailLoading(false);
    }
  };

  // Upload files to active project
  const uploadFiles = async (fileArray) => {
    if (!fileArray.length || !activeProject) return;
    const exts = new Set([
      "pdf", "md", "markdown", "txt", "docx",
      "py", "js", "jsx", "ts", "tsx", "java", "go", "rs", "c", "cpp", "h", "hpp",
      "cs", "rb", "php", "swift", "kt", "scala", "lua", "sh", "bash", "zsh",
      "sql", "json", "yaml", "yml", "toml", "xml", "html", "css", "scss", "less",
      "ini", "cfg", "conf", "env", "dockerfile", "makefile", "cmake",
      "vue", "svelte", "astro",
    ]);
    const validFiles = fileArray.filter((f) => {
      const ext = f.name.split(".").pop().toLowerCase();
      return exts.has(ext);
    });
    if (!validFiles.length) {
      showToast("No supported files found", "error");
      return;
    }
    if (validFiles.length > 10000) {
      showToast(`Found ${fileArray.length} files — uploading first 10000.`, "warning");
    }
    const toUpload = validFiles.slice(0, 10000);

    setUploading(true);
    setUploadFileCount(toUpload.length);
    setUploadProgress(0);

    const formData = new FormData();
    formData.append("project_id", activeProject.id);
    toUpload.forEach((f) => formData.append("files", f));

    try {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/documents/upload-folder");
      xhr.setRequestHeader("Authorization", `Bearer ${token()}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setUploadProgress(Math.round((e.loaded / e.total) * 100));
      };
      const result = await new Promise((resolve, reject) => {
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText));
          else reject(new Error(`Upload failed (${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error("Network error"));
        xhr.send(formData);
      });
      showToast(`Uploaded ${result.uploaded} of ${toUpload.length} file(s)`);
      await openProject(activeProject); // Refresh
    } catch (e) {
      console.error("Upload error:", e);
      showToast(e.message, "error");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setDragover(false);
    didDragRef.current = true;
    setTimeout(() => { didDragRef.current = false; }, 300);

    const SKIP_DIRS = new Set([
      "node_modules", ".next", "venv", ".venv", "env", "__pycache__", ".git", ".svn", ".hg",
      ".idea", ".vscode", "dist", "build", ".cache", "coverage", ".pytest_cache", ".mypy_cache",
      "vendor", "target", "bin", "obj", ".gradle", ".terraform",
    ]);

    const readAllFiles = async (entry, path = "") => {
      if (entry.isFile) {
        return new Promise((resolve) => entry.file((file) => {
          file._relativePath = path + file.name;
          resolve([file]);
        }));
      }
      if (entry.isDirectory) {
        if (SKIP_DIRS.has(entry.name)) return [];
        const reader = entry.createReader();
        const entries = await new Promise((resolve) => {
          const all = [];
          const readBatch = () => {
            reader.readEntries((batch) => {
              if (batch.length === 0) resolve(all);
              else { all.push(...batch); readBatch(); }
            });
          };
          readBatch();
        });
        const nested = await Promise.all(entries.map((e) => readAllFiles(e, path + entry.name + "/")));
        return nested.flat();
      }
      return [];
    };

    let fileArray = [];
    if (e.dataTransfer.items) {
      const entries = [];
      for (let i = 0; i < e.dataTransfer.items.length; i++) {
        const item = e.dataTransfer.items[i];
        if (item.webkitGetAsEntry) entries.push(item.webkitGetAsEntry());
      }
      const nested = await Promise.all(entries.map((entry) => readAllFiles(entry)));
      fileArray = nested.flat();
    } else {
      fileArray = Array.from(e.dataTransfer.files);
    }

    uploadFiles(fileArray);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    const d = new Date(dateStr);
    return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return "—";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  };

  const getFormatIcon = (filename) => {
    if (!filename) return "\u{1F4C4}";
    const ext = filename.split(".").pop().toLowerCase();
    if (ext === "pdf") return "\u{1F4D5}";
    if (ext === "docx" || ext === "doc") return "\u{1F4D8}";
    if (ext === "md") return "\u{1F4DD}";
    if (["py", "js", "ts", "java", "go", "rs", "c", "cpp", "rb", "php", "swift", "kt"].includes(ext)) return "\u{1F4BB}";
    return "\u{1F4C4}";
  };

  // ── Project Detail View ──
  if (activeProject) {
    return (
      <div className="docs-page">
        <div className="docs-page-inner">
          <div className="docs-header">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button className="btn btn-ghost btn-sm" onClick={() => { setActiveProject(null); setProjectDocs([]); }}>
                {"\u2190"} Back
              </button>
              <h1>{"\u{1F4E6}"} {activeProject.name}</h1>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => folderInputRef.current?.click()}
                disabled={uploading}
              >
                {uploading ? `Uploading... ${uploadProgress}%` : "\u{1F4C2} Upload Folder"}
              </button>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => setDeleteTarget(activeProject)}
              >
                {"\u{1F5D1}\u{FE0F}"} Delete Project
              </button>
            </div>
          </div>

          {activeProject.description && (
            <p style={{ color: "var(--text-secondary)", marginBottom: 16, fontSize: 14 }}>
              {activeProject.description}
            </p>
          )}

          {/* Upload zone */}
          <div
            className={`upload-zone ${dragover ? "dragover upload-drag-active" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDragover(true); }}
            onDragLeave={() => setDragover(false)}
            onDrop={handleDrop}
            onClick={() => { if (!uploading && !didDragRef.current) folderInputRef.current?.click(); }}
            style={{ marginBottom: 24 }}
          >
            <div className="upload-zone-icon">{uploading ? "\u{23F3}" : "\u{2B06}\u{FE0F}"}</div>
            <h3>{uploading ? `Uploading ${uploadFileCount} files... ${uploadProgress}%` : "Drop files or folders here"}</h3>
            <p>All supported formats (PDF, DOCX, TXT, MD, code files...)</p>
            {uploading && (
              <div className="upload-progress-bar">
                <div className="upload-progress-fill" style={{ width: `${uploadProgress}%` }} />
              </div>
            )}
            <input
              ref={folderInputRef}
              type="file"
              multiple
              webkitdirectory=""
              style={{ display: "none" }}
              onChange={(e) => uploadFiles(Array.from(e.target.files || []))}
            />
          </div>

          {/* Documents table */}
          <div className="docs-stats">
            <div className="docs-stat">
              <span className="docs-stat-value">{projectDocs.length}</span>
              <span className="docs-stat-label">Documents</span>
            </div>
            <div className="docs-stat">
              <span className="docs-stat-value">{projectDocs.reduce((s, d) => s + (d.chunk_count || 0), 0)}</span>
              <span className="docs-stat-label">Chunks Indexed</span>
            </div>
          </div>

          {detailLoading ? (
            <div style={{ padding: 20, textAlign: "center", color: "var(--text-secondary)" }}>Loading...</div>
          ) : projectDocs.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">{"\u{1F4C1}"}</div>
              <h3>No documents in this project</h3>
              <p>Upload files using the drop zone above.</p>
            </div>
          ) : (
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Format</th>
                  <th>Chunks</th>
                  <th>Size</th>
                  <th>Uploaded</th>
                </tr>
              </thead>
              <tbody>
                {projectDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td>
                      <div className="doc-name-cell">
                        <span className="doc-format-icon">{getFormatIcon(doc.filename)}</span>
                        {doc.filename}
                      </div>
                    </td>
                    <td>
                      <span className="doc-format-badge">{doc.filename.split(".").pop()?.toUpperCase()}</span>
                    </td>
                    <td>{doc.chunk_count || 0}</td>
                    <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>{formatFileSize(doc.file_size)}</td>
                    <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>{formatDate(doc.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Delete confirmation modal */}
          {deleteTarget && (
            <div className="modal-overlay" onClick={() => !deleting && setDeleteTarget(null)}>
              <div className="modal" onClick={(e) => e.stopPropagation()}>
                <h3>Delete Project</h3>
                <p>
                  Are you sure you want to delete <strong>{deleteTarget.name}</strong>?
                  This will permanently remove all {deleteTarget.document_count || 0} documents and their vector indexes.
                </p>
                <div className="modal-actions">
                  <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</button>
                  <button className="btn btn-danger" onClick={handleDeleteProject} disabled={deleting}>
                    {deleting ? "Deleting..." : "Delete Everything"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Toast */}
          <div className="toast-container">
            {toasts.map((t) => (
              <div key={t.id} className={`toast toast-${t.type}`}>
                {t.type === "warning" ? "\u26A0" : t.type === "error" ? "\u2717" : "\u2713"} {t.text}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Projects List View ──
  return (
    <div className="docs-page">
      <div className="docs-page-inner">
        <div className="docs-header">
          <h1>{"\u{1F4E6}"} Projects</h1>
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>
            + New Project
          </button>
        </div>

        <p style={{ color: "var(--text-secondary)", marginBottom: 24, fontSize: 14 }}>
          Organize your documents into projects. Each project is an independent knowledge base.
        </p>

        {/* Create project modal */}
        {showCreate && (
          <div className="modal-overlay" onClick={() => setShowCreate(false)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h3>Create New Project</h3>
              <div className="form-group">
                <label>Project Name *</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Travel Assistant, DocMind Backend..."
                  autoFocus
                  onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                />
              </div>
              <div className="form-group">
                <label>Description (optional)</label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="What is this project about?"
                  rows={3}
                  style={{ resize: "vertical" }}
                />
              </div>
              <div className="modal-actions">
                <button className="btn btn-secondary" onClick={() => setShowCreate(false)}>Cancel</button>
                <button className="btn btn-primary" onClick={handleCreate} disabled={creating || !newName.trim()}>
                  {creating ? "Creating..." : "Create Project"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Projects grid */}
        {loading ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 16 }}>
            {[1, 2, 3].map((i) => (
              <div key={i} className="admin-card">
                <div className="skeleton skeleton-line" style={{ height: 20, width: "60%", marginBottom: 12 }} />
                <div className="skeleton skeleton-line" style={{ height: 14, width: "90%", marginBottom: 8 }} />
                <div className="skeleton skeleton-line" style={{ height: 14, width: "40%" }} />
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">{"\u{1F4E6}"}</div>
            <h3>No projects yet</h3>
            <p>Create your first project to organize documents into separate knowledge bases.</p>
            <button className="btn btn-primary" onClick={() => setShowCreate(true)} style={{ marginTop: 16 }}>
              + Create Project
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
            {projects.map((proj) => (
              <div
                key={proj.id}
                className="admin-card"
                style={{ cursor: "pointer", position: "relative" }}
                onClick={() => openProject(proj)}
              >
                <button
                  className="btn btn-ghost btn-sm btn-icon"
                  style={{ position: "absolute", top: 12, right: 12, color: "var(--text-muted)" }}
                  onClick={(e) => { e.stopPropagation(); setDeleteTarget(proj); }}
                  title="Delete project"
                >
                  {"\u{1F5D1}\u{FE0F}"}
                </button>
                <div className="admin-card-icon">{"\u{1F4E6}"}</div>
                <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>{proj.name}</h3>
                {proj.description && (
                  <p style={{ color: "var(--text-secondary)", fontSize: 13, marginBottom: 8, lineHeight: 1.4 }}>
                    {proj.description.length > 80 ? proj.description.slice(0, 80) + "..." : proj.description}
                  </p>
                )}
                <div style={{ display: "flex", gap: 16, fontSize: 12, color: "var(--text-muted)" }}>
                  <span>{"\u{1F4C4}"} {proj.document_count || 0} docs</span>
                  <span>{"\u{1F4C5}"} {formatDate(proj.created_at)}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Delete confirmation modal (list view) */}
        {deleteTarget && (
          <div className="modal-overlay" onClick={() => !deleting && setDeleteTarget(null)}>
            <div className="modal" onClick={(e) => e.stopPropagation()}>
              <h3>Delete Project</h3>
              <p>
                Are you sure you want to delete <strong>{deleteTarget.name}</strong>?
                This will permanently remove all {deleteTarget.document_count || 0} documents and their vector indexes.
              </p>
              <div className="modal-actions">
                <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</button>
                <button className="btn btn-danger" onClick={handleDeleteProject} disabled={deleting}>
                  {deleting ? "Deleting..." : "Delete Everything"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Toast */}
        <div className="toast-container">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.type}`}>
              {t.type === "warning" ? "\u26A0" : t.type === "error" ? "\u2717" : "\u2713"} {t.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
