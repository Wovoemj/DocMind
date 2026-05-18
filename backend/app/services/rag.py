"""RAG 问答链

职责：
1. 接收用户问题 + 会话历史
2. 检索相关 chunk
3. 拼接 Prompt（含历史 + 检索结果）
4. 调用 LLM 生成回答
5. 返回答案 + 引用来源
"""
import json
import httpx
from dataclasses import dataclass

from app.config import Config
from app.services.vector_store import VectorStore
from app.services.parser import Chunk


@dataclass
class Answer:
    """问答结果"""
    content: str              # 回答文本
    sources: list[dict]       # 引用来源 [{source, content, score}]
    model: str                # 使用的模型名


# ── Prompt 模板 ──────────────────────────────────────────

SYSTEM_PROMPT = """你是 DocMind 文档问答助手。你的任务是根据用户上传的文档内容回答问题。

规则：
1. 基于提供的文档片段综合回答，不要编造信息
2. 如果文档中没有相关信息，明确告知用户
3. 回答时引用具体来源，在回答末尾用 [来源: 文件名] 标注
4. 保持回答简洁、准确、有条理
5. 如果是中文文档，用中文回答；英文文档用英文回答
6. 对于宏观问题（如"用了什么架构"、"技术栈"等），综合多个文件的信息回答，列出所有相关的技术点
7. 如果检索到的内容来自多个不同文件，尝试归纳总结，而不是只回答单个文件的内容"""


def _build_context_prompt(chunks: list[tuple[Chunk, float]], history: list[dict]) -> str:
    """拼装用户消息：历史对话 + 检索结果 + 当前问题"""

    parts = []

    # 检索到的文档片段
    parts.append("=== 以下是检索到的相关文档片段 ===\n")
    for i, (chunk, score) in enumerate(chunks, 1):
        parts.append(f"[片段 {i}] 来源: {chunk.source} (相关度: {score:.3f})")
        parts.append(chunk.content)
        parts.append("")

    return "\n".join(parts)


# ── LLM 调用 ──────────────────────────────────────────────

def _call_llm(system: str, messages: list[dict]) -> str:
    """调用 LLM API（兼容 OpenAI Chat Completions 格式）"""

    base = Config.LLM_BASE_URL.rstrip("/")
    url = f"{base}/chat/completions"

    headers = {
        "Authorization": f"Bearer {Config.LLM_API_KEY}",
        "Content-Type": "application/json",
    }

    payload = {
        "model": Config.LLM_MODEL,
        "messages": [{"role": "system", "content": system}] + messages,
        "temperature": Config.LLM_TEMPERATURE,
        "max_tokens": Config.LLM_MAX_TOKENS,
    }

    resp = httpx.post(url, json=payload, headers=headers, timeout=60)
    resp.raise_for_status()
    data = resp.json()
    return data["choices"][0]["message"]["content"]


# ── 主入口 ──────────────────────────────────────────────

def ask(question: str, vector_store: VectorStore,
        history: list[dict] = None) -> Answer:
    """
    RAG 问答主流程：
    1. 检索相关 chunk
    2. 拼接 prompt
    3. 调 LLM
    4. 返回答案 + 来源
    """
    if history is None:
        history = []

    # 1. 语义检索
    results = vector_store.search(question, top_k=Config.TOP_K)

    if not results:
        return Answer(
            content="暂无文档内容可检索。请先上传文档。",
            sources=[],
            model=Config.LLM_MODEL,
        )

    # 2. 构建消息列表（含历史）
    messages = []

    # 历史对话（最近 N 轮）
    for msg in history[-Config.MAX_HISTORY_TURNS * 2:]:
        messages.append({
            "role": msg["role"],
            "content": msg["content"],
        })

    # 当前问题 + 检索上下文
    context = _build_context_prompt(results, history)
    user_message = f"{context}\n=== 用户问题 ===\n{question}"

    messages.append({"role": "user", "content": user_message})

    # 3. 调用 LLM
    answer_text = _call_llm(SYSTEM_PROMPT, messages)

    # 4. 整理来源
    sources = [
        {
            "source": chunk.source,
            "content": chunk.content[:200] + ("..." if len(chunk.content) > 200 else ""),
            "chunk_index": chunk.chunk_index,
            "score": round(score, 3),
        }
        for chunk, score in results
    ]

    return Answer(
        content=answer_text,
        sources=sources,
        model=Config.LLM_MODEL,
    )
