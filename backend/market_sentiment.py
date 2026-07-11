"""大盘情绪仪表盘 — 涨跌家数、成交额、北向资金、市场情绪
"""
import time
import requests
import logging

logger = logging.getLogger(__name__)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Referer": "https://quote.eastmoney.com/",
}

_cache = {}
_CACHE_TTL = 60  # 1分钟缓存


def _cache_get(key: str):
    entry = _cache.get(key)
    if entry and time.time() - entry["ts"] < _CACHE_TTL:
        return entry["data"]
    return None


def _cache_set(key: str, data):
    _cache[key] = {"data": data, "ts": time.time()}


def get_market_sentiment() -> dict:
    """获取市场情绪数据：涨跌家数、成交额、北向资金"""
    cached = _cache_get("sentiment")
    if cached:
        return cached

    result = {
        "shanghai": {"up": 0, "down": 0, "flat": 0, "total": 0},
        "shenzhen": {"up": 0, "down": 0, "flat": 0, "total": 0},
        "total": {"up": 0, "down": 0, "flat": 0, "total": 0},
        "volume": {"sh": 0, "sz": 0, "total": 0},
        "northbound": {"sh_net": 0, "sz_net": 0, "total_net": 0},
    }

    try:
        # 涨跌家数 — 上证
        resp_sh = requests.get(
            "https://push2.eastmoney.com/api/qt/clist/get"
            "?cb=jQuery"
            "&pn=1&pz=5000&po=0&np=1"
            "&ut=bd1d9ddb04089700cf9c27f6f7426281"
            "&fltt=2&invt=2"
            "&fid=f3"
            "&fs=m:0+t:6,m:0+t:80"
            "&fields=f2,f3",
            headers=HEADERS, timeout=10
        )
        if resp_sh.status_code == 200:
            data = resp_sh.json()
            diff = (data.get("data") or {}).get("diff", [])
            up = sum(1 for d in diff if d.get("f3", 0) > 0)
            down = sum(1 for d in diff if d.get("f3", 0) < 0)
            flat = len(diff) - up - down
            result["shanghai"] = {"up": up, "down": down, "flat": flat, "total": len(diff)}
            result["total"]["up"] += up
            result["total"]["down"] += down
            result["total"]["flat"] += flat
            result["total"]["total"] += len(diff)

        # 涨跌家数 — 深证
        resp_sz = requests.get(
            "https://push2.eastmoney.com/api/qt/clist/get"
            "?cb=jQuery"
            "&pn=1&pz=5000&po=0&np=1"
            "&ut=bd1d9ddb04089700cf9c27f6f7426281"
            "&fltt=2&invt=2"
            "&fid=f3"
            "&fs=m:1+t:2,m:1+t:23"
            "&fields=f2,f3",
            headers=HEADERS, timeout=10
        )
        if resp_sz.status_code == 200:
            data = resp_sz.json()
            diff = (data.get("data") or {}).get("diff", [])
            up = sum(1 for d in diff if d.get("f3", 0) > 0)
            down = sum(1 for d in diff if d.get("f3", 0) < 0)
            flat = len(diff) - up - down
            result["shenzhen"] = {"up": up, "down": down, "flat": flat, "total": len(diff)}
            result["total"]["up"] += up
            result["total"]["down"] += down
            result["total"]["flat"] += flat
            result["total"]["total"] += len(diff)

        # 成交额 — 沪市
        try:
            r = requests.get(
                "https://push2.eastmoney.com/api/qt/stock/fflow/kline/get"
                "?secid=1.000001&fields1=f1,f2&fields2=f51,f52,f53&klt=1&lmt=1",
                headers=HEADERS, timeout=10
            )
            if r.status_code == 200:
                d = r.json()
                klines = (d.get("data") or {}).get("klines", [])
                if klines:
                    # 格式: "2026-07-11,净流入(万元),成交额(万元)"
                    parts = klines[0].split(",")
                    if len(parts) >= 3:
                        result["volume"]["sh"] = float(parts[2]) if parts[2] else 0
        except Exception:
            pass

        # 北向资金
        try:
            r = requests.get(
                "https://push2.eastmoney.com/api/qt/kamt.kline/get"
                "?fields1=f1,f2,f3&fields2=f51,f52,f53&klt=1&lmt=1&secid=1.000001",
                headers=HEADERS, timeout=10
            )
            if r.status_code == 200:
                d = r.json()
                data = d.get("data", {})
                hk2sh = data.get("hk2sh", [])
                hk2sz = data.get("hk2sz", [])
                if hk2sh:
                    parts = hk2sh[0].split(",")
                    sh_net = float(parts[1]) if len(parts) > 1 and parts[1] else 0
                else:
                    sh_net = 0
                if hk2sz:
                    parts = hk2sz[0].split(",")
                    sz_net = float(parts[1]) if len(parts) > 1 and parts[1] else 0
                else:
                    sz_net = 0
                result["northbound"] = {
                    "sh_net": round(sh_net / 10000, 2),  # 万元→亿
                    "sz_net": round(sz_net / 10000, 2),
                    "total_net": round((sh_net + sz_net) / 10000, 2),
                }
        except Exception:
            pass

        _cache_set("sentiment", result)
    except Exception as e:
        logger.warning(f"市场情绪数据获取失败: {e}")

    return result
