"""
股票技术面分析模块 — 基于 yfinance
对 A股代码自动适配：6xxxxx → .SS, 0/3xxxxx → .SZ
"""
import yfinance as yf
import pandas as pd
import ta
import time
from datetime import datetime, timedelta

# 简单内存缓存（5分钟过期）
_cache = {}
_CACHE_TTL = 300  # 5秒

def _cache_get(key: str):
    entry = _cache.get(key)
    if entry and time.time() - entry["ts"] < _CACHE_TTL:
        return entry["data"]
    return None

def _cache_set(key: str, data):
    _cache[key] = {"data": data, "ts": time.time()}

def _a2y(code: str) -> str:
    """A股代码转 Yahoo Finance 格式"""
    code = code.strip()
    if code.endswith((".SS", ".SZ")):
        return code
    if code.startswith(("6", "9")):
        return f"{code}.SS"
    return f"{code}.SZ"

def get_technical_analysis(stock_code: str, period: str = "3mo") -> dict:
    """获取技术面分析指标"""
    cache_key = f"tech_{stock_code}_{period}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    symbol = _a2y(stock_code)
    try:
        ticker = yf.Ticker(symbol)
        hist = ticker.history(period=period, interval="1d")
        if hist.empty or len(hist) < 20:
            return {"stock_code": stock_code, "error": "数据不足", "available": False}

        close = hist["Close"]
        analysis = {"stock_code": stock_code, "available": True, "indicators": {}}

        # 均线
        ma5 = close.rolling(5).mean().iloc[-1] if len(close) >= 5 else None
        ma10 = close.rolling(10).mean().iloc[-1] if len(close) >= 10 else None
        ma20 = close.rolling(20).mean().iloc[-1] if len(close) >= 20 else None
        ma60 = close.rolling(60).mean().iloc[-1] if len(close) >= 60 else None
        current = float(close.iloc[-1])

        analysis["indicators"]["moving_averages"] = {
            "current": round(current, 2),
            "ma5": round(float(ma5), 2) if ma5 is not None else None,
            "ma10": round(float(ma10), 2) if ma10 is not None else None,
            "ma20": round(float(ma20), 2) if ma20 is not None else None,
            "ma60": round(float(ma60), 2) if ma60 is not None else None,
        }

        # RSI(14)
        rsi = ta.momentum.rsi(close, window=14)
        rsi_val = float(rsi.iloc[-1]) if not rsi.empty else None
        analysis["indicators"]["rsi"] = {
            "value": round(rsi_val, 1) if rsi_val else None,
            "signal": "超买" if rsi_val and rsi_val > 70 else ("超卖" if rsi_val and rsi_val < 30 else "中性"),
        }

        # MACD
        macd = ta.trend.macd(close)
        macd_signal = ta.trend.macd_signal(close)
        macd_hist = ta.trend.macd_diff(close)
        analysis["indicators"]["macd"] = {
            "macd": round(float(macd.iloc[-1]), 3) if not macd.empty else None,
            "signal": round(float(macd_signal.iloc[-1]), 3) if not macd_signal.empty else None,
            "histogram": round(float(macd_hist.iloc[-1]), 3) if not macd_hist.empty else None,
            "direction": "多头" if not macd_hist.empty and macd_hist.iloc[-1] > 0 else "空头",
        }

        # 布林带
        bb_high = ta.volatility.bollinger_hband(close)
        bb_low = ta.volatility.bollinger_lband(close)
        bb_mid = ta.volatility.bollinger_mavg(close)
        analysis["indicators"]["bollinger"] = {
            "upper": round(float(bb_high.iloc[-1]), 2) if not bb_high.empty else None,
            "mid": round(float(bb_mid.iloc[-1]), 2) if not bb_mid.empty else None,
            "lower": round(float(bb_low.iloc[-1]), 2) if not bb_low.empty else None,
            "position": "上轨之上" if current > bb_high.iloc[-1] else "下轨之下" if current < bb_low.iloc[-1] else "中轨附近",
        }

        # 成交量分析
        vol = hist["Volume"]
        vol_ma20 = vol.rolling(20).mean().iloc[-1] if len(vol) >= 20 else None
        vol_ratio = float(vol.iloc[-1] / vol_ma20) if vol_ma20 and vol_ma20 > 0 else None
        analysis["indicators"]["volume"] = {
            "current": int(vol.iloc[-1]),
            "avg_20": int(vol_ma20) if vol_ma20 else None,
            "ratio": round(vol_ratio, 2) if vol_ratio else None,
        }

        # 近5日涨跌幅
        if len(close) >= 5:
            pct_1d = (close.iloc[-1] - close.iloc[-2]) / close.iloc[-2] * 100
            pct_5d = (close.iloc[-1] - close.iloc[-5]) / close.iloc[-5] * 100
            analysis["indicators"]["performance"] = {
                "pct_1d": round(float(pct_1d), 2),
                "pct_5d": round(float(pct_5d), 2),
            }

        # 支撑阻力位（近20日高低点）
        recent = hist.tail(20)
        analysis["indicators"]["support_resistance"] = {
            "support": round(float(recent["Low"].min()), 2),
            "resistance": round(float(recent["High"].max()), 2),
        }

        # 股票名称
        info = ticker.info
        analysis["name"] = info.get("longName") or info.get("shortName") or stock_code
        analysis["sector"] = info.get("sector", "")

        _cache_set(cache_key, analysis)
        return analysis

    except Exception as e:
        return {"stock_code": stock_code, "error": str(e), "available": False}


def get_stock_price_history(stock_code: str, period: str = "6mo") -> list:
    """获取股票历史价格（用于前端画图）"""
    symbol = _a2y(stock_code)
    try:
        ticker = yf.Ticker(symbol)
        hist = ticker.history(period=period, interval="1d")
        if hist.empty:
            return []
        records = []
        for date, row in hist.iterrows():
            records.append({
                "date": date.strftime("%Y-%m-%d"),
                "open": round(float(row["Open"]), 2),
                "high": round(float(row["High"]), 2),
                "low": round(float(row["Low"]), 2),
                "close": round(float(row["Close"]), 2),
                "volume": int(row["Volume"]),
            })
        return records
    except Exception:
        return []


def get_stock_overview(stock_code: str) -> dict:
    """获取股票现价、赛道、多周期涨跌幅（缓存友好）"""
    cache_key = f"overview_{stock_code}"
    cached = _cache_get(cache_key)
    if cached:
        return cached

    symbol = _a2y(stock_code)
    result = {"stock_code": stock_code, "price": None, "sector": "",
              "pct_5d": None, "pct_30d": None, "pct_180d": None, "pct_1d": None}
    try:
        ticker = yf.Ticker(symbol)
        info = ticker.info
        result["sector"] = info.get("sector", "")
        result["name"] = info.get("longName") or info.get("shortName") or stock_code
    except Exception:
        pass
    try:
        hist = ticker.history(period="6mo", interval="1d")
        if not hist.empty:
            close = hist["Close"]
            current = float(close.iloc[-1])
            result["price"] = round(current, 2)
            def calc_pct(days: int):
                if len(close) >= days + 1:
                    return round((current - float(close.iloc[-(days + 1)])) / float(close.iloc[-(days + 1)]) * 100, 2)
                if len(close) >= 2:
                    return round((current - float(close.iloc[0])) / float(close.iloc[0]) * 100, 2)
                return None
            result["pct_1d"] = calc_pct(1)
            result["pct_5d"] = calc_pct(5)
            result["pct_30d"] = calc_pct(30)
            result["pct_180d"] = calc_pct(180)
    except Exception:
        pass
    _cache_set(cache_key, result)
    return result
