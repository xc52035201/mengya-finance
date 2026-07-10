"""
观点分析服务 — 支持公众号/抖音/B站三个平台的内容爬取分析
"""
import os
import json
import re
from datetime import datetime
from openai import OpenAI

# 加载.env
_env_path = os.path.join(os.path.dirname(__file__), ".env")
if os.path.exists(_env_path):
    with open(_env_path) as _f:
        for _line in _f:
            _line = _line.strip()
            if _line and not _line.startswith("#") and "=" in _line:
                _k, _v = _line.split("=", 1)
                os.environ[_k.strip()] = _v.strip()

DEEPSEEK_API_KEY = os.environ.get("DEEPSEEK_API_KEY", "")
client = None
if DEEPSEEK_API_KEY:
    client = OpenAI(api_key=DEEPSEEK_API_KEY, base_url="https://api.deepseek.com")


OPINION_ANALYSIS_PROMPT = """你是一位专业的财经分析师。以下是从{platform}采集到的财经创作者的视频/文章内容。

请按以下结构输出分析报告：

## 📊 内容汇总

### 1️⃣ 各创作者核心观点
为每个创作者单独一段，提炼其核心市场判断。

### 2️⃣ 观点一致性分析
- 大家共同看好哪些板块/方向？
- 大家共同看空或提示风险的方向？
- 存在分歧的地方在哪里？

### 3️⃣ 市场情绪判断
当前市场情绪是偏乐观、偏悲观还是分歧较大？

### 4️⃣ 具体操作指南
基于共识和分歧，给出可执行的操作建议：
- **看好方向**：具体板块和逻辑
- **回避方向**：具体风险提示
- **仓位建议**
- **关注节点**：什么事件/时间点需要特别注意

要求：
- 提炼干货，不要堆砌原文
- 有分歧的地方重点标注
- 操作建议必须具体
"""


OPINION_COMPARE_PROMPT = """你是一位专业的财经分析师。以下是分别从公众号、抖音、B站三个平台采集到的财经创作者内容。

请按以下结构输出对比分析报告：

## 🔄 三平台观点对比分析

### 1️⃣ 各平台核心观点摘要
- **公众号观点摘要**：...
- **抖音观点摘要**：...
- **B站观点摘要**：...

### 2️⃣ 平台差异分析
- 各平台关注的板块/方向有无差异？
- 各平台的风格特点（深度vs简短、乐观vs悲观）？
- 哪些观点是跨平台共识？

### 3️⃣ 跨平台共识方向
- 至少两个平台同时关注的方向
- 分歧最大的方向

### 4️⃣ 综合操作建议
综合三平台观点，给出最可靠的操作策略。

要求：
- 重点分析差异性，揭示不同平台的特点
- 共识度越高越值得重视
- 不要简单罗列，要综合提炼
"""


def analyze_opinion(platform: str, raw_text: str) -> str:
    """用AI分析指定平台爬取的内容"""
    if not client:
        return "⚠️ AI 未配置，无法分析"

    if not raw_text.strip():
        return "📭 暂无内容可供分析"

    try:
        resp = client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": OPINION_ANALYSIS_PROMPT.format(platform=platform)},
                {"role": "user", "content": f"以下是来自{platform}的内容：\n\n{raw_text}\n\n请给出分析报告。"},
            ],
            temperature=0.4,
            max_tokens=3000,
            stream=False,
        )
        return resp.choices[0].message.content
    except Exception as e:
        return f"⚠️ 分析出错: {e}"


def compare_opinions(douyin_text: str = "", wechat_text: str = "", bilibili_text: str = "") -> str:
    """跨平台对比分析"""
    if not client:
        return "⚠️ AI 未配置，无法分析"

    parts = []

    if douyin_text.strip():
        parts.append(f"【抖音平台内容】\n{douyin_text}\n")
    if wechat_text.strip():
        parts.append(f"【公众号平台内容】\n{wechat_text}\n")
    if bilibili_text.strip():
        parts.append(f"【B站平台内容】\n{bilibili_text}\n")

    if not parts:
        return "📭 暂无任何平台的内容可供对比分析"

    input_text = "\n---\n".join(parts)

    try:
        resp = client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": OPINION_COMPARE_PROMPT},
                {"role": "user", "content": f"以下是三个平台的内容数据：\n\n{input_text}\n\n请给出对比分析报告。"},
            ],
            temperature=0.4,
            max_tokens=3000,
            stream=False,
        )
        return resp.choices[0].message.content
    except Exception as e:
        return f"⚠️ 对比分析出错: {e}"


def extract_ids_from_text(raw_text: str, platform: str) -> list:
    """从文本中提取创作者ID/链接"""
    ids = []
    if platform == "bilibili":
        # B站: UID (纯数字) 或 BV号
        ids = re.findall(r'\b(\d{10,}|BV[a-zA-Z0-9]+)\b', raw_text)
    elif platform == "douyin":
        # 抖音: 分享链接中的数字ID
        ids = re.findall(r'(?:douyin\.com/user/|share/video/)(\d+)', raw_text)
        if not ids:
            ids = re.findall(r'\b\d{5,}\b', raw_text)
    elif platform == "wechat":
        # 公众号: 微信号 或 原始ID
        ids = re.findall(r'(?:公众号|微信号)[：:]?\s*([a-zA-Z_][a-zA-Z0-9_-]+)', raw_text)
        if not ids:
            ids = re.findall(r'\b(gh_[a-f0-9]{12}|[a-zA-Z_][a-zA-Z0-9_-]{5,})\b', raw_text)
    return ids
