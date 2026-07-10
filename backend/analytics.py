"""投资数据分析服务 - 基于真实持仓的盈亏计算 + 实时行情 + 今日操作"""
from sqlalchemy import func
from sqlalchemy.orm import Session
from models import Trade
from datetime import date, timedelta
from collections import defaultdict
from market_data import fetch_stock_prices


def get_stats(db: Session) -> dict:
    """获取完整统计分析数据（含今日操作 + 浮动盈亏）"""
    total_trades = db.query(Trade).count()
    buy_count = db.query(Trade).filter(Trade.trade_type == "买入").count()
    sell_count = db.query(Trade).filter(Trade.trade_type == "卖出").count()
    total_buy = db.query(func.sum(Trade.amount)).filter(Trade.trade_type == "买入").scalar() or 0
    total_sell = db.query(func.sum(Trade.amount)).filter(Trade.trade_type == "卖出").scalar() or 0
    stocks_count = db.query(Trade.stock_code).distinct().count()
    first_trade = db.query(func.min(Trade.trade_date)).scalar()
    last_trade = db.query(func.max(Trade.trade_date)).scalar()

    stock_perf = _get_stock_performance_fifo(db)
    monthly = _get_monthly_stats(db)
    today_ops = get_today_operations(db)
    total_realized_pnl = sum(s["realized_pnl"] for s in stock_perf)
    total_position_value = sum(s["position_value"] for s in stock_perf)

    # 实时行情 -> 浮动盈亏
    holding_codes = [s["stock_code"] for s in stock_perf if s["position_size"] > 0]
    live_prices = fetch_stock_prices(holding_codes) if holding_codes else {}

    floating_pnl = 0.0
    for s in stock_perf:
        if s["position_size"] > 0:
            tc = _to_tencent_code(s["stock_code"])
            quote = live_prices.get(tc, {})
            if quote and "price" in quote:
                cp = quote["price"]
                s["current_price"] = cp
                s["market_value"] = round(cp * s["position_size"], 2)
                s["floating_pnl"] = round(s["market_value"] - s["position_value"], 2)
                s["floating_pnl_pct"] = round((s["floating_pnl"] / s["position_value"]) * 100, 2) if s["position_value"] > 0 else 0
                s["total_pnl"] = round(s["realized_pnl"] + s["floating_pnl"], 2)
                cost_base = s["position_value"] + max(s["realized_pnl"], 0)
                s["total_pnl_pct"] = round((s["total_pnl"] / cost_base) * 100, 2) if cost_base > 0 else 0
                s["quote"] = quote
                floating_pnl += s["floating_pnl"]
            else:
                for k in ("current_price", "market_value", "floating_pnl", "floating_pnl_pct", "total_pnl", "total_pnl_pct"):
                    s[k] = None
                s["quote"] = None
        else:
            s["current_price"] = s["market_value"] = s["floating_pnl"] = s["floating_pnl_pct"] = None
            s["total_pnl"] = s["realized_pnl"]
            s["total_pnl_pct"] = s["realized_pnl_pct"]
            s["quote"] = None

    return {
        "overview": {
            "total_trades": total_trades,
            "buy_count": buy_count,
            "sell_count": sell_count,
            "total_buy_amount": round(total_buy, 2),
            "total_sell_amount": round(total_sell, 2),
            "stocks_count": stocks_count,
            "first_trade_date": first_trade.isoformat() if first_trade else None,
            "last_trade_date": last_trade.isoformat() if last_trade else None,
            "total_realized_pnl": round(total_realized_pnl, 2),
            "total_position_value": round(total_position_value, 2),
            "total_floating_pnl": round(floating_pnl, 2),
        },
        "stock_performance": stock_perf,
        "monthly_stats": monthly,
        "today_operations": today_ops,
    }


def get_today_operations(db: Session) -> dict:
    """获取今日股票买卖操作明细，含历史买入成本和真实盈亏"""
    today = date.today()
    ops = db.query(Trade).filter(Trade.trade_date == today).order_by(Trade.id).all()

    if not ops:
        last_date = db.query(func.max(Trade.trade_date)).scalar()
        if last_date:
            ops = db.query(Trade).filter(Trade.trade_date == last_date).order_by(Trade.id).all()
            today = last_date

    codes = list(set(t.stock_code for t in ops))
    live_prices = fetch_stock_prices(codes) if codes else {}

    # 查询每只股票的全部历史交易，计算历史买入均价
    all_hist_trades = {}
    for code in codes:
        hist = db.query(Trade).filter(Trade.stock_code == code).order_by(Trade.trade_date, Trade.id).all()
        all_hist_trades[code] = hist

    # FIFO 计算各股票的历史买入均价和已实现盈亏
    def calc_fifo_cost(trades_list):
        """返回 (历史买入均价, 累计已实现盈亏)"""
        buy_queue = []
        total_buy_amt = 0.0
        total_buy_vol = 0
        realized = 0.0
        for t in trades_list:
            if t.trade_type == "买入":
                buy_queue.append({"volume": t.volume, "price": t.price, "amount": t.amount})
                total_buy_amt += t.amount
                total_buy_vol += t.volume
            else:
                qty = t.volume
                amt = t.amount
                while qty > 0 and buy_queue:
                    batch = buy_queue[0]
                    m = min(qty, batch["volume"])
                    cost = (batch["amount"] / batch["volume"]) * m
                    revenue = (amt / t.volume) * m
                    realized += (revenue - cost)
                    batch["volume"] -= m
                    batch["amount"] -= cost
                    qty -= m
                    if batch["volume"] <= 0:
                        buy_queue.pop(0)
        remaining_vol = sum(b["volume"] for b in buy_queue)
        remaining_cost = sum(b["amount"] for b in buy_queue)
        avg_cost = remaining_cost / remaining_vol if remaining_vol > 0 else (total_buy_amt / total_buy_vol if total_buy_vol > 0 else 0)
        return round(avg_cost, 2), round(realized, 2), remaining_vol

    by_stock = defaultdict(list)
    for t in ops:
        by_stock[t.stock_code].append(t)

    stocks = []
    for code, trades in by_stock.items():
        name = trades[0].stock_name
        buys = [t for t in trades if t.trade_type == "买入"]
        sells = [t for t in trades if t.trade_type == "卖出"]
        buy_vol = sum(t.volume for t in buys)
        sell_vol = sum(t.volume for t in sells)
        buy_amt = sum(t.amount for t in buys)
        sell_amt = sum(t.amount for t in sells)
        avg_buy_today = round(buy_amt / buy_vol, 2) if buy_vol > 0 else None
        avg_sell = round(sell_amt / sell_vol, 2) if sell_vol > 0 else None

        # 历史买入均价 + FIFO盈亏
        hist_avg_cost, hist_realized_pnl, remaining_vol = calc_fifo_cost(all_hist_trades[code])

        tc = _to_tencent_code(code)
        quote = live_prices.get(tc, {})

        # 计算每笔交易的盈亏
        enriched_trades = []
        for t in trades:
            if t.trade_type == "卖出":
                trade_pnl = round((t.price - hist_avg_cost) * t.volume, 2)
                trade_pnl_pct = round(((t.price - hist_avg_cost) / hist_avg_cost) * 100, 2) if hist_avg_cost > 0 else None
            else:
                # 买入操作：用现价算参考盈亏
                cp = quote.get("price")
                if cp and remaining_vol > 0:
                    trade_pnl = round((cp - t.price) * t.volume, 2)
                    trade_pnl_pct = round(((cp - t.price) / t.price) * 100, 2)
                else:
                    trade_pnl = None
                    trade_pnl_pct = None

            enriched_trades.append({
                "type": t.trade_type,
                "price": t.price,
                "volume": t.volume,
                "amount": t.amount,
                "pnl": trade_pnl,
                "pnl_pct": trade_pnl_pct,
            })

        stocks.append({
            "stock_code": code,
            "stock_name": name,
            "buy_count": len(buys),
            "sell_count": len(sells),
            "buy_volume": buy_vol,
            "sell_volume": sell_vol,
            "buy_amount": round(buy_amt, 2),
            "sell_amount": round(sell_amt, 2),
            "avg_buy_today": avg_buy_today,       # 今日买入均价
            "avg_sell_price": avg_sell,             # 今日卖出均价
            "hist_buy_cost": hist_avg_cost,         # 历史买入均价（FIFO）⭐关键修复
            "hist_realized_pnl": hist_realized_pnl, # 累计已实现盈亏
            "current_price": quote.get("price"),
            "current_change": quote.get("change"),
            "current_changePct": quote.get("changePct"),
            "trades": enriched_trades,
        })

    return {
        "date": today.isoformat(),
        "has_data": len(ops) > 0,
        "total_ops": len(ops),
        "stocks": stocks,
    }


def get_stock_detail(db: Session, stock_code: str) -> dict:
    """获取单只股票的详细交易记录、FIFO盈亏、实时行情"""
    trades = db.query(Trade).filter(Trade.stock_code == stock_code).order_by(Trade.trade_date, Trade.id).all()
    if not trades:
        return {"error": "未找到该股票的交易记录"}

    from models import trade_to_dict
    trade_list = [trade_to_dict(t) for t in trades]

    # FIFO 计算
    buy_queue = []
    realized_pnl = 0.0
    total_buy_amt = 0.0
    total_sell_amt = 0.0
    buy_volume = 0
    sell_volume = 0
    buy_points = []   # 每笔买入明细
    sell_points = []  # 每笔卖出明细

    for t in trades:
        if t.trade_type == "买入":
            buy_queue.append({"volume": t.volume, "price": t.price, "amount": t.amount})
            total_buy_amt += t.amount
            buy_volume += t.volume
            buy_points.append({"date": t.trade_date.isoformat(), "price": t.price, "volume": t.volume, "amount": t.amount})
        else:
            sell_qty = t.volume
            sell_amt = t.amount
            total_sell_amt += sell_amt
            sell_volume += t.volume
            sell_points.append({"date": t.trade_date.isoformat(), "price": t.price, "volume": t.volume, "amount": t.amount})
            while sell_qty > 0 and buy_queue:
                batch = buy_queue[0]
                match_qty = min(sell_qty, batch["volume"])
                match_cost = (batch["amount"] / batch["volume"]) * match_qty
                match_revenue = (sell_amt / t.volume) * match_qty
                realized_pnl += (match_revenue - match_cost)
                batch["volume"] -= match_qty
                batch["amount"] -= match_cost
                sell_qty -= match_qty
                if batch["volume"] <= 0:
                    buy_queue.pop(0)

    position_size = sum(b["volume"] for b in buy_queue)
    position_value = sum(b["amount"] for b in buy_queue)
    position_avg_cost = round(position_value / position_size, 2) if position_size > 0 else 0

    # 实时行情
    quote = {}
    live_prices = fetch_stock_prices([stock_code])
    tc = _to_tencent_code(stock_code)
    if tc in live_prices:
        quote = live_prices[tc]
        current_price = quote.get("price", 0)
        market_value = round(current_price * position_size, 2) if position_size > 0 else 0
        floating_pnl = round(market_value - position_value, 2) if position_size > 0 else 0
    else:
        current_price = market_value = floating_pnl = None

    return {
        "stock_code": stock_code,
        "stock_name": trades[0].stock_name,
        "trades": trade_list,
        "buy_points": buy_points,
        "sell_points": sell_points,
        "summary": {
            "position_size": position_size,
            "position_value": round(position_value, 2),
            "position_avg_cost": position_avg_cost,
            "avg_buy_price": round(total_buy_amt / buy_volume, 2) if buy_volume > 0 else 0,
            "avg_sell_price": round(total_sell_amt / sell_volume, 2) if sell_volume > 0 else 0,
            "realized_pnl": round(realized_pnl, 2),
            "current_price": current_price,
            "market_value": market_value,
            "floating_pnl": floating_pnl,
            "status": "持仓中" if position_size > 0 else "已清仓",
            "quote": quote,
        },
    }


def _to_tencent_code(stock_code: str) -> str:
    code = stock_code.strip()
    if code.startswith(("6", "9")):
        return f"sh{code}"
    elif code.startswith(("0", "3")):
        return f"sz{code}"
    elif code.startswith(("4", "8")):
        return f"bj{code}"
    return f"sh{code}"


def _get_stock_performance_fifo(db: Session) -> list:
    """FIFO方式计算每只股票的持仓和盈亏，含买卖点"""
    trades = db.query(Trade).order_by(Trade.trade_date, Trade.id).all()
    by_stock = defaultdict(list)
    for t in trades:
        by_stock[f"{t.stock_code}|{t.stock_name}"].append(t)

    result = []
    for key, stock_trades in by_stock.items():
        code, name = key.split("|", 1)
        buy_queue = []
        realized_pnl = 0.0
        total_buy_amt = 0.0
        total_sell_amt = 0.0
        buy_volume = 0
        sell_volume = 0
        total_ops = 0

        for t in stock_trades:
            total_ops += 1
            if t.trade_type == "买入":
                buy_queue.append({"volume": t.volume, "price": t.price, "amount": t.amount})
                total_buy_amt += t.amount
                buy_volume += t.volume
            else:
                sell_qty = t.volume
                sell_amt = t.amount
                total_sell_amt += sell_amt
                sell_volume += t.volume
                while sell_qty > 0 and buy_queue:
                    batch = buy_queue[0]
                    match_qty = min(sell_qty, batch["volume"])
                    match_cost = (batch["amount"] / batch["volume"]) * match_qty
                    match_revenue = (sell_amt / t.volume) * match_qty
                    realized_pnl += (match_revenue - match_cost)
                    batch["volume"] -= match_qty
                    batch["amount"] -= match_cost
                    sell_qty -= match_qty
                    if batch["volume"] <= 0:
                        buy_queue.pop(0)

        position_size = sum(b["volume"] for b in buy_queue)
        position_value = sum(b["amount"] for b in buy_queue)
        position_avg_cost = round(position_value / position_size, 2) if position_size > 0 else 0
        total_spent = total_buy_amt - position_value
        realized_pnl_pct = round((realized_pnl / total_spent * 100), 2) if total_spent > 0 else 0
        buy_count = sum(1 for t in stock_trades if t.trade_type == "买入")
        sell_count = sum(1 for t in stock_trades if t.trade_type == "卖出")
        avg_buy_price = round(total_buy_amt / buy_volume, 2) if buy_volume > 0 else 0
        avg_sell_price = round(total_sell_amt / sell_volume, 2) if sell_volume > 0 else 0
        last_trade_date = max(t.trade_date for t in stock_trades).isoformat()

        result.append({
            "stock_code": code,
            "stock_name": name,
            "buy_count": buy_count,
            "sell_count": sell_count,
            "total_ops": total_ops,
            "buy_amount": round(total_buy_amt, 2),
            "sell_amount": round(total_sell_amt, 2),
            "avg_buy_price": avg_buy_price,
            "avg_sell_price": avg_sell_price,
            "position_size": position_size,
            "position_value": round(position_value, 2),
            "position_avg_cost": position_avg_cost,
            "realized_pnl": round(realized_pnl, 2),
            "realized_pnl_pct": realized_pnl_pct,
            "last_trade_date": last_trade_date,
            "status": "持仓中" if position_size > 0 else "已清仓",
        })

    result.sort(key=lambda x: abs(x["realized_pnl"]), reverse=True)
    return result


def _get_monthly_stats(db: Session) -> list:
    trades = (
        db.query(
            func.strftime("%Y-%m", Trade.trade_date).label("month"),
            func.count(Trade.id).label("trades"),
            func.sum(Trade.amount).label("amount"),
        )
        .group_by("month")
        .order_by("month")
        .all()
    )
    return [
        {"month": t.month, "trades": t.trades, "amount": round(t.amount, 2) if t.amount else 0}
        for t in trades
    ]


def get_monthly_pnl(db: Session) -> list:
    """按月计算已实现盈亏（FIFO）"""
    trades = db.query(Trade).order_by(Trade.trade_date, Trade.id).all()
    by_month = defaultdict(list)
    for t in trades:
        by_month[t.trade_date.strftime("%Y-%m")].append(t)

    result = []
    for month in sorted(by_month.keys()):
        month_trades = by_month[month]
        buy_queue = []
        realized = 0.0
        total_buy = 0.0
        total_sell = 0.0
        sell_count = 0
        buy_count = 0

        for t in month_trades:
            if t.trade_type == "买入":
                buy_queue.append({"volume": t.volume, "price": t.price, "amount": t.amount})
                total_buy += t.amount
                buy_count += 1
            else:
                sell_qty = t.volume
                sell_amt = t.amount
                total_sell += sell_amt
                sell_count += 1
                while sell_qty > 0 and buy_queue:
                    batch = buy_queue[0]
                    match_qty = min(sell_qty, batch["volume"])
                    match_cost = (batch["amount"] / batch["volume"]) * match_qty
                    match_revenue = (sell_amt / t.volume) * match_qty
                    realized += (match_revenue - match_cost)
                    batch["volume"] -= match_qty
                    batch["amount"] -= match_cost
                    sell_qty -= match_qty
                    if batch["volume"] <= 0:
                        buy_queue.pop(0)

        result.append({
            "month": month,
            "pnl": round(realized, 2),
            "buy_amount": round(total_buy, 2),
            "sell_amount": round(total_sell, 2),
            "trades": buy_count + sell_count,
        })

    return result
