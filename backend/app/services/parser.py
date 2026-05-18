"""文档解析 + 文本切分

职责：
1. 根据文件类型提取纯文本
2. 按段落 / 固定长度切分为 chunks
3. 每个 chunk 保留来源元信息（文件名 + 段落序号）
"""
import os
import re
from dataclasses import dataclass, field


@dataclass
class Chunk:
    """一个文本片段"""
    content: str
    source: str          # 来源文件名
    chunk_index: int     # 在文档中的序号
    metadata: dict = field(default_factory=dict)


# ── 文件解析 ──────────────────────────────────────────────

def extract_text(filepath: str) -> str:
    """根据扩展名分派解析器"""
    ext = os.path.splitext(filepath)[1].lower()
    if ext == ".pdf":
        return _extract_pdf(filepath)
    elif ext in (".md", ".markdown"):
        return _extract_markdown(filepath)
    elif ext == ".txt":
        return _extract_txt(filepath)
    elif ext == ".docx":
        return _extract_docx(filepath)
    else:
        # 代码 / 配置文件 → 当纯文本读取
        return _extract_txt(filepath)


def _extract_pdf(filepath: str) -> str:
    """用 PyMuPDF 提取 PDF 文本"""
    try:
        import fitz  # PyMuPDF
    except ImportError:
        raise RuntimeError("需要安装 PyMuPDF: pip install PyMuPDF")

    doc = fitz.open(filepath)
    pages = []
    for page in doc:
        pages.append(page.get_text())
    doc.close()
    return "\n\n".join(pages)


def _extract_markdown(filepath: str) -> str:
    """读取 Markdown 原文（保留格式标记，LLM 能理解）"""
    with open(filepath, "r", encoding="utf-8") as f:
        return f.read()


def _extract_txt(filepath: str) -> str:
    """读取纯文本文件，UTF-8 失败则用 latin-1 兜底"""
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            return f.read()
    except UnicodeDecodeError:
        with open(filepath, "r", encoding="latin-1") as f:
            return f.read()


def _extract_docx(filepath: str) -> str:
    """用 python-docx 提取 Word 文本"""
    from docx import Document
    doc = Document(filepath)
    paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
    return "\n\n".join(paragraphs)


# ── 文本切分 ──────────────────────────────────────────────

def split_text(text: str, filename: str,
               chunk_size: int = 500, chunk_overlap: int = 50) -> list[Chunk]:
    """
    切分策略：
    1. 先按段落分（双换行）
    2. 长段落再按 chunk_size 二次切
    3. 每个 chunk 保留来源信息
    """
    # 清理多余空白
    text = re.sub(r"\n{3,}", "\n\n", text.strip())

    # 第一轮：按段落切
    paragraphs = re.split(r"\n\n+", text)

    chunks: list[Chunk] = []
    buffer = ""
    chunk_index = 0

    for para in paragraphs:
        para = para.strip()
        if not para:
            continue

        # 段落足够短，尝试合并到 buffer
        if len(buffer) + len(para) + 1 <= chunk_size:
            buffer = f"{buffer}\n{para}".strip() if buffer else para
        else:
            # buffer 已满，先存
            if buffer:
                chunks.append(Chunk(
                    content=buffer,
                    source=filename,
                    chunk_index=chunk_index,
                ))
                chunk_index += 1

            # 段落本身太长，需要二次切
            if len(para) > chunk_size:
                sub_chunks = _hard_split(para, chunk_size, chunk_overlap)
                for sc in sub_chunks:
                    chunks.append(Chunk(
                        content=sc,
                        source=filename,
                        chunk_index=chunk_index,
                    ))
                    chunk_index += 1
                buffer = ""
            else:
                buffer = para

    # 最后一截
    if buffer:
        chunks.append(Chunk(
            content=buffer,
            source=filename,
            chunk_index=chunk_index,
        ))

    return chunks


def _hard_split(text: str, size: int, overlap: int) -> list[str]:
    """硬切：按固定长度 + 重叠"""
    result = []
    start = 0
    while start < len(text):
        end = start + size
        result.append(text[start:end])
        start = end - overlap
    return result
