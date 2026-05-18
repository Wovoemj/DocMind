"""Embedding + FAISS 向量索引管理

职责：
1. 加载 Embedding 模型（本地 bge-small-zh 或 硅基流动 API）
2. 构建 / 更新 / 查询 FAISS 索引
3. 持久化索引到磁盘
"""
import os
import json
import pickle
import numpy as np
from app.config import Config
from app.services.parser import Chunk


class EmbeddingEngine:
    """Embedding 引擎 —— 优先硅基流动 API，回退到本地模型"""

    def __init__(self):
        self._model = None
        self._mode = Config.EMBEDDING_MODE  # "local" 或 "siliconflow"
        self._dim = Config.EMBEDDING_DIM
        self._initialized = False

    def _ensure_initialized(self):
        """延迟初始化，首次调用时执行"""
        if self._initialized:
            return

        print(f"[Embedding] 初始化模式: {self._mode}")

        if self._mode == "siliconflow":
            if not Config.SILICONFLOW_API_KEY:
                print("[Embedding] 警告: 未配置 SILICONFLOW_API_KEY，回退到本地模式")
                self._mode = "local"
            else:
                print(f"[Embedding] 使用硅基流动 API: {Config.SILICONFLOW_EMBEDDING_MODEL}")
                self._initialized = True
                return

        # 本地模式
        if self._mode == "local":
            try:
                from sentence_transformers import SentenceTransformer
                model_name = Config.LOCAL_EMBEDDING_MODEL
                print(f"[Embedding] 加载本地模型: {model_name}")
                self._model = SentenceTransformer(model_name)
                self._dim = self._model.get_sentence_embedding_dimension()
                print(f"[Embedding] 本地模型加载完成，维度: {self._dim}")
                self._initialized = True
            except ImportError:
                print("[Embedding] 错误: 未安装 sentence-transformers，请运行: pip install sentence-transformers")
                raise RuntimeError("请安装 sentence-transformers 或配置硅基流动 API")
            except Exception as e:
                print(f"[Embedding] 本地模型加载失败: {e}")
                raise

    def embed(self, texts: list[str]) -> np.ndarray:
        """批量 embedding，返回 (N, dim) 的 numpy 数组"""
        self._ensure_initialized()

        if self._mode == "siliconflow":
            return self._embed_via_siliconflow(texts)
        else:
            # 本地模型
            return self._model.encode(texts, normalize_embeddings=True)

    def embed_query(self, query: str) -> np.ndarray:
        """单条查询 embedding"""
        vec = self.embed([query])
        return vec[0]

    def _embed_via_siliconflow(self, texts: list[str]) -> np.ndarray:
        """调用硅基流动 Embedding API（兼容 OpenAI 格式）"""
        import httpx

        url = f"{Config.SILICONFLOW_BASE_URL.rstrip('/')}/embeddings"
        headers = {
            "Authorization": f"Bearer {Config.SILICONFLOW_API_KEY}",
            "Content-Type": "application/json",
        }

        all_vecs = []
        batch_size = 16  # API 通常限制每批数量

        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            payload = {
                "model": Config.SILICONFLOW_EMBEDDING_MODEL,
                "input": batch,
                "encoding_format": "float",
            }

            try:
                resp = httpx.post(url, json=payload, headers=headers, timeout=30)
                resp.raise_for_status()
                data = resp.json()

                # 按 index 排序（API 返回时可能乱序）
                sorted_data = sorted(data["data"], key=lambda x: x["index"])
                for item in sorted_data:
                    all_vecs.append(item["embedding"])

                print(f"[Embedding] 硅基流动 API 调用成功: {len(batch)} 条")
            except httpx.HTTPStatusError as e:
                print(f"[Embedding] 硅基流动 API 错误: {e.response.status_code} - {e.response.text}")
                raise
            except Exception as e:
                print(f"[Embedding] 硅基流动 API 调用失败: {e}")
                raise

        arr = np.array(all_vecs, dtype=np.float32)
        # L2 归一化（余弦相似度 = 归一化后的内积）
        norms = np.linalg.norm(arr, axis=1, keepdims=True)
        normalized = arr / norms

        # 更新维度
        if self._dim != normalized.shape[1]:
            self._dim = normalized.shape[1]
            print(f"[Embedding] 更新向量维度: {self._dim}")

        return normalized

    @property
    def dim(self) -> int:
        """向量维度"""
        self._ensure_initialized()
        return self._dim

    @property
    def mode(self) -> str:
        """当前使用的模式"""
        return self._mode


class VectorStore:
    """FAISS 向量索引管理"""

    def __init__(self, embedding_engine: EmbeddingEngine):
        self._engine = embedding_engine
        self._index = None
        self._texts: list[str] = []
        self._metadatas: list[dict] = []
        self._ids: list[str] = []
        self._dim = embedding_engine.dim

        # 尝试加载已有索引
        self._load()

    def _ensure_index(self):
        """确保 FAISS 索引已创建"""
        if self._index is None:
            import faiss
            self._index = faiss.IndexFlatIP(self._dim)  # 内积索引（已归一化 = 余弦相似度）
            print(f"[VectorStore] 创建新索引，维度: {self._dim}")

    def add_chunks(self, chunks: list[Chunk]):
        """添加文本块到索引"""
        if not chunks:
            return

        texts = [c.content for c in chunks]
        metadatas = [{"source": c.source, "chunk_index": c.chunk_index} for c in chunks]
        ids = [f"{c.source}_{c.chunk_index}" for c in chunks]

        # 计算 embedding
        embeddings = self._engine.embed(texts)

        # 添加到 FAISS
        self._ensure_index()
        self._index.add(embeddings)

        # 保存原文和元数据
        self._texts.extend(texts)
        self._metadatas.extend(metadatas)
        self._ids.extend(ids)

        print(f"[VectorStore] 添加 {len(chunks)} 个块，当前总量: {len(self._texts)}")

        # 持久化
        self._save()

    def search(self, query: str, top_k: int = None) -> list[tuple[Chunk, float]]:
        """语义检索，返回 (Chunk, 相似度分数) 的列表"""
        if top_k is None:
            top_k = Config.TOP_K

        if self._index is None or self._index.ntotal == 0:
            print("[VectorStore] 警告: 索引为空")
            return []

        # 问题向量化
        query_vec = self._engine.embed_query(query)
        query_vec = query_vec.reshape(1, -1).astype('float32')

        # FAISS 检索
        k = min(top_k, self._index.ntotal)
        scores, indices = self._index.search(query_vec, k)

        results = []
        for score, idx in zip(scores[0], indices[0]):
            if idx < 0 or idx >= len(self._texts):
                continue
            chunk = Chunk(
                content=self._texts[idx],
                source=self._metadatas[idx]["source"],
                chunk_index=self._metadatas[idx]["chunk_index"],
            )
            results.append((chunk, float(score)))

        print(f"[VectorStore] 检索 '{query[:50]}...'，返回 {len(results)} 个结果")
        return results

    def delete_by_source(self, source: str):
        """删除指定来源的所有块"""
        if not self._texts:
            return

        # 找到要保留的索引
        keep_indices = [i for i, m in enumerate(self._metadatas) if m["source"] != source]
        delete_count = len(self._texts) - len(keep_indices)

        if delete_count == 0:
            return

        # 重建索引
        if keep_indices:
            kept_texts = [self._texts[i] for i in keep_indices]
            kept_metas = [self._metadatas[i] for i in keep_indices]
            kept_ids = [self._ids[i] for i in keep_indices]

            # 重新计算 embedding 并构建新索引
            embeddings = self._engine.embed(kept_texts)

            import faiss
            self._index = faiss.IndexFlatIP(self._dim)
            self._index.add(embeddings)

            self._texts = kept_texts
            self._metadatas = kept_metas
            self._ids = kept_ids
        else:
            # 全部删除
            self._index = None
            self._texts = []
            self._metadatas = []
            self._ids = []

        print(f"[VectorStore] 删除来源 '{source}' 的 {delete_count} 个块，剩余: {len(self._texts)}")
        self._save()

    @property
    def total(self) -> int:
        """当前索引中的总块数"""
        return len(self._texts)

    def _save(self):
        """持久化到磁盘"""
        os.makedirs(Config.VECTOR_STORE_PATH, exist_ok=True)

        # 保存 FAISS 索引
        if self._index is not None:
            import faiss
            faiss.write_index(self._index, os.path.join(Config.VECTOR_STORE_PATH, "index.faiss"))

        # 保存元数据
        meta = {
            "texts": self._texts,
            "metadatas": self._metadatas,
            "ids": self._ids,
            "dim": self._dim,
        }
        with open(os.path.join(Config.VECTOR_STORE_PATH, "meta.pkl"), "wb") as f:
            pickle.dump(meta, f)

    def _load(self):
        """从磁盘加载"""
        index_path = os.path.join(Config.VECTOR_STORE_PATH, "index.faiss")
        meta_path = os.path.join(Config.VECTOR_STORE_PATH, "meta.pkl")

        if not os.path.exists(index_path) or not os.path.exists(meta_path):
            print("[VectorStore] 未找到已有索引，将创建新索引")
            return

        try:
            import faiss
            self._index = faiss.read_index(index_path)

            with open(meta_path, "rb") as f:
                meta = pickle.load(f)

            self._texts = meta["texts"]
            self._metadatas = meta["metadatas"]
            self._ids = meta["ids"]
            self._dim = meta.get("dim", self._dim)

            print(f"[VectorStore] 加载已有索引: {len(self._texts)} 个块")
        except Exception as e:
            print(f"[VectorStore] 加载索引失败: {e}")
            self._index = None
            self._texts = []
            self._metadatas = []
            self._ids = []
