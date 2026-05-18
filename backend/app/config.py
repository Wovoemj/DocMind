"""DocMind 配置中心"""
import os
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load_dotenv(os.path.join(BASE_DIR, ".env"))


class Config:
    # Flask
    SECRET_KEY = os.getenv("DOCMIND_SECRET_KEY", "docmind-dev-key")
    MAX_CONTENT_LENGTH = 20 * 1024 * 1024  # 20MB

    # JWT
    JWT_SECRET_KEY = os.getenv("DOCMIND_JWT_SECRET_KEY", "docmind-jwt-secret-key-change-in-production")
    JWT_EXPIRATION_HOURS = int(os.getenv("DOCMIND_JWT_EXPIRATION_HOURS", "72"))

    # 文件存储
    UPLOAD_FOLDER = os.path.join(BASE_DIR, "uploads")
    ALLOWED_EXTENSIONS = {
        # 文档
        "pdf", "md", "markdown", "txt", "docx",
        # 代码 / 配置
        "py", "js", "jsx", "ts", "tsx", "java", "go", "rs", "c", "cpp", "h", "hpp",
        "cs", "rb", "php", "swift", "kt", "scala", "lua", "sh", "bash", "zsh",
        "sql", "json", "yaml", "yml", "toml", "xml", "html", "css", "scss", "less",
        "ini", "cfg", "conf", "env", "dockerfile", "makefile", "cmake",
        "vue", "svelte", "astro",
    }

    # SQLite
    DATABASE_PATH = os.path.join(BASE_DIR, "data", "docmind.db")

    # FAISS
    VECTOR_STORE_PATH = os.path.join(BASE_DIR, "vector_store")
    EMBEDDING_MODEL = os.getenv("DOCMIND_EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5")
    EMBEDDING_DIM = 1024  # bge-m3 输出维度（bge-small-zh 为 512）

    # 文本切分
    CHUNK_SIZE = 500       # 每个 chunk 目标字符数
    CHUNK_OVERLAP = 50     # chunk 重叠字符数

    # 检索
    TOP_K = 10  # 检索 top-k 片段（增加到10个，覆盖更多文件）

    # LLM
    LLM_PROVIDER = os.getenv("DOCMIND_LLM_PROVIDER", "mimo")  # zhipu / moonshot / mimo / openai
    LLM_API_KEY = os.getenv("DOCMIND_LLM_API_KEY", "")
    LLM_MODEL = os.getenv("DOCMIND_LLM_MODEL", "mimo-v2.5-pro")
    LLM_BASE_URL = os.getenv("DOCMIND_LLM_BASE_URL", "https://token-plan-cn.xiaomimimo.com/v1")
    LLM_TEMPERATURE = 0.3
    LLM_MAX_TOKENS = 1024

    # Embedding 配置
    # 可选: "local" (本地模型) 或 "siliconflow" (硅基流动 API)
    EMBEDDING_MODE = os.getenv("DOCMIND_EMBEDDING_MODE", "siliconflow")
    # 本地模型配置
    LOCAL_EMBEDDING_MODEL = os.getenv("DOCMIND_LOCAL_EMBEDDING_MODEL", "BAAI/bge-small-zh-v1.5")
    # 硅基流动 API 配置（免费支持 bge-m3）
    SILICONFLOW_API_KEY = os.getenv("DOCMIND_SILICONFLOW_API_KEY", "")
    SILICONFLOW_EMBEDDING_MODEL = os.getenv("DOCMIND_SILICONFLOW_EMBEDDING_MODEL", "BAAI/bge-m3")
    SILICONFLOW_BASE_URL = os.getenv("DOCMIND_SILICONFLOW_BASE_URL", "https://api.siliconflow.cn/v1")

    # 多轮对话
    MAX_HISTORY_TURNS = 3  # 保留最近 N 轮


class DevelopmentConfig(Config):
    DEBUG = True


class ProductionConfig(Config):
    DEBUG = False


config_map = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
}
