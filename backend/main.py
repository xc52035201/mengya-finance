"""投资笔记 - 后端 API (FastAPI)"""
from fastapi import FastAPI, Depends, HTTPException, Query, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from typing import Optional
from datetime import date, datetime
from sqlalchemy.orm import Session
from contextlib import asynccontextmanager
import os

from models import init_db, get_db, Review, Trade, StockWatch, StockWatchGroup, StockWatchTag, OpinionEntry, AnalysisRecord, ReviewMark, review_to_dict, trade_to_dict, find_duplicate_trade, group_to_dict, tag_to_dict, opinion_entry_to_dict, analysis_record_to_dict, review_mark_to_dict
from ai_service import analyze as ai_analyze_service, stream_analyze, review_summary
import ai_service as ai_service_module
from analytics import get_stats, get_stock_detail, get_monthly_pnl
from market_data import fetch_market_data, fetch_stock_prices
from trade_watcher import parse_file, start_monitor, stop_monitor, get_monitor_status
from bilibili_crawler import get_config as up_get_config, update_config as up_update_config
from up_analyzer import run_pipeline, get_latest_analysis, analyze_videos
from quotes import get_random_quote
from opinion_service import analyze_opinion, compare_opinions
from stock_analysis import get_technical_analysis, get_stock_price_history
from sector_data import get_hot_sectors, get_declining_sectors, get_recovering_sectors
from stock_screener import screen_stocks
from market_sentiment import get_market_sentiment


# =========================================
#  应用初始化
# =========================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="萌芽理财 API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])


# =========================================
#  健康检查
# =========================================
@app.get("/api/health")
def health():
    return {"status": "ok"}


# =========================================
#  静态文件 - Logo
# =========================================
# 如果 DATABASE_URL 为 sqlite 路径且不是默认路径,迁移旧数据
_RAW_DB = os.environ.get("DATABASE_URL", "")
if _RAW_DB.startswith("sqlite:///") and _RAW_DB != "sqlite:///./stock_site.db":
    _NEW_PATH = _RAW_DB[len("sqlite:///"):]
    _NEW_DIR = os.path.dirname(_NEW_PATH)
    if _NEW_DIR and not os.path.exists(_NEW_DIR):
        os.makedirs(_NEW_DIR, exist_ok=True)

LOGO_PATH = os.path.join(os.path.dirname(__file__), "..", "logo.png")


@app.get("/api/logo")
def get_logo():
    if os.path.exists(LOGO_PATH):
        return FileResponse(LOGO_PATH, media_type="image/png")
    raise HTTPException(404, "Logo not found")


# =========================================
#  复盘记录 CRUD
# =========================================
class ReviewCreate(BaseModel):
    title: str
    content: str
    trade_date: date
    mood: str = "中性"


class ReviewUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    trade_date: Optional[date] = None
    mood: Optional[str] = None


@app.get("/api/reviews")
def list_reviews(page: int = Query(1, ge=1), page_size: int = Query(10, ge=1, le=50), db: Session = Depends(get_db)):
    total = db.query(Review).count()
    reviews = db.query(Review).order_by(Review.trade_date.desc(), Review.created_at.desc()) \
        .offset((page - 1) * page_size).limit(page_size).all()
    return {"total": total, "page": page, "page_size": page_size, "data": [review_to_dict(r) for r in reviews]}


@app.get("/api/reviews/{review_id}")
def get_review(review_id: int, db: Session = Depends(get_db)):
    review = db.query(Review).filter(Review.id == review_id).first()
    if not review:
        raise HTTPException(404, "复盘记录不存在")
    return review_to_dict(review)


@app.post("/api/reviews")
def create_review(data: ReviewCreate, db: Session = Depends(get_db)):
    review = Review(title=data.title, content=data.content, trade_date=data.trade_date, mood=data.mood)
    db.add(review)
    db.commit()
    db.refresh(review)
    return review_to_dict(review)


@app.put("/api/reviews/{review_id}")
def update_review(review_id: int, data: ReviewUpdate, db: Session = Depends(get_db)):
    review = db.query(Review).filter(Review.id == review_id).first()
    if not review:
        raise HTTPException(404, "复盘记录不存在")
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(review, k, v)
    db.commit()
    db.refresh(review)
    return review_to_dict(review)


@app.delete("/api/reviews/{review_id}")
def delete_review(review_id: int, db: Session = Depends(get_db)):
    review = db.query(Review).filter(Review.id == review_id).first()
    if not review:
        raise HTTPException(404, "复盘记录不存在")
    db.delete(review)
    db.commit()
    return {"ok": True}


# =========================================
#  交割单 API
# =========================================
class TradeImport(BaseModel):
    trades: list[dict]


@app.get("/api/trades")
def list_trades(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db)):
    total = db.query(Trade).count()
    trades = db.query(Trade).order_by(Trade.trade_date.desc()) \
        .offset((page - 1) * page_size).limit(page_size).all()
    return {"total": total, "page": page, "page_size": page_size, "data": [trade_to_dict(t) for t in trades]}


@app.post("/api/trades/import")
def import_trades(data: TradeImport, db: Session = Depends(get_db)):
    imported = skipped = 0
    for item in data.trades:
        td = date.fromisoformat(item["trade_date"])
        if find_duplicate_trade(db, item["stock_code"], item["trade_type"], item["price"], item["volume"], item["amount"], td):
            skipped += 1
            continue
        db.add(Trade(stock_code=item["stock_code"], stock_name=item["stock_name"], trade_type=item["trade_type"],
                     price=item["price"], volume=item["volume"], amount=item["amount"], trade_date=td, source="手动导入"))
        imported += 1
    db.commit()
    return {"ok": True, "imported": imported, "skipped": skipped}


@app.delete("/api/trades/stock/{stock_code}")
def delete_stock_trades(stock_code: str, db: Session = Depends(get_db)):
    count = db.query(Trade).filter(Trade.stock_code == stock_code).delete(synchronize_session=False)
    db.commit()
    return {"ok": True, "deleted": count, "stock_code": stock_code}


@app.post("/api/trades/upload")
async def upload_trades(file: UploadFile = File(...), db: Session = Depends(get_db)):
    import tempfile
    suffix = os.path.splitext(file.filename or "trade.xls")[1] or ".xls"
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    tmp.write(await file.read())
    tmp.close()
    try:
        trades = parse_file(tmp.name)
        if not trades:
            return {"ok": False, "error": "未识别到有效交易记录", "imported": 0}
        imported = skipped = 0
        for t in trades:
            if find_duplicate_trade(db, t["stock_code"], t["trade_type"], t["price"], t["volume"], t["amount"], t["trade_date"]):
                skipped += 1
                continue
            db.add(Trade(stock_code=t["stock_code"], stock_name=t["stock_name"], trade_type=t["trade_type"],
                         price=t["price"], volume=t["volume"], amount=t["amount"],
                         trade_date=t["trade_date"], source="同花顺上传"))
            imported += 1
        db.commit()
        return {"ok": True, "imported": imported, "skipped": skipped, "filename": file.filename}
    except Exception as e:
        return {"ok": False, "error": str(e)}
    finally:
        os.unlink(tmp.name)


# =========================================
#  AI 助手（支持流式 SSE）
# =========================================
class AnalyzeRequest(BaseModel):
    prompt: str = ""


class StreamChatRequest(BaseModel):
    messages: list[dict] = []


@app.post("/api/ai/analyze")
def ai_analyze(req: AnalyzeRequest, db: Session = Depends(get_db)):
    user_message = req.prompt.strip()
    if not user_message:
        return {"reply": "请说点什么吧～"}
    return {"reply": ai_analyze_service(user_message, db)}


@app.post("/api/ai/stream")
def ai_stream(req: StreamChatRequest, db: Session = Depends(get_db)):
    """SSE 流式对话"""
    from fastapi.responses import StreamingResponse

    messages = req.messages or []

    return StreamingResponse(
        stream_analyze(messages, db),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/ai/review-summary")
def ai_review_summary(db: Session = Depends(get_db)):
    """深度复盘分析：用思考模型分析所有交易记录+复盘记录"""
    return {"reply": review_summary(db)}


# =========================================
#  数据分析
# =========================================
@app.get("/api/stats")
def get_statistics(db: Session = Depends(get_db)):
    return get_stats(db)


# =========================================
#  同花顺监控
# =========================================
@app.post("/api/watcher/start")
def watcher_start():
    start_monitor()
    return {"ok": True, "status": get_monitor_status()}


@app.post("/api/watcher/stop")
def watcher_stop():
    stop_monitor()
    return {"ok": True}


@app.get("/api/watcher/status")
def watcher_status():
    return get_monitor_status()


# =========================================
#  Tailscale APK 下载
# =========================================
@app.get("/api/tailscale-apk")
def download_tailscale_apk():
    apk_path = r"E:\Agent Soft\Tailscale.apk"
    if os.path.exists(apk_path):
        return FileResponse(apk_path, media_type="application/vnd.android.package-archive", filename="Tailscale.apk")
    return {"error": "APK not found"}


# =========================================
#  实时行情
# =========================================
@app.get("/api/market")
def get_market():
    return {"data": fetch_market_data()}


# =========================================
#  智能选股器
# =========================================
@app.get("/api/stock/screener")
def stock_screener(
    changePctMin: float = Query(None),
    changePctMax: float = Query(None),
    priceMin: float = Query(None),
    priceMax: float = Query(None),
    turnoverMin: float = Query(None),
    turnoverMax: float = Query(None),
    peMin: float = Query(None),
    peMax: float = Query(None),
    marketCapMin: float = Query(None),
    marketCapMax: float = Query(None),
    volumeRatioMin: float = Query(None),
    amountMin: float = Query(None),
    amplitudeMin: float = Query(None),
    sortBy: str = Query("changePct"),
    order: str = Query("desc"),
    page: int = Query(1),
    pageSize: int = Query(30),
):
    """智能选股器 — 多条件筛选A股全市场"""
    params = {k: v for k, v in locals().items() if v is not None and k != "page" and k != "pageSize"}
    params["page"] = page
    params["pageSize"] = pageSize
    return screen_stocks(params)


# =========================================
#  大盘情绪仪表盘
# =========================================
@app.get("/api/market/sentiment")
def market_sentiment():
    """大盘情绪：涨跌家数、成交额、北向资金"""
    return get_market_sentiment()


# =========================================
#  AI 智能助理（通用对话）
# =========================================
class AssistantRequest(BaseModel):
    question: str
    context: Optional[str] = None

@app.post("/api/ai/assistant")
def ai_assistant(req: AssistantRequest):
    """AI 智能助理 — 回答股票/市场/投资相关问题"""
    if not hasattr(ai_service_module, 'client') or not ai_service_module.client:
        return {"answer": "⚠️ AI 未配置（DEEPSEEK_API_KEY）"}

    system_prompt = (
        "你是一个专业的A股投资助理，名叫「萌芽理财小助手」。你可以回答关于股票、"
        "大盘、板块、投资策略的问题。回答要简洁有观点，数据准确，不推荐具体买卖。\n\n"
        "你可以参考以下实时数据来回答问题（如果提供了）：\n"
        "- 大盘指数行情\n"
        "- 板块热点\n"
        "- 技术面指标（RSI/MACD/均线）\n"
        "- 资金流向\n\n"
    )
    if req.context:
        system_prompt += f"\n当前市场背景:\n{req.context}"

    try:
        resp = ai_service_module.client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": req.question},
            ],
            temperature=0.3,
            max_tokens=1500,
        )
        return {"answer": resp.choices[0].message.content}
    except Exception as e:
        return {"answer": f"😅 思考中断了，请稍后再试"}


# =========================================
#  月度盈亏历史（用于前端图表）
# =========================================
@app.get("/api/monthly-pnl")
def monthly_pnl(db: Session = Depends(get_db)):
    return {"data": get_monthly_pnl(db)}


# =========================================
#  股票技术面分析 (yfinance)
# =========================================
@app.get("/api/stock-analysis/{stock_code}")
def stock_analysis(stock_code: str, period: str = "3mo"):
    """获取个股技术面分析 (RSI/MACD/均线/布林带)"""
    result = get_technical_analysis(stock_code, period)
    return result


# =========================================
#  AI 个股综合分析
# =========================================
@app.post("/api/ai/stock/{stock_code}")
def ai_stock_analysis(stock_code: str, db: Session = Depends(get_db)):
    """AI 综合分析个股：技术面 + 全网搜索"""
    if not hasattr(ai_service_module, 'client') or not ai_service_module.client:
        return {"result": "⚠️ AI 未配置（DEEPSEEK_API_KEY）"}

    from market_data import fetch_stock_prices
    tech = get_technical_analysis(stock_code, period="3mo")
    prices = fetch_stock_prices([stock_code])
    tc = f"sh{stock_code}" if stock_code.startswith(("6", "9")) else f"sz{stock_code}"
    quote = prices.get(tc, {})

    search_results = []
    try:
        results = ai_service_module.web_search(f"{stock_code} {tech.get('name','')} 股票 最新消息", max_results=3)
        seen = set()
        for r in results:
            t = r.get("title", "")
            if t and t not in seen:
                search_results.append(r)
                seen.add(t)
    except Exception:
        pass

    z = lambda v, d="-": f"¥{v:.2f}" if v is not None else d
    ind = tech.get("indicators", {}) if tech.get("available") else {}

    tech_s = "## 📊 技术面\n"
    if ind:
        ma = ind.get("moving_averages", {})
        rsi = ind.get("rsi", {})
        macd = ind.get("macd", {})
        bb = ind.get("bollinger", {})
        perf = ind.get("performance", {})
        sr = ind.get("support_resistance", {})
        tech_s += f"- 现价{z(ma.get('current'))}  MA5:{z(ma.get('ma5'))} MA10:{z(ma.get('ma10'))} MA20:{z(ma.get('ma20'))}\n"
        tech_s += f"- RSI:{rsi.get('value','-')} ({rsi.get('signal','-')})  MACD:{macd.get('direction','-')}\n"
        tech_s += f"- 布林带:{bb.get('position','-')}  支撑:{z(sr.get('support'))}  阻力:{z(sr.get('resistance'))}\n"
        if perf: tech_s += f"- 今日:{perf.get('pct_1d','-')}%  5日:{perf.get('pct_5d','-')}%\n"
    else:
        tech_s += "- 暂无数据\n"

    news_s = "## 🔍 全网消息\n"
    for r in search_results[:3]:
        news_s += f"- {r.get('title','')}\n  {r.get('snippet','')[:100]}\n"

    quote_s = "## 💹 行情\n"
    if quote:
        quote_s += f"- 现价:{z(quote.get('price'))}  涨跌:{quote.get('change','-')}({quote.get('changePct','-')}%)\n"

    prompt = f"""你是一位资深A股分析师。请对以下股票做简要分析：

【{stock_code} {tech.get('name',stock_code)}】

{quote_s}{tech_s}{news_s}

## 分析要求
请从以下5个方面分析（每点1-2句话）：
1. **技术面**：结合RSI/MACD/均线判断短期趋势
2. **消息面**：最新新闻对股价的影响
3. **关键价位**：支撑位和阻力位
4. **短线观点**：1-3天操作看法（仅供参考）
5. **风险**：当前需注意的风险

## ⭐ 买卖评级
在分析的最后，请给出一个综合买卖评级（满星10星）：
- 格式：**综合评级：X/10 ⭐ （买入/卖出/持有）**
- 8-10星：强烈看好，建议买入
- 5-7星：中性偏多，可持有或逢低关注
- 3-4星：中性偏空，建议观望或减仓
- 1-2星：强烈看空，建议卖出

简洁直接，不啰嗦。"""

    try:
        resp = ai_service_module.client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": "你是一位专业、客观的A股分析师，回答简洁直接。"},
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
            max_tokens=1000,
        )
        return {"result": resp.choices[0].message.content}
    except Exception as e:
        return {"result": f"⚠️ 分析出错: {e}"}


@app.post("/api/ai/stock/{stock_code}/stream")
def ai_stock_analysis_stream(stock_code: str, db: Session = Depends(get_db)):
    """流式 AI 个股综合分析"""
    from fastapi.responses import StreamingResponse
    import json as _json

    async def generate():
        if not hasattr(ai_service_module, 'client') or not ai_service_module.client:
            yield f"data: {_json.dumps({'error': 'AI 未配置'})}\n\n"
            return
        yield f"data: {_json.dumps({'type': 'status', 'text': '📊 获取技术面数据...'})}\n\n"
        tech = get_technical_analysis(stock_code, period="3mo")
        from market_data import fetch_stock_prices
        prices = fetch_stock_prices([stock_code])
        tc = f"sh{stock_code}" if stock_code.startswith(("6", "9")) else f"sz{stock_code}"
        quote = prices.get(tc, {})
        yield f"data: {_json.dumps({'type': 'status', 'text': '🔍 联网搜索最新消息...'})}\n\n"
        search_results = []
        try:
            results = ai_service_module.web_search(f"{stock_code} {tech.get('name','')} 股票 最新消息", max_results=3)
            seen = set()
            for r in results:
                t = r.get("title", "")
                if t and t not in seen:
                    search_results.append(r)
                    seen.add(t)
        except Exception:
            pass
        yield f"data: {_json.dumps({'type': 'status', 'text': '🤖 AI 生成分析中...'})}\n\n"
        z = lambda v, d="-": f"¥{v:.2f}" if v is not None else d
        ind = tech.get("indicators", {}) if tech.get("available") else {}
        tech_s = "## 📊 技术面\n"
        if ind:
            ma = ind.get("moving_averages", {})
            rsi = ind.get("rsi", {})
            macd = ind.get("macd", {})
            bb = ind.get("bollinger", {})
            perf = ind.get("performance", {})
            sr = ind.get("support_resistance", {})
            tech_s += f"- 现价{z(ma.get('current'))}  MA5:{z(ma.get('ma5'))} MA10:{z(ma.get('ma10'))} MA20:{z(ma.get('ma20'))}\n"
            tech_s += f"- RSI:{rsi.get('value','-')} ({rsi.get('signal','-')})  MACD:{macd.get('direction','-')}\n"
            tech_s += f"- 布林带:{bb.get('position','-')}  支撑:{z(sr.get('support'))}  阻力:{z(sr.get('resistance'))}\n"
            if perf: tech_s += f"- 今日:{perf.get('pct_1d','-')}%  5日:{perf.get('pct_5d','-')}%\n"
        else:
            tech_s += "- 暂无数据\n"
        news_s = "## 🔍 全网消息\n"
        for r in search_results[:3]:
            news_s += f"- {r.get('title','')}\n  {r.get('snippet','')[:100]}\n"
        quote_s = "## 💹 行情\n"
        if quote:
            quote_s += f"- 现价:{z(quote.get('price'))}  涨跌:{quote.get('change','-')}({quote.get('changePct','-')}%)\n"
        prompt = f"""你是一位资深A股分析师。请对以下股票做简要分析：
【{stock_code} {tech.get('name',stock_code)}】
{quote_s}{tech_s}{news_s}
分析要求（每点1-2句话）：
1. **技术面** 2. **消息面** 3. **关键价位** 4. **短线观点** 5. **风险**
最后给出 **综合评级：X/10 ⭐ （买入/卖出/持有）**"""
        try:
            stream = ai_service_module.client.chat.completions.create(
                model="deepseek-chat",
                messages=[
                    {"role": "system", "content": "你是一位专业、客观的A股分析师，回答简洁直接。"},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.3, max_tokens=1000, stream=True,
            )
            for chunk in stream:
                text = chunk.choices[0].delta.content or ""
                if text:
                    yield f"data: {_json.dumps({'type': 'text', 'text': text})}\n\n"
            yield f"data: {_json.dumps({'type': 'done'})}\n\n"
        except Exception as e:
            yield f"data: {_json.dumps({'error': str(e)})}\n\n"
    return StreamingResponse(generate(), media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"})


@app.get("/api/stock-price-history/{stock_code}")
def stock_price_history(stock_code: str, period: str = "6mo"):
    """获取个股历史价格（用于前端图表）"""
    return {"data": get_stock_price_history(stock_code, period)}


# =========================================
#  自选股
# =========================================
class WatchImport(BaseModel):
    stocks: list[dict]  # [{code, name}, ...]


@app.get("/api/watchlist")
def list_watchlist(db: Session = Depends(get_db)):
    stocks = db.query(StockWatch).order_by(StockWatch.added_at.desc()).all()
    return {"data": [{"id": s.id, "stock_code": s.stock_code, "stock_name": s.stock_name,
                      "note": s.note, "added_at": s.added_at.isoformat()} for s in stocks]}


@app.post("/api/watchlist/import")
def import_watchlist(data: WatchImport, db: Session = Depends(get_db)):
    imported = skipped = 0
    for item in data.stocks:
        code = item.get("code", "").strip()
        name = item.get("name", "").strip()
        if not code:
            continue
        exist = db.query(StockWatch).filter(StockWatch.stock_code == code).first()
        if exist:
            skipped += 1
            continue
        db.add(StockWatch(stock_code=code, stock_name=name or code))
        imported += 1
    db.commit()
    return {"ok": True, "imported": imported, "skipped": skipped}


@app.delete("/api/watchlist/{watch_id}")
def delete_watch(watch_id: int, db: Session = Depends(get_db)):
    item = db.query(StockWatch).filter(StockWatch.id == watch_id).first()
    if not item:
        raise HTTPException(404, "自选股不存在")
    db.delete(item)
    db.commit()
    return {"ok": True}


@app.get("/api/watchlist/batch-analysis")
def batch_analysis(db: Session = Depends(get_db)):
    """获取所有自选股的批量技术分析"""
    stocks = db.query(StockWatch).all()
    from stock_analysis import get_technical_analysis
    results = []
    for s in stocks:
        analysis = get_technical_analysis(s.stock_code, period="3mo")
        if analysis.get("available"):
            results.append(analysis)
    return {"data": results}


@app.get("/api/watchlist/overview")
def watchlist_overview(db: Session = Depends(get_db)):
    """批量获取自选股现价、赛道、多周期涨幅（并行抓取）"""
    stocks = db.query(StockWatch).all()
    from stock_analysis import get_stock_overview
    from concurrent.futures import ThreadPoolExecutor, as_completed
    import concurrent.futures

    results = []
    with ThreadPoolExecutor(max_workers=10) as executor:
        futures = {executor.submit(get_stock_overview, s.stock_code): s for s in stocks}
        for future in as_completed(futures, timeout=60):
            s = futures[future]
            try:
                overview = future.result(timeout=10)
                overview["id"] = s.id
                overview["stock_name"] = s.stock_name
                results.append(overview)
            except concurrent.futures.TimeoutError:
                results.append({
                    "id": s.id, "stock_code": s.stock_code, "stock_name": s.stock_name,
                    "price": None, "sector": "", "pct_5d": None, "pct_30d": None,
                    "pct_180d": None, "pct_1d": None,
                })
            except Exception:
                pass
    return {"data": results}


# =========================================
#  UP主观点分析
# =========================================
class UpConfig(BaseModel):
    uids: Optional[list[str]] = None
    max_videos_per_up: Optional[int] = None
    enabled: Optional[bool] = None


class UpSubmitData(BaseModel):
    raw_text: str


@app.get("/api/up/config")
def up_get_config():
    return up_get_config()


@app.post("/api/up/config")
def up_update_config(cfg: UpConfig):
    updates = {k: v for k, v in cfg.model_dump().items() if v is not None}
    return up_update_config(updates)


@app.post("/api/up/fetch")
def up_fetch():
    report = run_pipeline()
    return {"ok": True, "report": report}


@app.get("/api/up/analysis")
def up_get_analysis():
    return get_latest_analysis()


@app.post("/api/up/submit")
def up_submit_data(data: UpSubmitData):
    from datetime import datetime
    video_data = {
        "fetch_time": datetime.now().isoformat(),
        "data": {
            "_manual": {
                "name": "📺 浏览器采集",
                "videos": [{"title": line.strip(), "description": "", "play": 0, "length": ""}
                          for line in data.raw_text.strip().split("\n") if line.strip()],
            }
        },
    }
    report = analyze_videos(video_data)
    return {"ok": True, "report": report}


# =========================================
#  操盘名言警句
# =========================================
@app.get("/api/quote/random")
def random_quote():
    return get_random_quote()


# =========================================
#  观点分析（公众号/抖音/B站）
# =========================================
class OpinionAnalyzeRequest(BaseModel):
    platform: str  # "wechat" | "douyin" | "bilibili"
    raw_text: str


class OpinionCompareRequest(BaseModel):
    douyin_text: str = ""
    wechat_text: str = ""
    bilibili_text: str = ""


@app.post("/api/opinion/analyze")
def opinion_analyze(req: OpinionAnalyzeRequest):
    result = analyze_opinion(req.platform, req.raw_text)
    return {"result": result}


@app.post("/api/opinion/compare")
def opinion_compare(req: OpinionCompareRequest):
    result = compare_opinions(
        douyin_text=req.douyin_text,
        wechat_text=req.wechat_text,
        bilibili_text=req.bilibili_text,
    )
    return {"result": result}


# =========================================
#  AI 复盘分析（对标复盘内容）
# =========================================
@app.post("/api/ai/review-analysis")
def ai_review_analysis(db: Session = Depends(get_db)):
    """用AI对标复盘记录进行分析"""
    if not hasattr(ai_service_module, 'client') or not ai_service_module.client:
        return {"result": "⚠️ AI 未配置"}
    reviews = db.query(Review).order_by(Review.trade_date.desc()).limit(20).all()
    if not reviews:
        return {"result": "📭 暂无复盘记录"}
    from ai_service import get_recent_context
    context = get_recent_context(db)
    prompt = f"""你是一位专业的交易复盘分析师。请根据以下用户的复盘记录和交易数据，对标分析用户的复盘质量。

{context}

## 分析要求

### 1️⃣ 复盘全面性评估
- 用户的复盘覆盖了哪些方面（买卖点、情绪、纪律、市场环境）？
- 漏掉了哪些重要方面？

### 2️⃣ 复盘与交易的一致性
- 复盘中说要做的，实际做了没有？
- 复盘中的风险提示，后面的交易有没有遵守？

### 3️⃣ 自我认知准确性
- 用户对自己的判断是否符合实际交易表现？
- 是否夸大了自己的某个优点或忽略了某个缺点？

### 4️⃣ 改进建议
- 复盘格式和内容上有哪些可优化之处？
- 有哪些交易问题是反复出现但从未在复盘中提及的？

请给出诚实的分析，每个观点都要引用具体复盘记录或交易数据。"""
    try:
        resp = ai_service_module.client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": ai_service_module.REVIEW_SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.4,
            max_tokens=3000,
        )
        return {"result": resp.choices[0].message.content}
    except Exception as e:
        return {"result": f"⚠️ 分析出错: {e}"}


# =========================================
#  AI 交割单分析
# =========================================
@app.post("/api/ai/trade-analysis")
def ai_trade_analysis(db: Session = Depends(get_db)):
    """用AI分析交割单数据"""
    if not hasattr(ai_service_module, 'client') or not ai_service_module.client:
        return {"result": "⚠️ AI 未配置"}
    from ai_service import get_recent_context
    context = get_recent_context(db)
    prompt = f"""你是一位顶级的交易数据分析师。请根据以下用户的交易数据，进行专业的交割单分析。

{context}

## 分析要求

### 1️⃣ 交易行为画像
- 交易频率：是偏短线/中线/长线？
- 仓位管理：单笔仓位比例，是否合理？
- 买卖习惯：左侧交易还是右侧？追涨还是低吸？

### 2️⃣ 胜率与盈亏比
- 整体胜率如何？
- 哪类交易赚钱最多（买入/卖出、什么板块）？
- 哪类交易亏钱最多？
- 盈亏比是否合理？

### 3️⃣ 具体股票分析
- 赚钱最多的股票：做对了什么？
- 亏钱最多的股票：哪里错了？
- 持仓周期与收益的关系

### 4️⃣ 量化建议
- 给出具体的交易纪律建议（仓位上限、止损幅度等）
- 建议优化的方向

请用数据说话，每个观点都要有具体数据支撑。"""
    try:
        resp = ai_service_module.client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": ai_service_module.REVIEW_SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.4,
            max_tokens=3000,
        )
        return {"result": resp.choices[0].message.content}
    except Exception as e:
        return {"result": f"⚠️ 分析出错: {e}"}


# =========================================
#  AI 操作指南（结合观点+交易+复盘，带三个按钮选择观点源）
# =========================================
class GuideRequest(BaseModel):
    use_douyin: bool = False
    use_wechat: bool = False
    use_bilibili: bool = False
    douyin_text: str = ""
    wechat_text: str = ""
    bilibili_text: str = ""


@app.post("/api/ai/guide")
def ai_guide(req: GuideRequest, db: Session = Depends(get_db)):
    """用AI综合给出操作指南"""
    if not hasattr(ai_service_module, 'client') or not ai_service_module.client:
        return {"result": "⚠️ AI 未配置"}
    from ai_service import get_recent_context
    context = get_recent_context(db)

    opinion_parts = []
    if req.use_douyin and req.douyin_text.strip():
        opinion_parts.append(f"【抖音观点】\n{req.douyin_text}")
    if req.use_wechat and req.wechat_text.strip():
        opinion_parts.append(f"【公众号观点】\n{req.wechat_text}")
    if req.use_bilibili and req.bilibili_text.strip():
        opinion_parts.append(f"【B站观点】\n{req.bilibili_text}")

    opinion_section = "\n\n---\n\n".join(opinion_parts) if opinion_parts else "（未选择任何观点源）"

    prompt = f"""你是一位实战派A股投资顾问。请根据以下三方面信息，给出综合操作指南。

## 📊 交易数据
{context}

## 📺 市场观点
{opinion_section}

## 分析要求

### 1️⃣ 数据面分析
- 基于用户的持仓和交易记录，当前状态如何？

### 2️⃣ 观点面分析
- 结合选择的观点源，市场当前的主要方向是什么？
- 观点与用户持仓是否匹配？

### 3️⃣ 综合操作指南
- 具体到每只持仓股票的操作建议（持有/加仓/减仓/止损）
- 仓位整体建议
- 重点关注方向
- 风险提示

要求：
- 必须给出具体操作建议，不要笼统
- 操作建议必须结合用户的实际持仓
- 若观点源与持仓有冲突，优先尊重数据面的事实
"""
    try:
        resp = ai_service_module.client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": ai_service_module.SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.4,
            max_tokens=3000,
        )
        return {"result": resp.choices[0].message.content}
    except Exception as e:
        return {"result": f"⚠️ 分析出错: {e}"}


# =========================================
#  AI 进步总结
# =========================================
@app.post("/api/ai/progress")
def ai_progress(db: Session = Depends(get_db)):
    """用AI分析用户的进步情况"""
    if not hasattr(ai_service_module, 'client') or not ai_service_module.client:
        return {"result": "⚠️ AI 未配置"}
    from ai_service import get_recent_context
    context = get_recent_context(db)
    reviews = db.query(Review).order_by(Review.trade_date.asc()).all()

    review_text = ""
    if reviews:
        review_lines = []
        for r in reviews:
            review_lines.append(f"[{r.trade_date}] {r.title} (情绪:{r.mood})\n{r.content[:300]}")
        review_text = "\n\n".join(review_lines)

    prompt = f"""你是一位严格的交易教练。请根据用户的全部复盘记录和交易数据，分析用户的交易进步情况。

## 📊 交易数据
{context}

## 📝 全部复盘记录（时间顺序）
{review_text if review_text else "暂无复盘记录"}

## 分析要求

### 1️⃣ 进步总结
- 从最早的交易到现在，用户有哪些明显的进步？
- 哪些之前犯过的错误现在已经改掉了？
- 交易纪律、心态、方法上有哪些改善？

### 2️⃣ 顽固问题
- 哪些问题反复出现、始终没有解决？
- 这是认知问题还是执行问题？

### 3️⃣ 进步指数评估
- 给用户的交易水平打分（1-10分）
- 相比上一阶段提升了多少？

### 4️⃣ 下阶段成长方向
- 最应该集中突破的3个方向
- 每个方向的具体训练方法

请极度诚实，不要安慰，直击要害。"""
    try:
        resp = ai_service_module.client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": ai_service_module.REVIEW_SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            temperature=0.4,
            max_tokens=3000,
        )
        return {"result": resp.choices[0].message.content}
    except Exception as e:
        return {"result": f"⚠️ 分析出错: {e}"}


# =========================================
#  个股详情 & 行情
# =========================================
@app.get("/api/stocks/{stock_code}/detail")
def stock_detail(stock_code: str, db: Session = Depends(get_db)):
    """单只股票详细交易记录 + 实时行情"""
    return get_stock_detail(db, stock_code)


@app.get("/api/stocks/prices")
def stock_prices(codes: str = Query("", description="逗号分隔的股票代码")):
    """批量获取个股实时行情"""
    if not codes:
        return {"data": {}}
    code_list = [c.strip() for c in codes.split(",") if c.strip()]
    return {"data": fetch_stock_prices(code_list)}


# =========================================
#  板块数据
# =========================================
@app.get("/api/sectors/hot")
def sectors_hot():
    """获取热门板块"""
    return {"data": get_hot_sectors()}


@app.get("/api/sectors/declining")
def sectors_declining():
    """获取走弱板块"""
    return {"data": get_declining_sectors()}


@app.get("/api/sectors/recovering")
def sectors_recovering():
    """获取回暖板块"""
    return {"data": get_recovering_sectors()}


# =========================================
#  股票搜索
# =========================================
@app.get("/api/stocks/search")
def stocks_search(q: str = Query(..., description="搜索关键词（代码或名称）")):
    """搜索A股股票（使用新浪 suggest API）"""
    import urllib.request
    import urllib.parse
    import re

    if not q.strip():
        return {"data": []}
    url = f"https://suggest3.sinajs.cn/suggest/type=11&key={urllib.parse.quote(q)}&name=suggest"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            raw = resp.read().decode("gbk", errors="ignore")
        # Response format: var suggest = "...";  where content is tab-separated
        match = re.search(r'"([^"]*)"', raw)
        if not match:
            return {"data": []}
        content = match.group(1)
        if not content.strip():
            return {"data": []}
        parts = content.split(";")
        results = []
        for part in parts:
            fields = part.split(",")
            if len(fields) >= 3:
                results.append({
                    "code": fields[2].strip(),
                    "name": fields[3].strip() if len(fields) > 3 else "",
                    "market": fields[0].strip(),
                })
        return {"data": results}
    except Exception as e:
        return {"data": [], "error": str(e)}


# =========================================
#  自选股分组
# =========================================
class GroupCreate(BaseModel):
    name: str


class GroupUpdate(BaseModel):
    name: str


class StockGroupSet(BaseModel):
    group_id: int | None = None


class WatchAdd(BaseModel):
    code: str
    name: str


@app.get("/api/watchlist/groups")
def list_groups(db: Session = Depends(get_db)):
    """列出所有分组及每个分组的股票数量"""
    groups = db.query(StockWatchGroup).order_by(StockWatchGroup.sort_order).all()
    result = []
    for g in groups:
        d = group_to_dict(g)
        d["stock_count"] = db.query(StockWatchTag).filter(StockWatchTag.group_id == g.id).count()
        result.append(d)
    return {"data": result}


@app.post("/api/watchlist/groups")
def create_group(data: GroupCreate, db: Session = Depends(get_db)):
    """创建新分组"""
    existing = db.query(StockWatchGroup).filter(StockWatchGroup.name == data.name).first()
    if existing:
        raise HTTPException(400, "分组名称已存在")
    group = StockWatchGroup(name=data.name)
    db.add(group)
    db.commit()
    db.refresh(group)
    d = group_to_dict(group)
    d["stock_count"] = 0
    return d


@app.delete("/api/watchlist/groups/{group_id}")
def delete_group(group_id: int, db: Session = Depends(get_db)):
    """删除分组（同时删除该分组下所有标签）"""
    group = db.query(StockWatchGroup).filter(StockWatchGroup.id == group_id).first()
    if not group:
        raise HTTPException(404, "分组不存在")
    db.query(StockWatchTag).filter(StockWatchTag.group_id == group_id).delete(synchronize_session=False)
    db.delete(group)
    db.commit()
    return {"ok": True}


@app.put("/api/watchlist/groups/{group_id}")
def rename_group(group_id: int, data: GroupUpdate, db: Session = Depends(get_db)):
    """重命名分组"""
    group = db.query(StockWatchGroup).filter(StockWatchGroup.id == group_id).first()
    if not group:
        raise HTTPException(404, "分组不存在")
    group.name = data.name
    db.commit()
    db.refresh(group)
    return group_to_dict(group)


@app.get("/api/watchlist/groups/{group_id}")
def get_group_stocks(group_id: int, db: Session = Depends(get_db)):
    """获取分组内的所有股票"""
    group = db.query(StockWatchGroup).filter(StockWatchGroup.id == group_id).first()
    if not group:
        raise HTTPException(404, "分组不存在")
    tags = db.query(StockWatchTag).filter(StockWatchTag.group_id == group_id).all()
    codes = [t.stock_code for t in tags]
    stocks = db.query(StockWatch).filter(StockWatch.stock_code.in_(codes)).all()
    stock_map = {s.stock_code: s for s in stocks}
    result = []
    for code in codes:
        s = stock_map.get(code)
        result.append({
            "id": s.id if s else None,
            "stock_code": code,
            "stock_name": s.stock_name if s else code,
            "note": s.note if s else "",
            "added_at": s.added_at.isoformat() if s and s.added_at else "",
        })
    return {"data": result, "group": group_to_dict(group)}


@app.put("/api/watchlist/{watch_id}/group")
def set_stock_group(watch_id: int, data: StockGroupSet, db: Session = Depends(get_db)):
    """设置/更改某只自选股的分组"""
    item = db.query(StockWatch).filter(StockWatch.id == watch_id).first()
    if not item:
        raise HTTPException(404, "自选股不存在")
    # Remove all existing tags for this stock
    db.query(StockWatchTag).filter(StockWatchTag.stock_code == item.stock_code).delete(synchronize_session=False)
    if data.group_id is not None:
        group = db.query(StockWatchGroup).filter(StockWatchGroup.id == data.group_id).first()
        if not group:
            raise HTTPException(404, "分组不存在")
        tag = StockWatchTag(stock_code=item.stock_code, group_id=data.group_id)
        db.add(tag)
    db.commit()
    return {"ok": True}


@app.post("/api/watchlist/add")
def add_watch_stock(data: WatchAdd, db: Session = Depends(get_db)):
    """添加自选股（按代码+名称）"""
    code = data.code.strip()
    name = data.name.strip() or code
    exist = db.query(StockWatch).filter(StockWatch.stock_code == code).first()
    if exist:
        raise HTTPException(400, "该股票已在自选列表中")
    item = StockWatch(stock_code=code, stock_name=name)
    db.add(item)
    db.commit()
    db.refresh(item)
    return {
        "id": item.id,
        "stock_code": item.stock_code,
        "stock_name": item.stock_name,
        "note": item.note,
        "added_at": item.added_at.isoformat(),
    }


# =========================================
#  观点内容持久化（B站/抖音/公众号）
# =========================================
class OpinionSave(BaseModel):
    platform: str          # bilibili / douyin / wechat
    raw_text: str = ""


@app.get("/api/opinion/entries")
def list_opinion_entries(db: Session = Depends(get_db)):
    """获取所有平台的观点文本（供跨平台对比/恢复使用）"""
    entries = db.query(OpinionEntry).all()
    return {"data": [opinion_entry_to_dict(o) for o in entries]}


@app.get("/api/opinion/entries/{platform}")
def get_opinion_entry(platform: str, db: Session = Depends(get_db)):
    """获取指定平台的最新观点文本"""
    entry = db.query(OpinionEntry).filter(OpinionEntry.platform == platform).first()
    if not entry:
        return {"platform": platform, "raw_text": "", "updated_at": None}
    return opinion_entry_to_dict(entry)


@app.post("/api/opinion/entries")
def save_opinion_entry(data: OpinionSave, db: Session = Depends(get_db)):
    """保存指定平台的观点文本（upsert，保留最新）"""
    platform = data.platform.strip().lower()
    if platform not in ("bilibili", "douyin", "wechat"):
        raise HTTPException(400, "platform 必须是 bilibili/douyin/wechat")
    entry = db.query(OpinionEntry).filter(OpinionEntry.platform == platform).first()
    if entry:
        entry.raw_text = data.raw_text
    else:
        entry = OpinionEntry(platform=platform, raw_text=data.raw_text)
        db.add(entry)
    db.commit()
    db.refresh(entry)
    return opinion_entry_to_dict(entry)


# =========================================
#  AI 分析结果持久化（历史回顾）
# =========================================
class AnalysisSave(BaseModel):
    analysis_type: str = "opinion"
    platform: str = ""
    title: str = ""
    input_summary: str = ""
    result: str = ""


@app.get("/api/analysis-records")
def list_analysis_records(
    analysis_type: Optional[str] = Query(None),
    platform: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """历史分析记录列表（可筛选类型/平台，分页）"""
    q = db.query(AnalysisRecord)
    if analysis_type:
        q = q.filter(AnalysisRecord.analysis_type == analysis_type)
    if platform:
        q = q.filter(AnalysisRecord.platform == platform)
    total = q.count()
    records = q.order_by(AnalysisRecord.created_at.desc()) \
        .offset((page - 1) * page_size).limit(page_size).all()
    return {"total": total, "page": page, "page_size": page_size, "data": [analysis_record_to_dict(r) for r in records]}


@app.get("/api/analysis-records/{record_id}")
def get_analysis_record(record_id: int, db: Session = Depends(get_db)):
    record = db.query(AnalysisRecord).filter(AnalysisRecord.id == record_id).first()
    if not record:
        raise HTTPException(404, "分析记录不存在")
    return analysis_record_to_dict(record)


@app.post("/api/analysis-records")
def save_analysis_record(data: AnalysisSave, db: Session = Depends(get_db)):
    """保存一条 AI 分析结果"""
    if not data.result.strip():
        raise HTTPException(400, "result 不能为空")
    record = AnalysisRecord(
        analysis_type=data.analysis_type or "opinion",
        platform=data.platform or "",
        title=data.title or "",
        input_summary=(data.input_summary or "")[:1000],
        result=data.result,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return analysis_record_to_dict(record)


@app.delete("/api/analysis-records/{record_id}")
def delete_analysis_record(record_id: int, db: Session = Depends(get_db)):
    record = db.query(AnalysisRecord).filter(AnalysisRecord.id == record_id).first()
    if not record:
        raise HTTPException(404, "分析记录不存在")
    db.delete(record)
    db.commit()
    return {"ok": True}


# =========================================
#  今日操作复盘标记持久化 + 胜率统计
# =========================================
class MarkSave(BaseModel):
    trade_date: date
    stock_code: str
    op_index: int = 0
    mark: str   # right / wrong


@app.get("/api/review-marks")
def list_review_marks(
    trade_date: Optional[date] = Query(None),
    db: Session = Depends(get_db),
):
    """获取复盘标记（可按日期过滤；不传日期则返回全部）"""
    q = db.query(ReviewMark)
    if trade_date:
        q = q.filter(ReviewMark.trade_date == trade_date)
    marks = q.order_by(ReviewMark.trade_date.desc(), ReviewMark.stock_code, ReviewMark.op_index).all()
    return {"data": [review_mark_to_dict(m) for m in marks]}


@app.post("/api/review-marks")
def upsert_review_mark(data: MarkSave, db: Session = Depends(get_db)):
    """保存单个复盘标记（upsert：同一股票同一序号覆盖）"""
    if data.mark not in ("right", "wrong"):
        raise HTTPException(400, "mark 必须是 right/wrong")
    existing = db.query(ReviewMark).filter(
        ReviewMark.trade_date == data.trade_date,
        ReviewMark.stock_code == data.stock_code,
        ReviewMark.op_index == data.op_index,
    ).first()
    if existing:
        existing.mark = data.mark
        db.commit()
        db.refresh(existing)
        return review_mark_to_dict(existing)
    mark = ReviewMark(
        trade_date=data.trade_date,
        stock_code=data.stock_code,
        op_index=data.op_index,
        mark=data.mark,
    )
    db.add(mark)
    db.commit()
    db.refresh(mark)
    return review_mark_to_dict(mark)


@app.delete("/api/review-marks/{mark_id}")
def delete_review_mark(mark_id: int, db: Session = Depends(get_db)):
    mark = db.query(ReviewMark).filter(ReviewMark.id == mark_id).first()
    if not mark:
        raise HTTPException(404, "标记不存在")
    db.delete(mark)
    db.commit()
    return {"ok": True}


@app.get("/api/review-marks/stats")
def review_mark_stats(db: Session = Depends(get_db)):
    """做对/做错统计：总次数、胜率、按日趋势"""
    marks = db.query(ReviewMark).all()
    total = len(marks)
    right = sum(1 for m in marks if m.mark == "right")
    wrong = sum(1 for m in marks if m.mark == "wrong")
    win_rate = round(right / total * 100, 1) if total else 0.0

    # 按日统计
    by_date: dict = {}
    for m in marks:
        d = m.trade_date.isoformat()
        if d not in by_date:
            by_date[d] = {"right": 0, "wrong": 0, "total": 0}
        by_date[d][m.mark] += 1
        by_date[d]["total"] += 1

    daily = [
        {
            "date": d,
            **v,
            "win_rate": round(v["right"] / v["total"] * 100, 1) if v["total"] else 0.0,
        }
        for d, v in sorted(by_date.items(), reverse=True)
    ]
    return {
        "total": total,
        "right": right,
        "wrong": wrong,
        "win_rate": win_rate,
        "daily": daily,
    }


# =========================================
FRONTEND_DIST = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
_INDEX_HTML = None
if os.path.isdir(FRONTEND_DIST):
    idx_path = os.path.join(FRONTEND_DIST, "index.html")
    if os.path.exists(idx_path):
        with open(idx_path, "r", encoding="utf-8") as f:
            _INDEX_HTML = f.read()
    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")
    # PWA 静态文件
    for _pwa_file in ["manifest.json", "sw.js", "favicon.svg", "icons.svg"]:
        _pwa_path = os.path.join(FRONTEND_DIST, _pwa_file)
        if os.path.exists(_pwa_path):
            _route = "/" + _pwa_file

            def _make_pwa_route(path: str):
                return lambda: FileResponse(path, media_type={
                    "manifest.json": "application/manifest+json",
                    "sw.js": "application/javascript",
                    "favicon.svg": "image/svg+xml",
                    "icons.svg": "image/svg+xml",
                }.get(os.path.basename(path), "application/octet-stream"))

            app.get(_route, include_in_schema=False)(_make_pwa_route(_pwa_path))


@app.get("/{full_path:path}", include_in_schema=False)
async def spa_fallback(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(404)
    if _INDEX_HTML:
        return HTMLResponse(_INDEX_HTML)
    raise HTTPException(404)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
