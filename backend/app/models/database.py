"""SQLite 数据层 — 用户 + 对话 + 文档记录 + 对话历史"""
import sqlite3
import os
from datetime import datetime
from app.config import Config


def get_db():
    """获取数据库连接（每次调用新建，用完关）"""
    os.makedirs(os.path.dirname(Config.DATABASE_PATH), exist_ok=True)
    conn = sqlite3.connect(Config.DATABASE_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def _table_has_column(conn, table: str, column: str) -> bool:
    """检查表是否有某列"""
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return any(r["name"] == column for r in rows)


def _table_exists(conn, table: str) -> bool:
    """检查表是否存在"""
    row = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name=?", (table,)
    ).fetchone()
    return row is not None


def init_db():
    """建表（幂等）+ 自动迁移"""
    conn = get_db()

    # ── 新表：users ──
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            created_at    TEXT NOT NULL
        );
    """)

    # ── 新表：conversations ──
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS conversations (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id     INTEGER NOT NULL,
            title       TEXT NOT NULL DEFAULT '新对话',
            created_at  TEXT NOT NULL,
            updated_at  TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        );
        CREATE INDEX IF NOT EXISTS idx_conv_user
            ON conversations(user_id, updated_at);
    """)

    # ── 旧表：documents — 迁移 user_id + format 列 ──
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS documents (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            filename    TEXT NOT NULL,
            filepath    TEXT NOT NULL,
            chunk_count INTEGER DEFAULT 0,
            created_at  TEXT NOT NULL
        );
    """)
    if not _table_has_column(conn, "documents", "user_id"):
        conn.execute("ALTER TABLE documents ADD COLUMN user_id INTEGER")
    if not _table_has_column(conn, "documents", "format"):
        conn.execute("ALTER TABLE documents ADD COLUMN format TEXT")

    # ── 旧表：chat_history — 迁移 conversation_id 列 ──
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS chat_history (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id  TEXT NOT NULL,
            role        TEXT NOT NULL,
            content     TEXT NOT NULL,
            sources     TEXT,
            created_at  TEXT NOT NULL
        );
    """)
    if not _table_has_column(conn, "chat_history", "conversation_id"):
        conn.execute("ALTER TABLE chat_history ADD COLUMN conversation_id INTEGER")

    conn.executescript("""
        CREATE INDEX IF NOT EXISTS idx_chat_session
            ON chat_history(session_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_chat_conversation
            ON chat_history(conversation_id, created_at);
    """)

    # ── 新表：shares ──
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS shares (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            share_token     TEXT UNIQUE NOT NULL,
            conversation_id INTEGER NOT NULL,
            user_id         INTEGER NOT NULL,
            created_at      TEXT NOT NULL,
            FOREIGN KEY (conversation_id) REFERENCES conversations(id),
            FOREIGN KEY (user_id) REFERENCES users(id)
        );
    """)

    # ── 新表：projects ──
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS projects (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id         INTEGER NOT NULL,
            name            TEXT NOT NULL,
            description     TEXT DEFAULT '',
            document_count  INTEGER DEFAULT 0,
            created_at      TEXT NOT NULL,
            updated_at      TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        );
        CREATE INDEX IF NOT EXISTS idx_proj_user
            ON projects(user_id, updated_at);
    """)

    # ── documents 表迁移：添加 project_id 列 ──
    if not _table_has_column(conn, "documents", "project_id"):
        conn.execute("ALTER TABLE documents ADD COLUMN project_id INTEGER")

    conn.commit()
    conn.close()


# ── 用户 CRUD ──────────────────────────────────────────────

def insert_user(username: str, password_hash: str) -> int:
    conn = get_db()
    cur = conn.execute(
        "INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)",
        (username, password_hash, datetime.utcnow().isoformat()),
    )
    conn.commit()
    user_id = cur.lastrowid
    conn.close()
    return user_id


def get_user_by_username(username: str) -> dict | None:
    conn = get_db()
    row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    conn.close()
    return dict(row) if row else None


def get_user_by_id(user_id: int) -> dict | None:
    conn = get_db()
    row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


# ── 对话 CRUD ──────────────────────────────────────────────

def insert_conversation(user_id: int, title: str = "新对话") -> int:
    conn = get_db()
    now = datetime.utcnow().isoformat()
    cur = conn.execute(
        "INSERT INTO conversations (user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
        (user_id, title, now, now),
    )
    conn.commit()
    conv_id = cur.lastrowid
    conn.close()
    return conv_id


def list_conversations(user_id: int) -> list[dict]:
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC",
        (user_id,),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_conversation(conv_id: int) -> dict | None:
    conn = get_db()
    row = conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def update_conversation(conv_id: int, title: str) -> bool:
    conn = get_db()
    cur = conn.execute(
        "UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?",
        (title, datetime.utcnow().isoformat(), conv_id),
    )
    conn.commit()
    updated = cur.rowcount > 0
    conn.close()
    return updated


def delete_conversation(conv_id: int) -> bool:
    conn = get_db()
    # 同时删除该对话下的聊天记录
    conn.execute("DELETE FROM chat_history WHERE conversation_id = ?", (conv_id,))
    cur = conn.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
    conn.commit()
    deleted = cur.rowcount > 0
    conn.close()
    return deleted


def touch_conversation(conv_id: int):
    """更新对话的 updated_at 时间戳"""
    conn = get_db()
    conn.execute(
        "UPDATE conversations SET updated_at = ? WHERE id = ?",
        (datetime.utcnow().isoformat(), conv_id),
    )
    conn.commit()
    conn.close()


# ── 文档 CRUD ──────────────────────────────────────────────

def insert_document(filename: str, filepath: str, chunk_count: int,
                    user_id: int = None, fmt: str = None,
                    project_id: int = None) -> int:
    conn = get_db()
    cur = conn.execute(
        "INSERT INTO documents (filename, filepath, chunk_count, created_at, user_id, format, project_id) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (filename, filepath, chunk_count, datetime.utcnow().isoformat(), user_id, fmt, project_id),
    )
    conn.commit()
    doc_id = cur.lastrowid
    conn.close()
    return doc_id


def list_documents(user_id: int = None, project_id: int = None) -> list[dict]:
    conn = get_db()
    clauses = []
    params = []
    if user_id is not None:
        clauses.append("user_id = ?")
        params.append(user_id)
    if project_id is not None:
        clauses.append("project_id = ?")
        params.append(project_id)
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    rows = conn.execute(
        f"SELECT * FROM documents {where} ORDER BY created_at DESC", params
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_document(doc_id: int) -> dict | None:
    conn = get_db()
    row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def delete_document(doc_id: int) -> bool:
    conn = get_db()
    cur = conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
    conn.commit()
    deleted = cur.rowcount > 0
    conn.close()
    return deleted


# ── 对话历史 ──────────────────────────────────────────────

def add_chat_message(conversation_id: int, role: str, content: str, sources: str = None):
    conn = get_db()
    # session_id kept for backward compat (NOT NULL constraint); set to conversation_id
    conn.execute(
        "INSERT INTO chat_history (session_id, conversation_id, role, content, sources, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (str(conversation_id), conversation_id, role, content, sources, datetime.utcnow().isoformat()),
    )
    conn.commit()
    conn.close()


def get_recent_history(conversation_id: int, limit: int = 6) -> list[dict]:
    """取最近 N 条消息（默认 6 条 = 3 轮问答）"""
    conn = get_db()
    rows = conn.execute(
        "SELECT role, content, sources FROM chat_history "
        "WHERE conversation_id = ? ORDER BY created_at DESC LIMIT ?",
        (conversation_id, limit),
    ).fetchall()
    conn.close()
    return [dict(r) for r in reversed(rows)]  # 按时间正序


def get_conversation_history(conversation_id: int, limit: int = 50) -> list[dict]:
    """获取完整对话历史（用于前端展示）"""
    conn = get_db()
    rows = conn.execute(
        "SELECT role, content, sources, created_at FROM chat_history "
        "WHERE conversation_id = ? ORDER BY created_at ASC LIMIT ?",
        (conversation_id, limit),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


# ── 分享 CRUD ──────────────────────────────────────────────

def insert_share(share_token: str, conversation_id: int, user_id: int) -> int:
    conn = get_db()
    cur = conn.execute(
        "INSERT INTO shares (share_token, conversation_id, user_id, created_at) VALUES (?, ?, ?, ?)",
        (share_token, conversation_id, user_id, datetime.utcnow().isoformat()),
    )
    conn.commit()
    share_id = cur.lastrowid
    conn.close()
    return share_id


def get_share_by_token(share_token: str) -> dict | None:
    conn = get_db()
    row = conn.execute("SELECT * FROM shares WHERE share_token = ?", (share_token,)).fetchone()
    conn.close()
    return dict(row) if row else None


# ── 项目 CRUD ──────────────────────────────────────────────

def insert_project(user_id: int, name: str, description: str = "") -> int:
    conn = get_db()
    now = datetime.utcnow().isoformat()
    cur = conn.execute(
        "INSERT INTO projects (user_id, name, description, document_count, created_at, updated_at) "
        "VALUES (?, ?, ?, 0, ?, ?)",
        (user_id, name, description, now, now),
    )
    conn.commit()
    proj_id = cur.lastrowid
    conn.close()
    return proj_id


def list_projects(user_id: int) -> list[dict]:
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC",
        (user_id,),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_project(project_id: int) -> dict | None:
    conn = get_db()
    row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    conn.close()
    return dict(row) if row else None


def update_project(project_id: int, name: str = None, description: str = None) -> bool:
    conn = get_db()
    fields = []
    params = []
    if name is not None:
        fields.append("name = ?")
        params.append(name)
    if description is not None:
        fields.append("description = ?")
        params.append(description)
    if not fields:
        conn.close()
        return False
    fields.append("updated_at = ?")
    params.append(datetime.utcnow().isoformat())
    params.append(project_id)
    cur = conn.execute(
        f"UPDATE projects SET {', '.join(fields)} WHERE id = ?", params
    )
    conn.commit()
    updated = cur.rowcount > 0
    conn.close()
    return updated


def update_project_doc_count(project_id: int):
    """重新计算项目的文档数量"""
    conn = get_db()
    count = conn.execute(
        "SELECT COUNT(*) FROM documents WHERE project_id = ?", (project_id,)
    ).fetchone()[0]
    conn.execute(
        "UPDATE projects SET document_count = ?, updated_at = ? WHERE id = ?",
        (count, datetime.utcnow().isoformat(), project_id),
    )
    conn.commit()
    conn.close()


def list_project_documents(project_id: int) -> list[dict]:
    """获取项目下所有文档"""
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM documents WHERE project_id = ? ORDER BY created_at DESC",
        (project_id,),
    ).fetchall()
    conn.close()
    return [dict(r) for r in rows]


def delete_project_documents(project_id: int) -> list[dict]:
    """删除项目下所有文档记录，返回被删除的文档列表"""
    conn = get_db()
    rows = conn.execute(
        "SELECT * FROM documents WHERE project_id = ?", (project_id,)
    ).fetchall()
    conn.execute("DELETE FROM documents WHERE project_id = ?", (project_id,))
    conn.commit()
    conn.close()
    return [dict(r) for r in rows]


def delete_project(project_id: int) -> bool:
    conn = get_db()
    cur = conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    conn.commit()
    deleted = cur.rowcount > 0
    conn.close()
    return deleted
