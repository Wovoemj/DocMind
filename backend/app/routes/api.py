"""Flask API 路由

端点：
- POST   /api/documents/upload         上传文档
- GET    /api/documents                文档列表
- DELETE /api/documents/<id>           删除文档
- POST   /api/conversations            创建对话
- GET    /api/conversations            对话列表
- PATCH  /api/conversations/<id>       重命名对话
- DELETE /api/conversations/<id>       删除对话
- GET    /api/conversations/<id>/history  对话历史
- POST   /api/chat                     问答
"""
import os
import uuid
import json
import time
from uuid import uuid4
from flask import Blueprint, request, jsonify, g, Response
from werkzeug.utils import secure_filename

from app.config import Config
from app.services.parser import extract_text, split_text
from app.services.vector_store import EmbeddingEngine, VectorStore
from app.services.rag import ask, Answer
from app.routes.auth import require_auth
from app.models.database import (
    get_db,
    insert_document, list_documents, get_document, delete_document,
    add_chat_message, get_recent_history, get_conversation_history,
    insert_conversation, list_conversations, get_conversation,
    update_conversation, delete_conversation, touch_conversation,
    insert_share, get_share_by_token,
    insert_project, list_projects, get_project, update_project,
    delete_project, delete_project_documents, list_project_documents,
    update_project_doc_count,
)

api = Blueprint("api", __name__)

# ── 全局单例（在 create_app 中初始化注入） ──────────────
_embedding_engine: EmbeddingEngine = None
_vector_store: VectorStore = None


def init_services():
    """初始化 Embedding + VectorStore 单例"""
    global _embedding_engine, _vector_store
    _embedding_engine = EmbeddingEngine()
    _vector_store = VectorStore(_embedding_engine)
    return _embedding_engine, _vector_store


def _get_vector_store() -> VectorStore:
    global _vector_store
    if _vector_store is None:
        init_services()
    return _vector_store


def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in Config.ALLOWED_EXTENSIONS


def _detect_format(filename: str) -> str:
    """从文件名推断格式"""
    if "." not in filename:
        return None
    ext = filename.rsplit(".", 1)[1].lower()
    if ext in Config.ALLOWED_EXTENSIONS:
        return ext
    return None


# ── 文档管理 ──────────────────────────────────────────────

@api.route("/api/documents/upload", methods=["POST"])
@require_auth
def upload_document():
    """上传并解析文档"""
    if "file" not in request.files:
        return jsonify({"error": "未选择文件"}), 400

    file = request.files["file"]
    if file.filename == "" or not allowed_file(file.filename):
        return jsonify({"error": f"不支持的文件类型，仅支持: {', '.join(Config.ALLOWED_EXTENSIONS)}"}), 400

    # 保存文件
    filename = secure_filename(file.filename)
    # 防重名
    unique_name = f"{uuid.uuid4().hex[:8]}_{filename}"
    filepath = os.path.join(Config.UPLOAD_FOLDER, unique_name)
    os.makedirs(Config.UPLOAD_FOLDER, exist_ok=True)
    file.save(filepath)

    try:
        # 解析 + 切分
        text = extract_text(filepath)
        chunks = split_text(text, filename, Config.CHUNK_SIZE, Config.CHUNK_OVERLAP)

        if not chunks:
            return jsonify({"error": "文档内容为空或无法解析"}), 400

        # 建索引
        vs = _get_vector_store()
        vs.add_chunks(chunks)

        # 记录到数据库（带 user_id、format、project_id）
        user = g.current_user
        fmt = _detect_format(filename)
        project_id = request.form.get("project_id", type=int)
        doc_id = insert_document(filename, filepath, len(chunks),
                                 user_id=user["id"], fmt=fmt,
                                 project_id=project_id)

        # 更新项目文档计数
        if project_id:
            update_project_doc_count(project_id)

        return jsonify({
            "id": doc_id,
            "filename": filename,
            "format": fmt,
            "chunk_count": len(chunks),
            "total_indexed": vs.total,
        }), 201

    except Exception as e:
        # 清理失败文件
        if os.path.exists(filepath):
            os.remove(filepath)
        return jsonify({"error": f"文档处理失败: {str(e)}"}), 500


@api.route("/api/documents/upload-folder", methods=["POST"])
@require_auth
def upload_folder():
    """批量上传文件（支持文件夹选择）"""
    files = request.files.getlist("files")
    if not files:
        return jsonify({"error": "未选择文件"}), 400

    user = g.current_user
    vs = _get_vector_store()
    results = []
    errors = []

    for file in files:
        if not file.filename or not allowed_file(file.filename):
            errors.append({"filename": file.filename or "(空)", "error": "不支持的文件类型"})
            continue

        filename = secure_filename(file.filename)
        unique_name = f"{uuid.uuid4().hex[:8]}_{filename}"
        filepath = os.path.join(Config.UPLOAD_FOLDER, unique_name)
        os.makedirs(Config.UPLOAD_FOLDER, exist_ok=True)
        file.save(filepath)

        try:
            text = extract_text(filepath)
            chunks = split_text(text, filename, Config.CHUNK_SIZE, Config.CHUNK_OVERLAP)
            if not chunks:
                errors.append({"filename": filename, "error": "文档内容为空"})
                if os.path.exists(filepath):
                    os.remove(filepath)
                continue

            vs.add_chunks(chunks)
            fmt = _detect_format(filename)
            project_id = request.form.get("project_id", type=int)
            doc_id = insert_document(filename, filepath, len(chunks),
                                     user_id=user["id"], fmt=fmt,
                                     project_id=project_id)
            results.append({
                "id": doc_id,
                "filename": filename,
                "format": fmt,
                "chunk_count": len(chunks),
            })
        except Exception as e:
            errors.append({"filename": filename, "error": str(e)})
            if os.path.exists(filepath):
                os.remove(filepath)

    # 更新项目文档计数
    project_id = request.form.get("project_id", type=int)
    if project_id:
        update_project_doc_count(project_id)

    return jsonify({
        "uploaded": len(results),
        "failed": len(errors),
        "total_indexed": vs.total,
        "results": results,
        "errors": errors,
    }), 201


@api.route("/api/documents", methods=["GET"])
@require_auth
def get_documents():
    """文档列表（仅当前用户的文档）"""
    user = g.current_user
    project_id = request.args.get("project_id", type=int)
    docs = list_documents(user_id=user["id"], project_id=project_id)
    vs = _get_vector_store()
    return jsonify({
        "documents": docs,
        "total_indexed": vs.total,
    })


@api.route("/api/documents/<int:doc_id>", methods=["DELETE"])
@require_auth
def remove_document(doc_id: int):
    """删除文档 + 清理索引"""
    doc = get_document(doc_id)
    if not doc:
        return jsonify({"error": "文档不存在"}), 404

    # 检查权限：只能删除自己的文档
    user = g.current_user
    if doc.get("user_id") and doc["user_id"] != user["id"]:
        return jsonify({"error": "无权删除此文档"}), 403

    # 从向量索引中删除
    vs = _get_vector_store()
    removed = vs.delete_by_source(doc["filename"])

    # 删除文件
    if os.path.exists(doc["filepath"]):
        os.remove(doc["filepath"])

    # 删除数据库记录
    delete_document(doc_id)

    # 更新项目文档计数
    if doc.get("project_id"):
        update_project_doc_count(doc["project_id"])

    return jsonify({
        "message": "删除成功",
        "removed_chunks": removed,
    })


# ── 项目管理 ──────────────────────────────────────────────

@api.route("/api/projects", methods=["POST"])
@require_auth
def create_project():
    """创建项目"""
    data = request.get_json() or {}
    name = data.get("name", "").strip()
    if not name:
        return jsonify({"error": "项目名称不能为空"}), 400
    user = g.current_user
    desc = data.get("description", "").strip()
    proj_id = insert_project(user["id"], name, desc)
    proj = get_project(proj_id)
    return jsonify({"project": proj}), 201


@api.route("/api/projects", methods=["GET"])
@require_auth
def get_projects():
    """获取当前用户的所有项目"""
    user = g.current_user
    projects = list_projects(user["id"])
    return jsonify({"projects": projects})


@api.route("/api/projects/<int:proj_id>", methods=["GET"])
@require_auth
def get_project_detail(proj_id: int):
    """获取项目详情"""
    proj = get_project(proj_id)
    if not proj:
        return jsonify({"error": "项目不存在"}), 404
    user = g.current_user
    if proj["user_id"] != user["id"]:
        return jsonify({"error": "无权查看此项目"}), 403
    docs = list_project_documents(proj_id)
    return jsonify({"project": proj, "documents": docs})


@api.route("/api/projects/<int:proj_id>", methods=["PUT"])
@require_auth
def update_project_info(proj_id: int):
    """编辑项目名称/描述"""
    proj = get_project(proj_id)
    if not proj:
        return jsonify({"error": "项目不存在"}), 404
    user = g.current_user
    if proj["user_id"] != user["id"]:
        return jsonify({"error": "无权编辑此项目"}), 403
    data = request.get_json() or {}
    name = data.get("name")
    desc = data.get("description")
    update_project(proj_id, name=name, description=desc)
    return jsonify({"project": get_project(proj_id)})


@api.route("/api/projects/<int:proj_id>", methods=["DELETE"])
@require_auth
def remove_project(proj_id: int):
    """删除项目 — 级联删除所有文档+向量+物理文件"""
    proj = get_project(proj_id)
    if not proj:
        return jsonify({"error": "项目不存在"}), 404
    user = g.current_user
    if proj["user_id"] != user["id"]:
        return jsonify({"error": "无权删除此项目"}), 403

    # 1. 获取项目下所有文档
    docs = delete_project_documents(proj_id)

    # 2. 删除向量索引 + 物理文件
    vs = _get_vector_store()
    total_removed = 0
    for doc in docs:
        try:
            removed = vs.delete_by_source(doc["filename"])
            total_removed += removed
        except Exception:
            pass
        try:
            if doc.get("filepath") and os.path.exists(doc["filepath"]):
                os.remove(doc["filepath"])
        except Exception:
            pass

    # 3. 删除项目记录
    delete_project(proj_id)

    return jsonify({
        "deleted": True,
        "deleted_documents": len(docs),
        "removed_chunks": total_removed,
    })


# ── 对话管理 ──────────────────────────────────────────────

@api.route("/api/conversations", methods=["POST"])
@require_auth
def create_conversation():
    """创建新对话"""
    data = request.get_json() or {}
    title = data.get("title", "新对话").strip() or "新对话"
    user = g.current_user
    conv_id = insert_conversation(user["id"], title)
    conv = get_conversation(conv_id)
    return jsonify({"conversation": conv}), 201


@api.route("/api/conversations", methods=["GET"])
@require_auth
def get_conversations():
    """获取当前用户的对话列表"""
    user = g.current_user
    convs = list_conversations(user["id"])
    return jsonify({"conversations": convs})


@api.route("/api/conversations/<int:conv_id>", methods=["PATCH"])
@require_auth
def rename_conversation(conv_id: int):
    """重命名对话"""
    conv = get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404

    user = g.current_user
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权修改此对话"}), 403

    data = request.get_json()
    if not data or "title" not in data:
        return jsonify({"error": "缺少 title 参数"}), 400

    title = data["title"].strip()
    if not title:
        return jsonify({"error": "标题不能为空"}), 400

    update_conversation(conv_id, title)
    return jsonify({"message": "更新成功", "conversation": get_conversation(conv_id)})


@api.route("/api/conversations/<int:conv_id>", methods=["DELETE"])
@require_auth
def remove_conversation(conv_id: int):
    """删除对话及其聊天记录"""
    conv = get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404

    user = g.current_user
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权删除此对话"}), 403

    delete_conversation(conv_id)
    return jsonify({"message": "删除成功"})


@api.route("/api/conversations/<int:conv_id>/history", methods=["GET"])
@require_auth
def conversation_history(conv_id: int):
    """获取对话历史"""
    conv = get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404

    user = g.current_user
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权查看此对话"}), 403

    limit = request.args.get("limit", 50, type=int)
    history = get_conversation_history(conv_id, limit=limit)
    # 解析 sources JSON
    for msg in history:
        if msg.get("sources"):
            try:
                msg["sources"] = json.loads(msg["sources"])
            except (json.JSONDecodeError, TypeError):
                pass
    return jsonify({"history": history, "conversation_id": conv_id})


# ── 问答 ──────────────────────────────────────────────

@api.route("/api/chat", methods=["POST"])
@require_auth
def chat():
    """问答接口"""
    data = request.get_json()
    if not data or "question" not in data:
        return jsonify({"error": "缺少 question 参数"}), 400

    question = data["question"].strip()
    conversation_id = data.get("conversation_id")

    if not question:
        return jsonify({"error": "问题不能为空"}), 400

    if not conversation_id:
        return jsonify({"error": "缺少 conversation_id 参数"}), 400

    # 验证对话存在且属于当前用户
    user = g.current_user
    conv = get_conversation(conversation_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权访问此对话"}), 403

    # 获取历史
    history = get_recent_history(conversation_id, limit=Config.MAX_HISTORY_TURNS * 2)

    # RAG 问答
    vs = _get_vector_store()
    answer: Answer = ask(question, vs, history)

    # 保存对话
    add_chat_message(conversation_id, "user", question)
    add_chat_message(conversation_id, "assistant", answer.content,
                     sources=json.dumps(answer.sources) if answer.sources else None)

    # 更新对话时间戳，如果是第一条消息则自动更新标题
    if not history:
        # 第一条消息，用问题的前 30 个字符作为标题
        auto_title = question[:30] + ("..." if len(question) > 30 else "")
        update_conversation(conversation_id, auto_title)
    else:
        touch_conversation(conversation_id)

    return jsonify({
        "answer": answer.content,
        "sources": answer.sources,
        "model": answer.model,
        "conversation_id": conversation_id,
    })


# ── 兼容旧接口（可选，方便过渡） ──────────────────────────

@api.route("/api/chat/history/<session_id>", methods=["GET"])
@require_auth
def chat_history_compat(session_id: str):
    """兼容旧的 session_id 方式获取历史（通过 conversation_id 或 session_id）"""
    try:
        conv_id = int(session_id)
    except (ValueError, TypeError):
        return jsonify({"error": "请使用 conversation_id（数字）"}), 400

    conv = get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404

    user = g.current_user
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权查看此对话"}), 403

    limit = request.args.get("limit", 20, type=int)
    history = get_recent_history(conv_id, limit=limit)
    for msg in history:
        if msg.get("sources"):
            try:
                msg["sources"] = json.loads(msg["sources"])
            except (json.JSONDecodeError, TypeError):
                pass
    return jsonify({"history": history, "session_id": session_id, "conversation_id": conv_id})


# ── SSE 流式问答 ──────────────────────────────────────────────

def _verify_token_manual(token_str):
    """手动验证 JWT token，返回 user dict 或 None"""
    import jwt
    try:
        payload = jwt.decode(token_str, Config.JWT_SECRET_KEY, algorithms=["HS256"])
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None
    from app.models.database import get_user_by_id
    user = get_user_by_id(payload.get("user_id"))
    return user


@api.route("/api/chat/stream", methods=["GET"])
def chat_stream():
    """SSE 流式问答接口（通过 query param 传递 token）"""
    token = request.args.get("token", "")
    question = request.args.get("question", "").strip()
    conversation_id = request.args.get("conversation_id", type=int)

    # 手动认证
    user = _verify_token_manual(token)
    if not user:
        return jsonify({"error": "认证失败"}), 401

    if not question:
        return jsonify({"error": "缺少 question 参数"}), 400

    # Auto-create conversation if not provided
    if not conversation_id:
        conversation_id = insert_conversation(user["id"], "New Conversation")

    # 验证对话存在且属于当前用户
    conv = get_conversation(conversation_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权访问此对话"}), 403

    # 获取历史
    history = get_recent_history(conversation_id, limit=Config.MAX_HISTORY_TURNS * 2)

    # RAG 问答（获取完整回答后逐词流式发送）
    vs = _get_vector_store()
    answer = ask(question, vs, history)

    def generate():
        # 逐词流式发送
        words = answer.content.split(" ")
        for i, word in enumerate(words):
            token_text = word if i == 0 else " " + word
            data = json.dumps({"token": token_text})
            yield f"data: {data}\n\n"
            time.sleep(0.02)

        # 保存到数据库
        add_chat_message(conversation_id, "user", question)
        add_chat_message(conversation_id, "assistant", answer.content,
                         sources=json.dumps(answer.sources) if answer.sources else None)

        # 更新对话时间戳
        if not history:
            auto_title = question[:30] + ("..." if len(question) > 30 else "")
            update_conversation(conversation_id, auto_title)
        else:
            touch_conversation(conversation_id)

        # 发送结束标记
        final_data = json.dumps({
            "sources": answer.sources,
            "model": answer.model,
            "done": True,
            "conversation_id": conversation_id,
        })
        yield f"data: {final_data}\n\n"

    return Response(generate(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ── 导出对话 ──────────────────────────────────────────────

@api.route("/api/conversations/<int:conv_id>/export", methods=["GET"])
@require_auth
def export_conversation(conv_id: int):
    """导出对话为可下载文本文件"""
    conv = get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404

    user = g.current_user
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权导出此对话"}), 403

    history = get_conversation_history(conv_id, limit=1000)

    # 构建文本内容
    lines = []
    lines.append(f"对话标题: {conv['title']}")
    lines.append(f"创建时间: {conv['created_at']}")
    lines.append("=" * 50)
    lines.append("")

    for msg in history:
        role = "User" if msg["role"] == "user" else "Assistant"
        timestamp = msg.get("created_at", "")
        lines.append(f"[{timestamp}] {role}: {msg['content']}")
        lines.append("")

    content = "\n".join(lines)
    filename = f"conversation_{conv_id}.txt"

    return Response(
        content,
        mimetype="text/plain; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ── 分享对话 ──────────────────────────────────────────────

@api.route("/api/conversations/<int:conv_id>/share", methods=["POST"])
@require_auth
def share_conversation(conv_id: int):
    """生成分享链接"""
    conv = get_conversation(conv_id)
    if not conv:
        return jsonify({"error": "对话不存在"}), 404

    user = g.current_user
    if conv["user_id"] != user["id"]:
        return jsonify({"error": "无权分享此对话"}), 403

    share_token = str(uuid4())
    insert_share(share_token, conv_id, user["id"])

    share_url = f"/share/{share_token}"
    return jsonify({
        "share_token": share_token,
        "share_url": share_url,
    }), 201


@api.route("/api/share/<share_token>", methods=["GET"])
def get_shared_conversation(share_token: str):
    """公开访问分享的对话（无需认证）"""
    share = get_share_by_token(share_token)
    if not share:
        return jsonify({"error": "分享链接不存在或已失效"}), 404

    conv = get_conversation(share["conversation_id"])
    if not conv:
        return jsonify({"error": "对话不存在"}), 404

    history = get_conversation_history(share["conversation_id"], limit=1000)

    # 解析 sources JSON
    for msg in history:
        if msg.get("sources"):
            try:
                msg["sources"] = json.loads(msg["sources"])
            except (json.JSONDecodeError, TypeError):
                pass

    return jsonify({
        "conversation": {
            "title": conv["title"],
            "created_at": conv["created_at"],
        },
        "messages": history,
    })


# ── 管理员统计 ──────────────────────────────────────────────

@api.route("/api/admin/stats", methods=["GET"])
@require_auth
def admin_stats():
    """管理员统计信息（仅 user_id=1 可访问）"""
    user = g.current_user
    if user["id"] != 1:
        return jsonify({"error": "无权访问"}), 403

    conn = get_db()
    try:
        total_users = conn.execute("SELECT COUNT(*) as cnt FROM users").fetchone()["cnt"]
        total_conversations = conn.execute("SELECT COUNT(*) as cnt FROM conversations").fetchone()["cnt"]
        total_documents = conn.execute("SELECT COUNT(*) as cnt FROM documents").fetchone()["cnt"]
        total_messages = conn.execute("SELECT COUNT(*) as cnt FROM chat_history").fetchone()["cnt"]

        top_docs_rows = conn.execute(
            "SELECT filename, COUNT(*) as upload_count FROM documents "
            "GROUP BY filename ORDER BY upload_count DESC LIMIT 10"
        ).fetchall()
        top_documents = [{"filename": r["filename"], "upload_count": r["upload_count"]} for r in top_docs_rows]
    finally:
        conn.close()

    return jsonify({
        "total_users": total_users,
        "total_conversations": total_conversations,
        "total_documents": total_documents,
        "total_messages": total_messages,
        "top_documents": top_documents,
    })
