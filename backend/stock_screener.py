"""A股智能选股器 — 基于东方财富 push2 API
支持按涨幅/PE/换手率/市值等多条件筛选全市场A股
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

# 字段映射：前端友好名 → push2 fields
FIELD_MAP = {
    "code": "f12",        # 股票代码
    "name": "f14",        # 股票名称
    "price": "f2",        # 最新价
    "change": "f4",       # 涨跌额
    "changePct": "f3",    # 涨跌幅%
    "volume": "f5",       # 成交量
    "amount": "f6",       # 成交额
    "amplitude": "f7",    # 振幅%
    "turnover": "f8",     # 换手率%
    "pe": "f9",           # 动态市盈率
    "volumeRatio": "f10", # 量比
    "high": "f15",        # 最高
    "low": "f16",         # 最低
    "open": "f17",        # 开盘
    "prevClose": "f18",   # 昨收
    "totalMarketCap": "f20",  # 总市值
    "floatMarketCap": "f21",  # 流通市值
    "pb": "f23",          # 市净率
    "floatShares": "f24", # 流通股本
    "totalShares": "f25", # 总股本
}

# 所有A股（主板+科创板+创业板）
ALL_A_SHARES = "m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23"

# 排序方向
ORDER_MAP = {
    "desc": 1,  # 降序（涨幅榜）
    "asc": 0,   # 升序（跌幅榜）
}

# 排序字段映射
SORT_FIELD_MAP = {
    "changePct": "f3",
    "change": "f4",
    "price": "f2",
    "volume": "f5",
    "amount": "f6",
    "turnover": "f8",
    "pe": "f9",
    "amplitude": "f7",
    "totalMarketCap": "f20",
    "floatMarketCap": "f21",
}


def _build_em_filters(params: dict) -> str:
    """构建东方财富 fs 过滤条件"""
    filters = []

    # 涨跌幅范围
    if params.get("changePctMin") is not None:
        filters.append(f"f3>={params['changePctMin']}")
    if params.get("changePctMax") is not None:
        filters.append(f"f3<={params['changePctMax']}")

    # 股价范围
    if params.get("priceMin") is not None:
        filters.append(f"f2>={params['priceMin']}")
    if params.get("priceMax") is not None:
        filters.append(f"f2<={params['priceMax']}")

    # 换手率范围
    if params.get("turnoverMin") is not None:
        filters.append(f"f8>={params['turnoverMin']}")
    if params.get("turnoverMax") is not None:
        filters.append(f"f8<={params['turnoverMax']}")

    # 市盈率范围 (PE > 0 表示盈利)
    if params.get("peMin") is not None:
        filters.append(f"f9>={params['peMin']}")
    if params.get("peMax") is not None:
        filters.append(f"f9<={params['peMax']}")

    # 总市值范围
    if params.get("marketCapMin") is not None:
        filters.append(f"f20>={params['marketCapMin']}")
    if params.get("marketCapMax") is not None:
        filters.append(f"f20<={params['marketCapMax']}")

    # 量比
    if params.get("volumeRatioMin") is not None:
        filters.append(f"f10>={params['volumeRatioMin']}")

    # 成交额范围（万元）
    if params.get("amountMin") is not None:
        filters.append(f"f6>={params['amountMin']}")

    # 振幅范围
    if params.get("amplitudeMin") is not None:
        filters.append(f"f7>={params['amplitudeMin']}")

    if filters:
        return ALL_A_SHARES + "," + ",".join(filters)
    return ALL_A_SHARES


def _parse_em_result(data: dict) -> list:
    """解析东方财富 push2 返回结果"""
    items = []
    diff = (data or {}).get("data", {}).get("diff", [])
    for row in diff:
        item = {}
        for key, field in FIELD_MAP.items():
            val = row.get(field)
            # 数字保留2位小数
            if isinstance(val, float):
                val = round(val, 2)
            item[key] = val
        items.append(item)
    return items


def screen_stocks(params: dict) -> dict:
    """智能选股主入口

    params支持:
        changePctMin/Max, priceMin/Max, turnoverMin/Max, peMin/Max,
        marketCapMin/Max, volumeRatioMin, amountMin, amplitudeMin,
        sortBy (默认changePct), order (asc/desc, 默认desc),
        page (默认1), pageSize (默认30, 最大100)
    """
    page = int(params.get("page", 1))
    page_size = min(int(params.get("pageSize", 30)), 100)
    sort_by = SORT_FIELD_MAP.get(params.get("sortBy", "changePct"), "f3")
    order = ORDER_MAP.get(params.get("order", "desc"), 1)

    fs = _build_em_filters(params)
    fields = ",".join(FIELD_MAP.values())

    url = (
        f"https://push2.eastmoney.com/api/qt/clist/get"
        f"?pn={page}&pz={page_size}&po={order}&np=1"
        f"&fltt=2&invt=2&fid={sort_by}"
        f"&fs={fs}"
        f"&fields={fields}"
    )

    try:
        resp = requests.get(url, headers=HEADERS, timeout=10)
        if resp.status_code != 200:
            logger.warning(f"东方财富选股API返回 {resp.status_code}")
            return {"stocks": [], "total": 0, "page": page, "pageSize": page_size}

        data = resp.json()
        total = (data.get("data") or {}).get("total", 0)
        items = _parse_em_result(data)

        return {
            "stocks": items,
            "total": total,
            "page": page,
            "pageSize": page_size,
        }
    except Exception as e:
        logger.error(f"选股器请求失败: {e}")
        return {"stocks": [], "total": 0, "page": page, "pageSize": page_size, "error": str(e)}
