# DocMind

> 基于 RAG 的本地文档智能问答系统

用户上传 PDF / Markdown / TXT 文档，系统自动解析、切分、建立向量索引。提问后基于语义检索返回答案，并附上引用来源片段。

## 系统架构

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│   Next.js    │────▶│  Flask API   │────▶│   FAISS      │
│   前端界面    │◀────│  后端服务     │◀────│  向量索引     │
└──────────────┘     └──────┬───────┘     └──────────────┘
                            │
                     ┌──────┴───────┐
                     │   LLM API    │
                     │ (GLM-4/      │
                     │  Moonshot)   │
                     └──────────────┘
```

## 核心链路

```
上传文档 → 文本提取 → 段落切分 → Embedding → FAISS 索引
                                        ↓
用户提问 → 语义检索 Top-K → Prompt 拼接 → LLM 生成 → 答案 + 引用
```

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Next.js 15, React 19 |
| 后端 | Python 3.11+, Flask |
| 向量库 | FAISS (CPU) |
| Embedding | bge-small-zh (本地) / API 回退 |
| LLM | GLM-4 / Moonshot / OpenAI 兼容 API |
| 文档解析 | PyMuPDF (PDF), 原生 (MD/TXT) |
| 存储 | SQLite |

## 快速开始

### 1. 后端

```bash
cd backend

# 创建虚拟环境
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# 安装依赖
pip install -r requirements.txt

# 配置环境变量
cp .env.example .env
# 编辑 .env，填入 LLM_API_KEY

# 启动
python run.py
```

后端默认运行在 `http://localhost:5000`

### 2. 前端

```bash
cd frontend

# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

前端默认运行在 `http://localhost:3000`，通过 Next.js rewrites 代理 API 到后端。

### 3. 使用

1. 打开 `http://localhost:3000`
2. 在左侧上传 PDF / Markdown / TXT 文件
3. 在右侧输入框提问
4. 查看答案和引用来源

## 环境变量

| 变量 | 说明 | 默认值 |
|---|---|---|
| `DOCMIND_LLM_API_KEY` | LLM API Key | (必填) |
| `DOCMIND_LLM_MODEL` | LLM 模型名 | `glm-4-flash` |
| `DOCMIND_LLM_BASE_URL` | LLM API 地址 | 智谱 API |
| `DOCMIND_EMBEDDING_MODEL` | Embedding 模型 | `BAAI/bge-small-zh-v1.5` |
| `DOCMIND_ENV` | 运行环境 | `development` |

## 项目结构

```
DocMind/
├── backend/
│   ├── app/
│   │   ├── config.py          # 配置中心
│   │   ├── models/
│   │   │   └── database.py    # SQLite 数据层
│   │   ├── routes/
│   │   │   └── api.py         # Flask API 路由
│   │   ├── services/
│   │   │   ├── parser.py      # 文档解析 + 文本切分
│   │   │   ├── vector_store.py # Embedding + FAISS 索引
│   │   │   └── rag.py         # RAG 问答链
│   │   └── __init__.py        # 应用工厂
│   ├── run.py                 # 启动入口
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/app/
│   │   ├── page.js            # 主页面
│   │   ├── layout.js          # 布局
│   │   └── globals.css        # 样式
│   ├── next.config.js
│   └── package.json
├── data/                      # SQLite 数据库
├── uploads/                   # 上传文件
├── vector_store/              # FAISS 索引文件
└── README.md
```

## 关键设计决策

### 文本切分策略
- 先按段落（双换行）切分，保留语义完整性
- 长段落再按 500 字符二次切，50 字符重叠避免断裂
- 每个 chunk 保留来源文件名 + 段落序号

### Embedding 选择
- 默认使用本地 `bge-small-zh-v1.5`，512 维，中文效果好，延迟低
- 自动回退到远程 API（兼容 OpenAI 格式）

### 检索策略
- FAISS IndexFlatIP（内积检索），向量已归一化等价于余弦相似度
- 默认 Top-4，可配置

### 多轮对话
- 保留最近 3 轮（6 条）历史消息
- 历史与检索结果一起注入 Prompt

## 简历项目描述

**DocMind ｜ 基于 RAG 的本地文档智能问答系统**
技术栈：Flask、Next.js、FAISS、SQLite、PyMuPDF、bge-small-zh、GLM-4

- 独立开发本地文档智能问答系统，支持 PDF、Markdown 文档上传、解析、切分与语义检索
- 基于 Embedding + FAISS 构建向量索引，结合 Top-K 检索结果进行上下文增强，提升问答相关性
- 对接大模型 API 实现基于私有知识的问答能力，支持答案生成与来源片段引用展示
- 设计文档切分与 Prompt 拼接策略，降低无关内容干扰，优化回答准确性与可读性
- 实现前后端联调与接口封装，完成文档导入、检索问答、结果展示的完整业务闭环
- 增加多轮对话上下文管理，支持连续追问场景下的知识问答

## License

MIT
