"""
UP主视频AI分析服务
- 将采集到的视频内容汇总，用AI分析市场观点
"""
import os
import json
from datetime import datetime
from openai import OpenAI

# 复用AI配置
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

ANALYSIS_FILE = os.path.join(os.path.dirname(__file__), "up_analysis.json")

ANALYSIS_PROMPT = """你是一位专业的A股市场分析师。以下是今天从多位财经UP主那里采集到的视频信息，包含标题和简介。

请按以下结构输出分析报告：

## 📊 今日UP主观点汇总

### 1️⃣ 各UP主核心观点
为每个UP主单独一段，提炼其今天视频中最核心的市场判断。

### 2️⃣ 观点一致性分析
- 大家**共同看好**哪些板块/方向？
- 大家**共同看空**或提示风险的方向？
- 存在**分歧**的地方在哪里？（这是最重要的）

### 3️⃣ 市场情绪判断
综合这些UP主的观点，当前市场情绪是偏乐观、偏悲观还是分歧较大？

### 4️⃣ 具体操作指南
基于这些UP主的共识和分歧，给出可执行的操作建议：
- **看好方向**：具体板块和逻辑
- **回避方向**：具体风险提示
- **仓位建议**
- **关注节点**：什么事件/时间点需要特别注意

要求：
- 提炼干货，不要堆砌视频列表
- 观点归观点，不要照搬视频标题
- 有分歧的地方重点标注
- 操作建议必须具体
"""


def analyze_videos(video_data: dict) -> str:
    """用AI分析所有UP主的视频内容"""
    if not client:
        return "⚠️ AI 未配置，无法分析"

    # 构建输入文本
    parts = [f"数据采集时间: {video_data.get('fetch_time', '未知')}\n"]
    data = video_data.get("data", {})

    for mid, info in data.items():
        name = info.get("name", f"UP_{mid}")
        videos = info.get("videos", [])
        if not videos:
            continue
        parts.append(f"\n{'='*40}")
        parts.append(f"## {name} (UID: {mid})")
        parts.append(f"{'='*40}")
        for v in videos:
            parts.append(f"📹 [{v.get('length', '?')}] {v.get('title', '无标题')}")
            desc = v.get("description", "").strip()
            if desc:
                parts.append(f"   简介: {desc[:200]}")
            parts.append("")

    input_text = "\n".join(parts)
    if len(input_text) < 100:
        return "📭 今日暂无UP主视频数据可供分析"

    try:
        resp = client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": ANALYSIS_PROMPT},
                {"role": "user", "content": f"以下是今天的视频数据：\n\n{input_text}\n\n请给出分析报告。"},
            ],
            temperature=0.4,
            max_tokens=3000,
            stream=False,
        )
        result = resp.choices[0].message.content

        # 缓存结果
        cache = {
            "fetch_time": video_data.get("fetch_time"),
            "analyze_time": datetime.now().isoformat(),
            "report": result,
            "raw_data": video_data.get("data", {}),
        }
        with open(ANALYSIS_FILE, "w", encoding="utf-8") as f:
            json.dump(cache, f, ensure_ascii=False, indent=2)

        return result
    except Exception as e:
        return f"⚠️ 分析出错: {e}"


def get_latest_analysis() -> dict:
    """获取最新分析报告"""
    if os.path.exists(ANALYSIS_FILE):
        with open(ANALYSIS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"report": "暂无分析数据", "fetch_time": None, "analyze_time": None}


def run_pipeline() -> str:
    """完整执行：采集→分析"""
    from bilibili_crawler import collect_all_videos

    video_data = collect_all_videos()
    if isinstance(video_data, dict) and video_data.get("status") == "disabled":
        return "⏸️ 采集已禁用"

    report = analyze_videos({"fetch_time": datetime.now().isoformat(), "data": video_data})
    return report
