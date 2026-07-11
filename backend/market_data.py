"""
A股实时行情服务 - 支持大盘指数 + 个股实时价格
数据源：腾讯财经（稳定免费，无需API Key）
"""
import json
import os
import re
import requests

# 缓存文件：保存上一笔成功获取的行情数据
CACHE_FILE = os.path.join(os.path.dirname(__file__), ".market_cache.json")

def _load_cache():
    try:
        with open(CACHE_FILE) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return None

def _save_cache(data: list):
    try:
        with open(CACHE_FILE, "w") as f:
            json.dump(data, f, ensure_ascii=False)
    except Exception:
        pass

# 腾讯行情对应的指数代码
INDEX_MAP = {
    "sh000001": {"name": "上证指数", "short": "上证"},
    "sz399001": {"name": "深证成指", "short": "深证"},
    "sz399006": {"name": "创业板指", "short": "创业板"},
    "sh000688": {"name": "科创50", "short": "科创"},
    "sh000300": {"name": "沪深300", "short": "沪深300"},
}

# 同花顺实时行情API（备用）
THS_MAP = {
    "sh000001": {"name": "上证指数", "code": "1.000001"},
    "sz399001": {"name": "深证成指", "code": "0.399001"},
    "sz399006": {"name": "创业板指", "code": "0.399006"},
    "sh000688": {"name": "科创50", "code": "1.000688"},
    "sh000300": {"name": "沪深300", "code": "1.000300"},
}

# 腾讯个股代码格式转换
def _to_tencent_code(stock_code: str) -> str:
    """将6位股票代码转为腾讯财经格式"""
    code = stock_code.strip()
    if code.startswith(("6", "9")):
        return f"sh{code}"
    elif code.startswith(("0", "3")):
        return f"sz{code}"
    elif code.startswith(("4", "8")):
        return f"bj{code}"
    return f"sh{code}"


def fetch_market_data() -> list:
    """获取实时大盘行情"""
    data = _fetch_tencent_indices()
    if data:
        _save_cache(data)
        return data
    cached = _load_cache()
    if cached:
        return cached
    return _fallback_data()


def fetch_stock_prices(stock_codes: list[str]) -> dict:
    """获取个股实时行情
    返回: { "sh600519": {name, price, change, changePct, high, low, volume, ...}, ... }
    """
    if not stock_codes:
        return {}
    tencent_codes = [_to_tencent_code(c) for c in stock_codes]
    codes_str = ",".join(tencent_codes)
    url = f"https://qt.gtimg.cn/q={codes_str}"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://gu.qq.com/",
    }
    try:
        r = requests.get(url, headers=headers, timeout=10)
        if r.status_code != 200:
            return {}
        result = {}
        for line in r.text.strip().split("\n"):
            line = line.strip()
            if not line.startswith("v_"):
                continue
            match = re.match(r'v_(\w+)="(.+)"', line)
            if not match:
                continue
            fields = match.group(2).split("~")
            if len(fields) < 40:
                continue
            try:
                current = float(fields[3])
                prev_close = float(fields[4])
                change = current - prev_close
                change_pct = (change / prev_close) * 100
                result[match.group(1)] = {
                    "name": fields[1],
                    "code": fields[2],
                    "price": round(current, 2),
                    "change": round(change, 2),
                    "changePct": round(change_pct, 2),
                    "high": float(fields[33]) if fields[33] else current,
                    "low": float(fields[34]) if fields[34] else current,
                    "open": float(fields[5]) if fields[5] else current,
                    "prevClose": prev_close,
                    "volume": int(fields[6]) if fields[6] else 0,
                    "amount": float(fields[37]) if len(fields) > 37 and fields[37] else 0,
                    "pe": fields[39] if len(fields) > 39 else "-",
                    "turnover": fields[38] if len(fields) > 38 else "-",
                    "timestamp": fields[30] if len(fields) > 30 else "",
                }
            except (ValueError, IndexError):
                continue
        return result
    except Exception:
        return {}


def _fetch_tencent_indices() -> list:
    """腾讯财经API - 大盘指数"""
    codes = ",".join(INDEX_MAP.keys())
    url = f"https://qt.gtimg.cn/q={codes}"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Referer": "https://gu.qq.com/",
    }
    try:
        r = requests.get(url, headers=headers, timeout=10)
        if r.status_code != 200:
            return []
        results = []
        for line in r.text.strip().split("\n"):
            line = line.strip()
            if not line or not line.startswith("v_"):
                continue
            match = re.match(r'v_(\w+)="(.+)"', line)
            if not match:
                continue
            code_key = match.group(1)
            fields = match.group(2).split("~")
            if len(fields) < 40:
                continue
            info = INDEX_MAP.get(code_key)
            if not info:
                continue
            try:
                current = float(fields[3])
                prev_close = float(fields[4])
                change = current - prev_close
                change_pct = (change / prev_close) * 100
                results.append({
                    "code": code_key,
                    "name": info["name"],
                    "price": round(current, 2),
                    "change": round(change, 2),
                    "changePct": round(change_pct, 2),
                    "high": fields[33] if len(fields) > 33 else "-",
                    "low": fields[34] if len(fields) > 34 else "-",
                    "volume": fields[6] if len(fields) > 6 else "0",
                    "timestamp": fields[30] if len(fields) > 30 else "",
                })
            except (ValueError, IndexError):
                continue
        return results
    except Exception:
        return []


def _fallback_data() -> list:
    return [
        {"code": "sh000001", "name": "上证指数", "price": "--", "change": "--", "changePct": "--", "high": "--", "low": "--", "volume": "0", "timestamp": ""},
        {"code": "sz399001", "name": "深证成指", "price": "--", "change": "--", "changePct": "--", "high": "--", "low": "--", "volume": "0", "timestamp": ""},
        {"code": "sz399006", "name": "创业板指", "price": "--", "change": "--", "changePct": "--", "high": "--", "low": "--", "volume": "0", "timestamp": ""},
        {"code": "sh000688", "name": "科创50", "price": "--", "change": "--", "changePct": "--", "high": "--", "low": "--", "volume": "0", "timestamp": ""},
    ]
