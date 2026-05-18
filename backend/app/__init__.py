"""DocMind Flask 应用工厂"""
import os
from flask import Flask
from flask_cors import CORS

from app.config import config_map
from app.models.database import init_db


def create_app(env: str = None) -> Flask:
    if env is None:
        env = os.getenv("DOCMIND_ENV", "development")

    app = Flask(__name__)
    app.config.from_object(config_map[env])

    # CORS（开发时前后端分离）
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    # 初始化数据库
    init_db()

    # 注册认证路由
    from app.routes.auth import auth
    app.register_blueprint(auth)

    # 注册 API 路由
    from app.routes.api import api, init_services
    app.register_blueprint(api)

    # 初始化 AI 服务（懒加载，首次请求时触发）
    with app.app_context():
        try:
            init_services()
        except Exception as e:
            print(f"[Warning] 服务初始化延迟: {e}")

    # 健康检查
    @app.route("/health")
    def health():
        return {"status": "ok", "service": "DocMind"}

    return app
