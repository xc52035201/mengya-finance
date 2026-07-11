"""
A股板块数据分析模块 — 东方财富免费API
提供热门板块、180日领跌板块、超跌反弹板块查询
"""
import time
import requests
import logging

logger = logging.getLogger(__name__)

# ============================================================
# 缓存
# ============================================================
_cache = {}
_CACHE_TTL = 300  # 5 分钟


def _cache_get(key: str):
    entry = _cache.get(key)
    if entry and time.time() - entry["ts"] < _CACHE_TTL:
        return entry["data"]
    return None


def _cache_set(key: str, data):
    _cache[key] = {"data": data, "ts": time.time()}


# ============================================================
# 常量
# ============================================================
HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0.0.0 Safari/537.36"
    ),
    "Referer": "https://quote.eastmoney.com/",
}

# 行业板块列表 API（fs=m:90+t:2 = 行业板块）
SECTOR_LIST_URL = (
    "https://push2.eastmoney.com/api/qt/clist/get"
    "?cb=jQuery"
    "&pn=1&pz=500&po=1&np=1"
    "&ut=bd1d9ddb04089700cf9c27f6f7426281"
    "&fltt=2&invt=2"
    "&fid=f3"
    "&fs=m:90+t:2"
    "&fields=f12,f14,f2,f3,f4,f5,f6,f7,f8,f9,f10,f15,f16,f17,f18"
)

# K线数据 API
KLINE_URL = (
    "https://push2his.eastmoney.com/api/qt/stock/kline/get"
    "?secid=90.{code}"
    "&fields1=f1,f2,f3,f4,f5,f6"
    "&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61"
    "&klt=101&fqt=1&end=20500101&lmt=120"
)


# ============================================================
# 板块列表
# ============================================================
def _filter_top_level(sectors: list) -> list:
    """过滤掉Ⅱ/Ⅲ级子行业，只保留一级行业"""
    result = []
    for s in sectors:
        name = s["name"]
        if name.endswith("Ⅲ") or name.endswith("Ⅱ"):
            continue
        result.append(s)
    return result


# 预置常用行业板块代码（东方财富 BK 代码 → 板块名称）
# 用于东方财富 API 不可用时的 fallback
_BUILTIN_SECTORS = {
    "BK0447": "银行",
    "BK0448": "保险",
    "BK0449": "证券",
    "BK0450": "多元金融",
    "BK0451": "房地产开发",
    "BK0452": "钢铁",
    "BK0453": "有色金属",
    "BK0454": "煤炭开采加工",
    "BK0455": "石油矿业开采",
    "BK0456": "建筑材料",
    "BK0457": "建筑装饰",
    "BK0458": "电力",
    "BK0459": "燃气",
    "BK0460": "公路铁路运输",
    "BK0461": "港口航运",
    "BK0462": "机场航运",
    "BK0463": "国防军工",
    "BK0464": "半导体及元件",
    "BK0465": "化学制药",
    "BK0466": "中药",
    "BK0467": "生物制品",
    "BK0468": "医疗器械",
    "BK0469": "传媒",
    "BK0470": "计算机应用",
    "BK0471": "计算机设备",
    "BK0472": "通信设备",
    "BK0473": "电子制造",
    "BK0474": "白色家电",
    "BK0475": "食品加工制造",
    "BK0476": "饮料制造",
    "BK0477": "汽车整车",
    "BK0478": "汽车零部件",
    "BK0479": "电气设备",
    "BK0480": "通用设备",
    "BK0481": "专用设备",
    "BK0482": "一般零售",
    "BK0483": "农产品加工",
    "BK0484": "养殖业",
    "BK0485": "种植业与林业",
    "BK0486": "传媒",
    "BK0487": "通信服务",
    "BK0488": "美容护理",
    "BK0489": "纺织制造",
    "BK0490": "服装家纺",
    "BK0491": "家用轻工",
    "BK0492": "造纸",
    "BK0493": "包装印刷",
    "BK0494": "化工合成材料",
    "BK0495": "化学制品",
    "BK0496": "基础化学",
    "BK0497": "非汽车交运",
    "BK0546": "环保",
    "BK0547": "综合",
    "BK0570": "酒店及餐饮",
    "BK0571": "景点及旅游",
    "BK0572": "教育",
    "BK0573": "纺织服装",
    "BK1024": "饮料制造",
    "BK1032": "风电设备",
    "BK1033": "光伏设备",
    "BK1044": "生物制品",
    "BK1046": "游戏",
    "BK1204": "国防军工",
    "BK1216": "医药生物",
    "BK1220": "广告营销",
    "BK1222": "影视院线",
    "BK1277": "白酒",
    "BK1301": "游戏",
    "BK1346": "住宅开发",
    "BK1363": "半导体",
    "BK1385": "航天装备",
    "BK1435": "软件开发",
    "BK1580": "通信设备",
    "BK1594": "化学制剂",
    "BK1595": "原料药",
    "BK1596": "其他生物制品",
}


def _fetch_sectors_via_eastmoney() -> list:
    """通过东方财富 API 获取行业板块"""
    try:
        r = requests.get(SECTOR_LIST_URL, headers=HEADERS, timeout=15)
        if r.status_code != 200:
            return None
        text = r.text
        start = text.index("(") + 1
        end = text.rindex(")")
        import json
        data = json.loads(text[start:end])
        items = data.get("data", {}).get("diff", [])
        sectors = []
        for item in items:
            sector = {
                "code": item.get("f12", ""),
                "name": item.get("f14", ""),
                "price": item.get("f2") if item.get("f2") is not None else "--",
                "changePct": item.get("f3") if item.get("f3") is not None else "--",
                "change": item.get("f4") if item.get("f4") is not None else "--",
                "volume": item.get("f5") if item.get("f5") is not None else "--",
                "amount": item.get("f6") if item.get("f6") is not None else "--",
                "amplitude": item.get("f7") if item.get("f7") is not None else "--",
                "turnover": item.get("f8") if item.get("f8") is not None else "--",
                "pe": item.get("f9") if item.get("f9") is not None else "--",
                "volumeRatio": item.get("f10") if item.get("f10") is not None else "--",
                "high": item.get("f15") if item.get("f15") is not None else "--",
                "low": item.get("f16") if item.get("f16") is not None else "--",
                "open": item.get("f17") if item.get("f17") is not None else "--",
                "prevClose": item.get("f18") if item.get("f18") is not None else "--",
            }
            sectors.append(sector)
        return _filter_top_level(sectors)
    except Exception as e:
        logger.warning("东方财富 API 获取板块失败: %s", e)
        return None


def _fetch_sectors_via_tencent() -> list:
    """通过腾讯行情 API 获取预置板块的实时数据（fallback）"""
    if not _BUILTIN_SECTORS:
        return []
    codes = _BUILTIN_SECTORS.keys()
    # 东方财富 BK 代码转腾讯格式（腾讯不直接支持BK）
    # 改用新浪的板块排行数据
    THS_MAP = {}
    for bk in codes:
        name = _BUILTIN_SECTORS[bk]
        THS_MAP[bk] = name

    sectors = []
    # 从缓存拿旧的，如果之前有的话
    cached = _cache_get("builtin_sectors")
    if cached:
        import copy
        sectors = copy.deepcopy(cached)
        # 尝试刷新涨跌幅
        _refresh_sector_prices(sectors)
        return sectors

    # 首次：构造基础数据
    for bk, name in THS_MAP.items():
        sectors.append({
            "code": bk,
            "name": name,
            "price": "--",
            "changePct": "--",
        })
    _cache_set("builtin_sectors", sectors)
    return sectors


def _refresh_sector_prices(sectors: list):
    """尝试刷新板块实时价格（腾讯不支持板块批量查询，用个股代表估算）"""
    pass  # 实时数据等云端部署后由东方财富API提供


def fetch_all_sectors() -> list:
    """获取所有行业板块，过滤掉Ⅱ/Ⅲ子类"""
    cached = _cache_get("all_sectors")
    if cached is not None:
        return cached

    # 策略1：优先东方财富 API
    sectors = _fetch_sectors_via_eastmoney()
    if sectors:
        _cache_set("all_sectors", sectors)
        return sectors

    # 策略2：fallback 到预置行业列表
    logger.info("东方财富API不可用，使用预置行业板块数据")
    sectors = _fetch_sectors_via_tencent()
    if sectors:
        _cache_set("all_sectors", sectors)
    return sectors


# ============================================================
# K线数据
# ============================================================
def _fetch_kline(code: str) -> list:
    """获取单个板块的历史K线数据，返回解析后的列表"""
    url = KLINE_URL.format(code=code)
    try:
        r = requests.get(url, headers=HEADERS, timeout=15)
        if r.status_code != 200:
            return []
        import json
        data = r.json()
        klines = data.get("data", {}).get("klines", [])
        parsed = []
        for line in klines:
            parts = line.split(",")
            # f51=date, f52=open, f53=close, f54=high, f55=low,
            # f56=volume, f57=amount, f58=amplitude, f59=changePct(日涨跌幅%),
            # f60=change, f61=turnoverRate
            if len(parts) < 9:
                continue
            try:
                parsed.append({
                    "date": parts[0],
                    "open": float(parts[1]),
                    "close": float(parts[2]),
                    "high": float(parts[3]),
                    "low": float(parts[4]),
                    "volume": int(parts[5]),
                    "amount": float(parts[6]),
                    "amplitude": float(parts[7]) if parts[7] else 0.0,
                    "changePct": float(parts[8]) if parts[8] else 0.0,
                    "change": float(parts[9]) if len(parts) > 9 and parts[9] else 0.0,
                    "turnoverRate": float(parts[10]) if len(parts) > 10 and parts[10] else 0.0,
                })
            except (ValueError, IndexError):
                continue
        return parsed
    except Exception as e:
        logger.warning("获取板块 %s K线失败: %s", code, e)
        return []


def _calc_pct(data: list, days: int) -> float:
    """计算最近 days 个交易日的累计涨跌幅（%）
    用 price_0 / price_{-days} - 1 再 * 100
    如果数据不足 days 天，返回 None
    """
    if len(data) < days:
        return None
    # data[0] = 最新一天, data[-1] = 最旧一天
    current_price = data[0]["close"]
    price_days_ago = data[days - 1]["close"]
    if price_days_ago == 0:
        return None
    return round((current_price / price_days_ago - 1) * 100, 2)


# ============================================================
# 三组 API
# ============================================================
def get_hot_sectors(n: int = 5) -> list:
    """获取当日涨幅最大的 n 个板块"""
    sectors = fetch_all_sectors()
    # 过滤掉 price 或 changePct 无效的
    valid = [s for s in sectors if isinstance(s["changePct"], (int, float))]
    valid.sort(key=lambda s: s["changePct"], reverse=True)
    return valid[:n]


def get_declining_sectors(n: int = 5) -> list:
    """获取 180 日累计跌幅最大的 n 个板块
    返回每个板块的名称、现价、当日涨跌幅、180日涨幅、30日涨幅
    """
    sectors = fetch_all_sectors()
    results = []

    for s in sectors:
        code = s["code"]
        kline = _fetch_kline(code)
        if len(kline) < 60:  # 数据不足跳过
            continue

        pct_180d = _calc_pct(kline, min(180, len(kline)))
        pct_30d = _calc_pct(kline, min(30, len(kline)))

        if pct_180d is None:
            continue

        results.append({
            "code": code,
            "name": s["name"],
            "price": s["price"],
            "changePct": s["changePct"],
            "pct_180d": pct_180d,
            "pct_30d": pct_30d,
        })

    # 按 180 日涨幅升序（跌幅最大的在前）
    results.sort(key=lambda x: x["pct_180d"])
    return results[:n]


def get_recovering_sectors(n: int = 5) -> list:
    """获取超跌反弹板块
    条件：
      1. pct_180d < -10%（半年下跌超过 10%）
      2. pct_30d > -3% 且 pct_5d > -1%（近期企稳）
      或：30日涨跌幅明显优于 180 日趋势（底部反转）
    """
    sectors = fetch_all_sectors()
    candidates = []

    for s in sectors:
        code = s["code"]
        kline = _fetch_kline(code)
        if len(kline) < 60:
            continue

        pct_180d = _calc_pct(kline, min(180, len(kline)))
        pct_30d = _calc_pct(kline, min(30, len(kline)))
        pct_5d = _calc_pct(kline, min(5, len(kline)))

        if pct_180d is None or pct_30d is None or pct_5d is None:
            continue

        # 条件 1：半年内大幅下跌
        if pct_180d >= -10:
            continue

        # 条件 2：近期企稳
        if pct_30d > -3 and pct_5d > -1:
            candidates.append({
                "code": code,
                "name": s["name"],
                "price": s["price"],
                "changePct": s["changePct"],
                "pct_180d": pct_180d,
                "pct_30d": pct_30d,
                "pct_5d": pct_5d,
                "reason": "近期企稳",
            })
            continue

        # 条件 3：底部反转 — 30日明显跑赢 180 日趋势
        # 即 30 日累计涨跌幅 - (180日/6) > 5%，说明近一个月走势明显强于平均水平
        avg_monthly_180d = pct_180d / 6  # 180日 ÷ 6 ≈ 月均跌幅
        if pct_30d - avg_monthly_180d > 5:
            candidates.append({
                "code": code,
                "name": s["name"],
                "price": s["price"],
                "changePct": s["changePct"],
                "pct_180d": pct_180d,
                "pct_30d": pct_30d,
                "pct_5d": pct_5d,
                "reason": "底部反转信号",
            })

    # 按反弹强度排序 — 30日涨跌幅越高说明反弹越有力
    candidates.sort(key=lambda x: x["pct_30d"], reverse=True)
    return candidates[:n]
