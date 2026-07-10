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

from models import init_db, get_db, Review, Trade, StockWatch, review_to_dict, trade_to_dict, find_duplicate_trade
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
