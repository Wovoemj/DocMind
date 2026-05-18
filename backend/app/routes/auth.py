"""Flask 认证路由 + require_auth 装饰器

端点：
- POST /api/auth/register   注册
- POST /api/auth/login      登录
- GET  /api/auth/me          当前用户信息
"""
import functools
import datetime
import jwt
from flask import Blueprint, request, jsonify, g
from werkzeug.security import generate_password_hash, check_password_hash

from app.config import Config
from app.models.database import (
    insert_user, get_user_by_username, get_user_by_id,
)

auth = Blueprint("auth", __name__)


# ── 认证装饰器 ──────────────────────────────────────────────

def require_auth(f):
    """JWT 认证装饰器，保护需要登录的路由"""
    @functools.wraps(f)
    def decorated(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "缺少认证信息"}), 401

        token = auth_header[7:]  # 去掉 "Bearer "
        try:
            payload = jwt.decode(token, Config.JWT_SECRET_KEY, algorithms=["HS256"])
        except jwt.ExpiredSignatureError:
            return jsonify({"error": "登录已过期，请重新登录"}), 401
        except jwt.InvalidTokenError:
            return jsonify({"error": "无效的认证令牌"}), 401

        user = get_user_by_id(payload.get("user_id"))
        if not user:
            return jsonify({"error": "用户不存在"}), 401

        g.current_user = user
        return f(*args, **kwargs)
    return decorated


def _generate_token(user_id: int) -> str:
    """生成 JWT token"""
    payload = {
        "user_id": user_id,
        "exp": datetime.datetime.utcnow() + datetime.timedelta(hours=Config.JWT_EXPIRATION_HOURS),
        "iat": datetime.datetime.utcnow(),
    }
    return jwt.encode(payload, Config.JWT_SECRET_KEY, algorithm="HS256")


# ── 路由 ──────────────────────────────────────────────

@auth.route("/api/auth/register", methods=["POST"])
def register():
    """用户注册"""
    data = request.get_json()
    if not data or "username" not in data or "password" not in data:
        return jsonify({"error": "缺少 username 或 password"}), 400

    username = data["username"].strip()
    password = data["password"]

    if not username or not password:
        return jsonify({"error": "用户名和密码不能为空"}), 400

    if len(username) < 2 or len(username) > 50:
        return jsonify({"error": "用户名长度应为 2-50 个字符"}), 400

    if len(password) < 6:
        return jsonify({"error": "密码长度至少 6 个字符"}), 400

    # 检查用户名是否已存在
    existing = get_user_by_username(username)
    if existing:
        return jsonify({"error": "用户名已存在"}), 409

    # 创建用户
    password_hash = generate_password_hash(password)
    user_id = insert_user(username, password_hash)

    token = _generate_token(user_id)

    return jsonify({
        "message": "注册成功",
        "token": token,
        "user": {
            "id": user_id,
            "username": username,
        },
    }), 201


@auth.route("/api/auth/login", methods=["POST"])
def login():
    """用户登录"""
    data = request.get_json()
    if not data or "username" not in data or "password" not in data:
        return jsonify({"error": "缺少 username 或 password"}), 400

    username = data["username"].strip()
    password = data["password"]

    user = get_user_by_username(username)
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "用户名或密码错误"}), 401

    token = _generate_token(user["id"])

    return jsonify({
        "message": "登录成功",
        "token": token,
        "user": {
            "id": user["id"],
            "username": user["username"],
        },
    })


@auth.route("/api/auth/me", methods=["GET"])
@require_auth
def me():
    """获取当前用户信息"""
    user = g.current_user
    return jsonify({
        "user": {
            "id": user["id"],
            "username": user["username"],
            "created_at": user["created_at"],
        },
    })
