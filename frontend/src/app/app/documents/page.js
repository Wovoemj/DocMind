"use client";

import { useState, useEffect, useCallback, useRef } from "react";

const FORMAT_ICONS = {
  pdf: "\u{1F4D5}",
  docx: "\u{1F4D8}",
  doc: "\u{1F4D8}",
  txt: "\u{1F4C4}",
  md: "\u{1F4DD}",
  markdown: "\u{1F4DD}",
  // 代码文件
  py: "\u{1F40D}", js: "\u{F013B}", jsx: "\u{269B}\u{FE0F}", ts: "\u{1F535}",
  tsx: "\u{1F535}", java: "\u{2615}", go: "\u{1F41F}", rs: "\u{1F525}",
  c: "\u{1F4BB}", cpp: "\u{1F4BB}", h: "\u{1F4BB}", hpp: "\u{1F4BB}",
  cs: "\u{1F4BB}", rb: "\u{1F48E}", php: "\u{1F418}", swift: "\u{1F34E}",
  kt: "\u{1F3B8}", scala: "\u{26A0}\u{FE0F}", sql: "\u{1F5C4}\u{FE0F}",
  json: "\u{1F4CB}", yaml: "\u{1F4CB}", yml: "\u{1F4CB}", toml: "\u{1F4CB}",
  xml: "\u{1F4CB}", html: "\u{1F310}", css: "\u{1F3A8}", scss: "\u{1F3A8}",
  vue: "\u{1F4F1}", svelte: "\u{1F525}", sh: "\u{1F4A1}", bash: "\u{1F4A1}",
};

function getFormatIcon(filename) {
  if (!filename) return "\u{1F4C4}";
  const ext = filename.split(".").pop().toLowerCase();
  return FORMAT_ICONS[ext] || "\u{1F4C4}";
}

function getFormatBadgeClass(filename) {
  if (!filename) return "";
  const ext = filename.split(".").pop().toLowerCase();
  if (ext === "pdf") return "pdf";
  if (ext === "docx" || ext === "doc") return "docx";
  if (ext === "md" || ext === "markdown") return "md";
  // 代码文件统一蓝色标签
  const codeExts = ["py","js","jsx","ts","tsx","java","go","rs","c","cpp","h","hpp","cs","rb","php","swift","kt","scala","lua","sh","bash","zsh","sql","json","yaml","yml","toml","xml","html","css","scss","less","vue","svelte","astro"];
  if (codeExts.includes(ext)) return "code";
  return "txt";
}

function getFormatLabel(filename) {
  if (!filename) return "FILE";
  return filename.split(".").pop().toUpperCase();
}

function formatFileSize(bytes) {
  if (!bytes) return "Unknown";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadFileCount, setUploadFileCount] = useState(0);
  const [dragover, setDragover] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const didDragRef = useRef(false);

  const showToast = useCallback((text, type = "success") => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadDocuments = useCallback(async () => {
    try {
      const token = localStorage.getItem("docmind_token");
      const resp = await fetch("/api/documents", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.status === 401) {
        window.location.href = "/login";
        return;
      }
      const data = await resp.json();
      setDocuments(data.documents || []);
    } catch (e) {
      console.error("Failed to load documents:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    setUploadProgress(0);
    try {
      const token = localStorage.getItem("docmind_token");
      const formData = new FormData();
      formData.append("file", file);

      // Use XMLHttpRequest for upload progress tracking
      const data = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/documents/upload");
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setUploadProgress(Math.round((e.loaded / e.total) * 100));
          }
        };

        xhr.onload = () => {
          try {
            const result = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(result);
            } else if (xhr.status === 401) {
              window.location.href = "/login";
              reject(new Error("Unauthorized"));
            } else {
              reject(new Error(result.error || "Upload failed"));
            }
          } catch {
            reject(new Error("Invalid response"));
          }
        };

        xhr.onerror = () => reject(new Error("Network error"));
        xhr.send(formData);
      });

      showToast(`Uploaded ${data.filename} with ${data.chunk_count} chunks`);
      loadDocuments();
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // --- FOLDER UPLOAD (from <input webkitdirectory>) ---
  const handleFolderUpload = (files) => {
    if (!files || files.length === 0) return;
    const supportedExts = ["pdf","doc","docx","md","markdown","txt","py","js","jsx","ts","tsx","java","go","rs","c","cpp","h","hpp","cs","rb","php","swift","kt","scala","lua","sh","bash","zsh","sql","json","yaml","yml","toml","xml","html","css","scss","less","ini","cfg","conf","env","vue","svelte","astro"];
    const validFiles = Array.from(files).filter((f) => {
      const ext = f.name.split(".").pop()?.toLowerCase();
      return ext && supportedExts.includes(ext);
    });
    if (validFiles.length === 0) {
      showToast("No supported files found in folder (PDF, DOCX, TXT, MD)", "error");
      return;
    }
    handleFolderUploadDirect(validFiles);
  };

  // --- SHARED: upload an array of File objects in one batch ---
  const handleFolderUploadDirect = async (validFiles) => {
    setUploading(true);
    setUploadProgress(0);
    setUploadFileCount(validFiles.length);
    try {
      const token = localStorage.getItem("docmind_token");
      const formData = new FormData();
      validFiles.forEach((f) => formData.append("files", f));

      const data = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/documents/upload-folder");
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);

        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setUploadProgress(Math.round((e.loaded / e.total) * 100));
          }
        };

        xhr.onload = () => {
          try {
            const result = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(result);
            } else if (xhr.status === 401) {
              window.location.href = "/login";
              reject(new Error("Unauthorized"));
            } else {
              reject(new Error(result.error || "Upload failed"));
            }
          } catch {
            reject(new Error("Invalid response"));
          }
        };

        xhr.onerror = () => reject(new Error("Network error"));
        xhr.send(formData);
      });

      const msg = `Uploaded ${data.uploaded} of ${validFiles.length} file(s)`;
      const failMsg = data.failed > 0 ? `, ${data.failed} skipped` : "";
      showToast(msg + failMsg);
      loadDocuments();
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadFileCount(0);
      if (folderInputRef.current) folderInputRef.current.value = "";
    }
  };

  // Skip these directories when recursing
  const SKIP_DIRS = new Set([
    "node_modules", ".next", "venv", ".venv", "env", "__pycache__",
    ".git", ".svn", ".hg", ".idea", ".vscode", "dist", "build",
    ".cache", "coverage", ".pytest_cache", ".mypy_cache", "vendor",
    "target", "bin", "obj", ".gradle", ".terraform",
  ]);

  // Recursively read all files from a FileSystemDirectoryEntry
  const readAllFiles = async (entry) => {
    if (entry.isFile) {
      return new Promise((resolve, reject) => {
        entry.file(resolve, reject);
      }).then((file) => [file]);
    }
    if (entry.isDirectory) {
      if (SKIP_DIRS.has(entry.name)) return [];
      const reader = entry.createReader();
      const entries = await new Promise((resolve, reject) => {
        const allEntries = [];
        const readBatch = () => {
          reader.readEntries((batch) => {
            if (batch.length === 0) {
              resolve(allEntries);
            } else {
              allEntries.push(...batch);
              readBatch();
            }
          }, reject);
        };
        readBatch();
      });
      const nested = await Promise.all(entries.map((e) => readAllFiles(e)));
      return nested.flat();
    }
    return [];
  };

  // --- DRAG-DROP: support both single files and entire folders ---
  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragover(false);
    didDragRef.current = true;
    setTimeout(() => { didDragRef.current = false; }, 300);

    let fileArray = [];

    // Try webkitGetAsEntry for folder support (recursive)
    const items = e.dataTransfer.items;
    if (items && items.length > 0) {
      const entries = [];
      for (let i = 0; i < items.length; i++) {
        const entry = items[i].webkitGetAsEntry?.() || items[i].getAsEntry?.();
        if (entry) entries.push(entry);
      }
      if (entries.length > 0) {
        try {
          const nested = await Promise.all(entries.map((ent) => readAllFiles(ent)));
          fileArray = nested.flat();
        } catch (err) {
          console.warn("webkitGetAsEntry failed, falling back to dataTransfer.files:", err);
        }
      }
    }

    // Fallback: plain files (no folders)
    if (fileArray.length === 0 && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      fileArray = Array.from(e.dataTransfer.files);
    }

    if (fileArray.length === 0) {
      showToast("No supported files found. Try using the Upload Folder button instead.", "error");
      return;
    }

    // Cap at 10000 files per batch to avoid browser/server overload
    const MAX_FILES = 10000;
    if (fileArray.length > MAX_FILES) {
      showToast(`Found ${fileArray.length} files — uploading first ${MAX_FILES}.`, "warning");
      fileArray = fileArray.slice(0, MAX_FILES);
    }

    // Filter supported types
    const supportedExts = ["pdf","doc","docx","md","markdown","txt","py","js","jsx","ts","tsx","java","go","rs","c","cpp","h","hpp","cs","rb","php","swift","kt","scala","lua","sh","bash","zsh","sql","json","yaml","yml","toml","xml","html","css","scss","less","ini","cfg","conf","env","vue","svelte","astro"];
    const validFiles = fileArray.filter((f) => {
      const ext = f.name.split(".").pop()?.toLowerCase();
      return ext && supportedExts.includes(ext);
    });

    if (validFiles.length === 0) {
      showToast("No supported files found in the dropped content.", "error");
      return;
    }

    if (validFiles.length === 1) {
      handleUpload(validFiles[0]);
    } else {
      handleFolderUploadDirect(validFiles);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragover(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragover(false);
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = localStorage.getItem("docmind_token");
      const resp = await fetch(`/api/documents/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) {
        const data = await resp.json();
        throw new Error(data.error || "Delete failed");
      }
      showToast(`Deleted ${deleteTarget.filename}`);
      setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (e) {
      showToast(e.message, "error");
    } finally {
      setDeleting(false);
    }
  };

  const totalChunks = documents.reduce((sum, d) => sum + (d.chunk_count || 0), 0);

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleDateString([], {
      year: "numeric", month: "short", day: "numeric",
    });
  };

  return (
    <div className="docs-page">
      <div className="docs-page-inner">
        <div className="docs-header">
          <h1>Documents</h1>
        </div>

        <div className="docs-stats">
          <div className="docs-stat">
            <div className="docs-stat-value">{documents.length}</div>
            <div className="docs-stat-label">Total Documents</div>
          </div>
          <div className="docs-stat">
            <div className="docs-stat-value">{totalChunks}</div>
            <div className="docs-stat-label">Indexed Chunks</div>
          </div>
        </div>

        <div
          className={`upload-zone ${dragover ? "dragover upload-drag-active" : ""}`}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => { if (!uploading && !didDragRef.current) fileInputRef.current?.click(); }}
        >
          <div className="upload-zone-icon">{uploading ? "\u{23F3}" : "\u{2B06}\u{FE0F}"}</div>
          <h3>{uploading ? `Uploading ${uploadFileCount} files... ${uploadProgress}%` : "Drop files or folders here"}</h3>
          <p>Supports PDF, DOCX, Markdown, TXT, and code files (Python, JS, TS, Java, Go, Rust, C/C++, etc). Drag a folder to upload recursively.</p>
          {uploading && (
            <div className="upload-progress-bar">
              <div
                className="upload-progress-fill"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.md,.markdown,.txt,.py,.js,.jsx,.ts,.tsx,.java,.go,.rs,.c,.cpp,.h,.hpp,.cs,.rb,.php,.swift,.kt,.scala,.lua,.sh,.bash,.zsh,.sql,.json,.yaml,.yml,.toml,.xml,.html,.css,.scss,.less,.ini,.cfg,.conf,.env,.vue,.svelte,.astro"
            onChange={(e) => handleUpload(e.target.files?.[0])}
            style={{ display: "none" }}
          />
          <input
            ref={folderInputRef}
            type="file"
            webkitdirectory=""
            directory=""
            multiple
            onChange={(e) => handleFolderUpload(e.target.files)}
            style={{ display: "none" }}
          />
          <div style={{ display: "flex", gap: 12, marginTop: 12, justifyContent: "center" }}>
            <button
              className="btn btn-secondary btn-sm"
              onClick={(e) => { e.stopPropagation(); !uploading && folderInputRef.current?.click(); }}
              disabled={uploading}
            >
              {"\\u{1F4C2}"} Upload Folder / Codebase
            </button>
          </div>
        </div>

        {loading ? (
          <div>
            {[1, 2, 3].map((i) => (
              <div key={i} style={{ display: "flex", gap: 16, marginBottom: 16, alignItems: "center" }}>
                <div className="skeleton" style={{ width: 36, height: 36, borderRadius: 8 }} />
                <div className="skeleton skeleton-line" style={{ flex: 1, height: 16 }} />
                <div className="skeleton" style={{ width: 60, height: 16, borderRadius: 6 }} />
              </div>
            ))}
          </div>
        ) : documents.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">{"\u{1F4C1}"}</div>
            <h3>No documents yet</h3>
            <p>Upload your first document to get started with AI-powered Q&A.</p>
          </div>
        ) : (
          <table className="docs-table">
            <thead>
              <tr>
                <th>Document</th>
                <th>Format</th>
                <th>Chunks</th>
                <th>Uploaded</th>
                <th style={{ width: 60 }}></th>
              </tr>
            </thead>
            <tbody>
              {documents.map((doc) => (
                <tr
                  key={doc.id}
                  style={{ cursor: "pointer" }}
                  onClick={() => setPreviewDoc(doc)}
                >
                  <td>
                    <div className="doc-name-cell">
                      <span className="doc-format-icon">{getFormatIcon(doc.filename)}</span>
                      {doc.filename}
                    </div>
                  </td>
                  <td>
                    <span className={`doc-format-badge ${getFormatBadgeClass(doc.filename)}`}>
                      {getFormatLabel(doc.filename)}
                    </span>
                  </td>
                  <td>{doc.chunk_count || 0}</td>
                  <td style={{ color: "var(--text-secondary)", fontSize: 13 }}>{formatDate(doc.created_at)}</td>
                  <td>
                    <button
                      className="btn btn-ghost btn-sm btn-icon"
                      onClick={(e) => { e.stopPropagation(); setDeleteTarget(doc); }}
                      title="Delete document"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {"\u{1F5D1}\u{FE0F}"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Document Preview Panel */}
      {previewDoc && (
        <div className="preview-overlay" onClick={() => setPreviewDoc(null)}>
          <div className="preview-panel" onClick={(e) => e.stopPropagation()}>
            <div className="preview-header">
              <h3>{"\u{1F4C4}"} Document Details</h3>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setPreviewDoc(null)}
                title="Close preview"
              >
                {"\u2715"}
              </button>
            </div>
            <div className="preview-body">
              <div className="preview-field">
                <span className="preview-label">Filename</span>
                <span className="preview-value">{previewDoc.filename}</span>
              </div>
              <div className="preview-field">
                <span className="preview-label">Format</span>
                <span className="preview-value">
                  <span className={`doc-format-badge ${getFormatBadgeClass(previewDoc.filename)}`}>
                    {getFormatLabel(previewDoc.filename)}
                  </span>
                </span>
              </div>
              <div className="preview-field">
                <span className="preview-label">Upload Date</span>
                <span className="preview-value">{formatDate(previewDoc.created_at)}</span>
              </div>
              <div className="preview-field">
                <span className="preview-label">Chunks Indexed</span>
                <span className="preview-value">{previewDoc.chunk_count || 0}</span>
              </div>
              <div className="preview-field">
                <span className="preview-label">File Size</span>
                <span className="preview-value">{formatFileSize(previewDoc.file_size)}</span>
              </div>
              {previewDoc.content_type && (
                <div className="preview-field">
                  <span className="preview-label">Content Type</span>
                  <span className="preview-value">{previewDoc.content_type}</span>
                </div>
              )}
            </div>
            <div className="preview-actions">
              <button
                className="btn btn-danger btn-sm"
                onClick={() => { setDeleteTarget(previewDoc); setPreviewDoc(null); }}
              >
                {"\u{1F5D1}\u{FE0F}"} Delete Document
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="modal-overlay" onClick={() => !deleting && setDeleteTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Delete Document</h3>
            <p>
              Are you sure you want to delete <strong>{deleteTarget.filename}</strong>?
              This will remove all {deleteTarget.chunk_count || 0} indexed chunks and cannot be undone.
            </p>
            <div className="modal-actions">
              <button className="btn btn-secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                Cancel
              </button>
              <button className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast-container" style={{ position: "fixed", top: 20, right: 20 }}>
          <div className={`toast toast-${toast.type}`}>
            <span className="toast-icon">{toast.type === "success" ? "✓" : toast.type === "warning" ? "⚠" : "✗"}</span>
            <span className="toast-text">{toast.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}
