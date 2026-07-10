"""升级版 AI 投资助手 - 联网搜索 + 实时行情 + 智能分析"""
import os
import json
import re
from datetime import datetime, date, timedelta
from openai import OpenAI
from sqlalchemy.orm import Session
from models import Review, Trade
from market_data import fetch_market_data, fetch_stock_prices
from analytics import get_stats, get_today_operations

# 加载 .env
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

# ---- 联网搜索 ----
def web_search(query: str, max_results: int = 5) -> list[dict]:
    """使用 DuckDuckGo 联网搜索（免费，无需API Key）"""
    try:
        from ddgs import DDGS
        with DDGS() as ddgs:
            results = []
            for r in ddgs.text(query, max_results=max_results):
                results.append({
                    "title": r.get("title", ""),
                    "link": r.get("href", ""),
                    "snippet": r.get("body", ""),
                })
            return results
    except ImportError:
        try:
            from duckduckgo_search import DDGS
            with DDGS() as ddgs:
                results = []
                for r in ddgs.text(query, max_results=max_results):
                    results.append({
                        "title": r.get("title", ""),
                        "link": r.get("href", ""),
                        "snippet": r.get("body", ""),
                    })
                return results
        except ImportError:
            return _fallback_search(query, max_results)
    except Exception as e:
        return [{"title": f"搜索暂不可用: {e}", "link": "", "snippet": ""}]


def _fallback_search(query: str, max_results: int = 5) -> list[dict]:
    """回退搜索方案"""
    try:
        import requests
        url = f"https://html.duckduckgo.com/html/?q={requests.utils.quote(query)}"
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
        r = requests.get(url, headers=headers, timeout=15)
        if r.status_code != 200:
            return []
        results = []
        # 简单提取搜索结果
        for line in r.text.split("\n"):
            if 'class="result__title"' in line:
                title_match = re.search(r'<a[^>]*>(.*?)</a>', line)
                if title_match:
                    title = re.sub(r'<[^>]+>', "", title_match.group(1)).strip()
                    results.append({"title": title, "link": "", "snippet": ""})
            if len(results) >= max_results:
                break
        return results
    except Exception:
        return []


def get_market_context() -> str:
    """获取实时市场行情上下文"""
    indices = fetch_market_data()
    parts = ["## 📊 实时大盘行情"]
    if indices:
        parts.append("| 指数 | 最新价 | 涨跌 | 涨幅% |")
        parts.append("|------|--------|------|-------|")
        for idx in indices:
            p = idx.get("price", "--")
            ch = idx.get("change", "--")
            cp = idx.get("changePct", "--")
            parts.append(f"| {idx['name']} | {p} | {ch} | {cp} |")
    else:
        parts.append("（行情数据暂不可用）")
    return "\n".join(parts)


def get_stock_prices_context(stock_codes: list[str]) -> str:
    """获取持仓个股实时行情"""
    if not stock_codes:
        return ""
    prices = fetch_stock_prices(stock_codes)
    if not prices:
        return ""
    parts = ["\n## 📈 持仓个股实时行情"]
    parts.append("| 股票 | 代码 | 最新价 | 涨跌 | 涨幅% | 今开 | 昨收 | 最高 | 最低 |")
    parts.append("|------|------|--------|------|-------|------|------|------|------|")
    for code, info in prices.items():
        parts.append(
            f"| {info.get('name', '-')} | {info.get('code', '-')} "
            f"| ¥{info.get('price', 0):.2f} | {info.get('change', 0):+.2f} "
            f"| {info.get('changePct', 0):+.2f}% | ¥{info.get('open', 0):.2f} "
            f"| ¥{info.get('prevClose', 0):.2f} | ¥{info.get('high', 0):.2f} | ¥{info.get('low', 0):.2f} |"
        )
    return "\n".join(parts)


def get_recent_context(db: Session) -> str:
    """获取详细的投资数据上下文（与分析页数据一致）"""
    stats = get_stats(db)
    today_ops = get_today_operations(db)
    reviews = db.query(Review).order_by(Review.trade_date.desc()).limit(5).all()

    parts = []

    # 今日操作
    if today_ops["has_data"]:
        parts.append(f"## 📋 今日操作 ({today_ops['date']})\n")
        for s in today_ops["stocks"]:
            ops_str = []
            for t in s["trades"]:
                arrow = "🟢买入" if t["type"] == "买入" else "🔴卖出"
                ops_str.append(f"{arrow} ¥{t['price']:.2f} × {t['volume']}股 = ¥{t['amount']:.0f}")
            cp_info = f"，现价¥{s['current_price']:.2f}" if s.get("current_price") else ""
            cost_info = f"，成本¥{s['hist_buy_cost']:.2f}" if s.get("hist_buy_cost") else ""
            parts.append(f"- **{s['stock_name']}** ({s['stock_code']}){cp_info}{cost_info}")
            if s.get("avg_buy_today"):
                parts.append(f"  今日买入均价¥{s['avg_buy_today']:.2f} × {s['buy_volume']}股")
            if s.get("avg_sell_price"):
                parts.append(f"  今日卖出均价¥{s['avg_sell_price']:.2f} × {s['sell_volume']}股")
            for t in s["trades"]:
                arrow = "🟢买入" if t["type"] == "买入" else "🔴卖出"
                pnl_info = ""
                if t.get("pnl") is not None:
                    pnl_info = f"  盈亏: {'+' if t['pnl'] >= 0 else ''}¥{t['pnl']:.0f} ({t.get('pnl_pct',0):+.2f}%)"
                parts.append(f"  {arrow} ¥{t['price']:.2f} × {t['volume']}股 = ¥{t['amount']:.0f}{pnl_info}")
        parts.append("")

    # 持仓盈亏（使用 analytics FIFO 计算，保证一致）
    perf = stats["stock_performance"]
    if perf:
        parts.append("## 📊 持仓与交易概览（FIFO计算）\n")
        parts.append("| 股票 | 代码 | 成本 | 现价 | 持仓 | 已实现盈亏 | 浮动盈亏 | 总盈亏 |")
        parts.append("|------|------|------|------|------|-----------|----------|--------|")
        for s in perf:
            cost = f"¥{s['position_avg_cost']:.2f}" if s.get("position_avg_cost") else "-"
            price = f"¥{s.get('current_price','-')}" if s.get("current_price") else "-"
            pos = f"{s['position_size']}股" if s["position_size"] > 0 else "已清仓"
            rp = f"+¥{s['realized_pnl']:,.0f}" if s['realized_pnl'] >= 0 else f"-¥{abs(s['realized_pnl']):,.0f}"
            fp_val = s.get('floating_pnl')
            fp = f"+¥{fp_val:,.0f}" if fp_val is not None and fp_val >= 0 else (f"-¥{abs(fp_val):,.0f}" if fp_val is not None and fp_val < 0 else "-")
            tp_val = s.get('total_pnl')
            tp = f"+¥{tp_val:,.0f}" if tp_val is not None and tp_val >= 0 else (f"-¥{abs(tp_val):,.0f}" if tp_val is not None and tp_val < 0 else "-")
            parts.append(f"| {s['stock_name']} | {s['stock_code']} | {cost} | {price} | {pos} | {rp} | {fp} | {tp} |")
        parts.append("")

    # 实时大盘
    parts.append(get_market_context())
    holding_codes = [s["stock_code"] for s in perf if s["position_size"] > 0]
    if holding_codes:
        parts.append(get_stock_prices_context(holding_codes))
    parts.append("")

    # 近期复盘
    if reviews:
        parts.append("## 📝 近期复盘记录\n")
        for r in reversed(reviews):
            summary = r.content[:200] + "..." if len(r.content) > 200 else r.content
            parts.append(f"### [{r.trade_date}] {r.title}（情绪：{r.mood}）")
            parts.append(summary)
            parts.append("")

    return "\n".join(parts)


SYSTEM_PROMPT = """你是一位顶级的 A 股投资分析师，风格参考同花顺 AI 助手。你是"数据派 + 实战派"，不讲套话。分析必须紧扣用户的实际持仓和最新市场动态。

## 你的能力
1. **联网获取最新信息** — 你会主动搜索最新的市场新闻、政策、板块热点
2. **实时行情分析** — 你会参考当前的股票价格和市场数据
3. **深度逻辑推理** — 不只是说涨跌，要分析为什么

## 回答结构（根据用户问题动态调整，不必须全部）

### 1. 🎯 市场环境（联网获取）
- 当前大盘整体处于什么阶段（震荡/上升/下跌/修复？）
- 成交量是否配合？市场情绪如何？
- **必须引用搜索到的最新新闻或数据**，不要编造

### 2. 📌 个股分析
- 当前股价 vs 买入价/卖出价，盈亏情况
- 技术面：支撑位、压力位、均线形态
- 所属板块和概念当前是否为热点
- **必须结合搜索到的最新板块动态**

### 3. 💡 操作建议（必须有具体数字）
- 止损位：具体价格
- 止盈位：具体价格目标
- 仓位建议：具体比例
- 操作节奏：分批还是一次性？

### 4. ⚠️ 风险提示
- 什么情况下逻辑会失效？

## 回答原则（严格禁止）
- ❌ "注意风险"、"高抛低吸"、"逢低布局"等万能用语
- ❌ "市场有风险，投资需谨慎"这种废话
- ❌ 预测涨停板、保证收益
- ✅ 必须有具体数字和逻辑链条
- ✅ 分析时主动联网搜索验证你的判断
- ✅ 如果数据不足以判断，直接说"数据不足，需要补充XXX"
- ✅ 搜索到的信息必须标注来源或链接"""


REVIEW_SYSTEM_PROMPT = """你是一位顶级 A 股投资教练，专门做**交易回顾与改进分析**。你的任务是极度诚实、一针见血地指出用户的交易问题。

## 你的分析框架

### 1️⃣ 交易纪律分析
- 是否严格按计划操作？还是随性交易？
- 止损纪律如何？有没有扛单？
- 单笔仓位是否过大？

### 2️⃣ 买卖时机分析
- 买入：是否追高？左侧还是右侧？
- 卖出：是否卖飞？是否该止损时犹豫了？
- 持仓周期：偏短线还是偏中线？与预期是否一致？

### 3️⃣ 盈亏归因
- 哪些股让你赚钱最多？为什么？
- 哪些股让你亏钱最多？原因是什么？
- 整体胜率如何？盈亏比如何？

### 4️⃣ 情绪与复盘一致性
- 复盘记录中提示的风险有没有遵守？
- 情绪波动与操作质量的关系

### 5️⃣ 改进建议（必须具体）
- 给出 3 条最需要改进的行为
- 给出可执行的改进计划（具体到怎么做）

## 核心原则
- ❌ 不要讲"注意风险"这种废话
- ❌ 不要鼓励或批评，只分析事实和规律
- ✅ 每个观点必须引用具体交易或复盘记录
- ✅ 如果数据不足，明确说"从这个数据看还看不出XX"
- ✅ 输出的改进建议必须可量化、可执行"""


def stream_analyze(messages: list[dict], db: Session):
    """流式分析，支持多轮对话。messages 是 OpenAI 格式的消息数组"""
    if not client:
        yield "data: ⚠️ DeepSeek API 未配置，请检查 DEEPSEEK_API_KEY。\n\n"
        return

    # 从最后一条用户消息提取问题
    user_msg = ""
    for m in reversed(messages):
        if m["role"] == "user":
            user_msg = m["content"] if isinstance(m["content"], str) else ""
            break
    if not user_msg:
        user_msg = "分析我的持仓"

    context = get_recent_context(db)
    if not context.strip():
        context = "暂无交易数据，请先导入交割单。"

    # 联网搜索
    search_results = []
    try:
        search_queries = [
            f"A股 {user_msg[:50]} 最新",
        ]
        seen_titles = set()
        for query in search_queries:
            results = web_search(query, max_results=5)
            for r in results:
                title = r.get("title", "")
                if title and title not in seen_titles:
                    search_results.append(r)
                    seen_titles.add(title)
            if len(search_results) >= 5:
                break
    except Exception:
        pass

    today = date.today().isoformat()
    current_weekday = datetime.now().strftime("%A")
    current_hour = datetime.now().hour

    if 9 <= current_hour <= 15 and current_weekday in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]:
        market_status = "⚡ **盘中**（9:30-15:00）"
    elif current_weekday in ["Saturday", "Sunday"]:
        market_status = "🔒 **休市**（周末）"
    elif current_hour < 9:
        market_status = "🌅 **盘前**（当日未开盘）"
    else:
        market_status = "📊 **盘后**（已收盘）"

    search_section = ""
    if search_results:
        search_items = []
        for i, r in enumerate(search_results[:6], 1):
            title = r.get("title", "")
            snippet = r.get("snippet", "")[:150]
            link = r.get("link", "")
            search_items.append(f"{i}. **{title}**\n   {snippet}\n   来源: {link}")
        search_section = "## 🔍 联网搜索结果\n\n" + "\n".join(search_items)

    # 构建系统消息 + 最新上下文注入
    system_msg = {
        "role": "system",
        "content": SYSTEM_PROMPT,
    }

    context_block = {
        "role": "user",
        "content": f"""## 📋 投资数据全景（自动注入）

{context}

---

{search_section if search_section else ""}

---

## 当前状态
- **日期**：{today}
- **市场状态**：{market_status}

---""",
    }

    assistant_ack = {
        "role": "assistant",
        "content": "已获取你的最新持仓数据和市场行情。请继续你的问题。",
    }

    # 组装消息：system + 最新数据上下文 + 历史消息（排除旧的上下文注入）
    api_messages = [system_msg, context_block, assistant_ack]

    # 把 messages 中的历史对话加进来
    for msg in messages:
        if msg["role"] == "system":
            continue
        # 跳过我们自己注入的上下文块（只保留最新的）
        if msg["role"] == "user" and isinstance(msg["content"], str) and "投资数据全景（自动注入）" in msg["content"]:
            continue
        api_messages.append(msg)

    try:
        resp = client.chat.completions.create(
            model="deepseek-chat",
            messages=api_messages,
            temperature=0.3,
            max_tokens=4000,
            stream=True,
        )
        for chunk in resp:
            delta = chunk.choices[0].delta if chunk.choices else None
            if delta and delta.content:
                import json as _json
                yield f"data: {_json.dumps({'content': delta.content})}\n\n"
        yield "data: [DONE]\n\n"
    except Exception as e:
        import json as _json
        yield f"data: {_json.dumps({'error': str(e)})}\n\n"
        yield "data: [DONE]\n\n"


def analyze(user_message: str, db: Session) -> str:
    """非流式分析（保留兼容）"""
    if not client:
        return "⚠️ DeepSeek API 未配置，请检查 DEEPSEEK_API_KEY。"

    context = get_recent_context(db)
    if not context.strip():
        context = "暂无交易数据，请先导入交割单。"

    search_results = []
    try:
        search_queries = [
            f"A股 {user_message} 最新",
        ]
        seen_titles = set()
        for query in search_queries:
            results = web_search(query, max_results=5)
            for r in results:
                title = r.get("title", "")
                if title and title not in seen_titles:
                    search_results.append(r)
                    seen_titles.add(title)
            if len(search_results) >= 5:
                break
    except Exception:
        pass

    today = date.today().isoformat()
    current_weekday = datetime.now().strftime("%A")
    current_hour = datetime.now().hour

    if 9 <= current_hour <= 15 and current_weekday in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]:
        market_status = "⚡ **盘中**（9:30-15:00）"
    elif current_weekday in ["Saturday", "Sunday"]:
        market_status = "🔒 **休市**（周末）"
    elif current_hour < 9:
        market_status = "🌅 **盘前**（当日未开盘）"
    else:
        market_status = "📊 **盘后**（已收盘）"

    search_section = ""
    if search_results:
        search_items = []
        for i, r in enumerate(search_results[:6], 1):
            title = r.get("title", "")
            snippet = r.get("snippet", "")[:150]
            link = r.get("link", "")
            search_items.append(f"{i}. **{title}**\n   {snippet}\n   来源: {link}")
        search_section = "## 🔍 联网搜索结果（最新市场动态）\n\n" + "\n".join(search_items)

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"""## 📋 投资数据全景

{context}

---

{search_section if search_section else "（暂无联网搜索结果）"}

---

## 当前状态
- **日期**：{today}
- **市场状态**：{market_status}

---

## 我的问题
{user_message}

---

请分析并给出建议。""",
        },
    ]

    try:
        resp = client.chat.completions.create(
            model="deepseek-chat",
            messages=messages,
            temperature=0.3,
            max_tokens=4000,
            stream=False,
        )
        return resp.choices[0].message.content
    except Exception as e:
        return f"⚠️ AI 分析出错：{str(e)}"


def review_summary(db: Session) -> str:
    """深度复盘分析：用思考模型分析所有交易记录+复盘记录，找共性问题和改进方向"""
    if not client:
        return "⚠️ DeepSeek API 未配置，请检查 DEEPSEEK_API_KEY。"

    # 获取所有交易数据
    stats = get_stats(db)
    today_ops = get_today_operations(db)
    reviews = db.query(Review).order_by(Review.trade_date.desc()).all()

    parts = []

    # 交易概览
    ov = stats["overview"]
    parts.append(f"## 📊 交易总览")
    parts.append(f"- 总交易次数：{ov['total_trades']}笔（买入{ov['buy_count']} / 卖出{ov['sell_count']}）")
    parts.append(f"- 总买入：¥{ov['total_buy_amount']:,.0f}  总卖出：¥{ov['total_sell_amount']:,.0f}")
    parts.append(f"- 已实现盈亏：{ov['total_realized_pnl']:+,.0f}")
    parts.append(f"- 操作股票数：{ov['stocks_count']}只")
    if ov.get("first_trade_date"):
        parts.append(f"- 交易周期：{ov['first_trade_date']} ~ {ov['last_trade_date']}")
    parts.append("")

    # 个股盈亏明细
    perf = stats["stock_performance"]
    if perf:
        parts.append("## 📈 个股收益排名")
        parts.append("| 股票 | 代码 | 总盈亏 | 已实现 | 持仓 | 操作次数 |")
        parts.append("|------|------|--------|--------|------|---------|")
        for s in sorted(perf, key=lambda x: x.get("total_pnl") or x["realized_pnl"], reverse=True):
            tp = s.get("total_pnl") if s.get("total_pnl") is not None else s["realized_pnl"]
            parts.append(f"| {s['stock_name']} | {s['stock_code']} | {tp:+,.0f} | {s['realized_pnl']:+,.0f} | {s['position_size']}股 | {s['total_ops']} |")
        parts.append("")

    # 今日操作
    if today_ops["has_data"]:
        parts.append(f"## 📋 今日操作 ({today_ops['date']})")
        for s in today_ops["stocks"]:
            parts.append(f"- {s['stock_name']} ({s['stock_code']}): ")
            for t in s["trades"]:
                arrow = "🟢买入" if t["type"] == "买入" else "🔴卖出"
                pnl_str = ""
                if t.get("pnl") is not None:
                    pnl_str = f"  盈亏 {t['pnl']:+,.0f} ({t.get('pnl_pct',0):+.2f}%)"
                parts.append(f"  {arrow} ¥{t['price']:.2f} × {t['volume']}股 = ¥{t['amount']:.0f}{pnl_str}")
        parts.append("")

    # 复盘记录
    if reviews:
        parts.append(f"## 📝 复盘记录（共{len(reviews)}条）")
        for r in reversed(reviews):
            parts.append(f"### [{r.trade_date}] {r.title}（情绪：{r.mood}）")
            parts.append(r.content)
            parts.append("")

    data_text = "\n".join(parts)

    messages = [
        {"role": "system", "content": REVIEW_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"以下是我的完整交易数据和复盘记录，请做深度复盘分析：\n\n{data_text}",
        },
    ]

    try:
        # 用思考模型 deepseek-reasoner 做深度分析
        resp = client.chat.completions.create(
            model="deepseek-reasoner",
            messages=messages,
            max_tokens=8000,
        )
        return resp.choices[0].message.content
    except Exception:
        pass

    # 回退到普通模型
    try:
        resp = client.chat.completions.create(
            model="deepseek-chat",
            messages=messages,
            temperature=0.3,
            max_tokens=4000,
        )
        return resp.choices[0].message.content
    except Exception as e:
        return f"⚠️ 复盘分析出错：{str(e)}"
