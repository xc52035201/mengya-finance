"""
同花顺 & 通用交割单自动导入脚本
支持格式：
  - CSV (.csv)
  - 文本 (.txt)    同花顺导出的文本格式
  - Excel (.xls/.xlsx)

同花顺导出设置：
  登录交易 → 查询 → 交割单
  → 选日期范围 → 导出
  → 导出路径设为: E:\ths_exports\
"""
import sys
import os
import csv
import re
from datetime import date, datetime
from pathlib import Path

# 配置
PROJECT_DIR = r"E:\Agent Soft\stock-site"
WATCH_DIR = r"E:\ths_exports"
PARSED_LOG = os.path.join(WATCH_DIR, ".parsed_files.txt")


def get_parsed_files():
    if not os.path.exists(PARSED_LOG):
        return set()
    with open(PARSED_LOG, "r") as f:
        return set(line.strip() for line in f if line.strip())


def mark_parsed(filename):
    with open(PARSED_LOG, "a") as f:
        f.write(filename + "\n")


def parse_date(date_str):
    """解析多种日期格式"""
    date_str = date_str.strip().replace("/", "-")
    if " " in date_str:
        date_str = date_str.split(" ")[0]
    if "-" in date_str:
        parts = date_str.split("-")
        if len(parts[0]) == 2:  # 22-06-20 → 2022-06-20
            date_str = "20" + date_str if int(parts[0]) > 20 else "20" + date_str
        return date.fromisoformat(date_str)
    elif len(date_str) == 8 and date_str.isdigit():
        return date(int(date_str[:4]), int(date_str[4:6]), int(date_str[6:8]))
    return None


def parse_standard_row(cols):
    """解析一行标准格式数据"""
    if len(cols) < 7:
        return None

    stock_code = cols[0].strip()
    stock_name = cols[1].strip()
    trade_type_raw = cols[2].strip()
    try:
        price = float(cols[3]) if cols[3] else 0
        volume = int(float(cols[4])) if cols[4] else 0
        amount = float(cols[5]) if cols[5] else 0
    except (ValueError, IndexError):
        return None
    date_str = cols[6].strip()

    # 方向判断
    if "买" in trade_type_raw:
        trade_type = "买入"
    elif "卖" in trade_type_raw:
        trade_type = "卖出"
    else:
        return None

    trade_date = parse_date(date_str)
    if not trade_date:
        return None

    return {
        "stock_code": stock_code,
        "stock_name": stock_name,
        "trade_type": trade_type,
        "price": price,
        "volume": volume,
        "amount": amount,
        "trade_date": trade_date,
    }


# 兼容通达信和同花顺的列头关键词
HEADER_KEYWORDS = ["证券代码", "股票代码", "代码", "序号", "成交日期", "合约编号", "时间", "资金账号", "股东代码"]


def is_header(row):
    """检查是否是表头行"""
    first = (row[0] or "").strip() if row else ""
    return any(k in first for k in HEADER_KEYWORDS)


def find_data_columns(cols):
    """
    自动识别列位置（兼容同花顺/通达信等不同格式）
    返回 (code_idx, name_idx, type_idx, price_idx, volume_idx, amount_idx, date_idx) 或 None
    """
    headers = [h.strip() for h in cols]
    idx_map = {}
    keywords = {
        "code": ["证券代码", "股票代码", "代码"],
        "name": ["证券名称", "股票名称", "名称"],
        "type": ["买卖标志", "买卖方向", "操作", "方向", "买卖"],
        "price": ["成交价格", "成交均价", "成交价", "委托价格"],
        "volume": ["成交数量", "成交量", "委托数量", "数量"],
        "amount": ["成交金额", "发生金额", "金额"],
        "date": ["成交日期", "发生日期", "交易日期", "日期", "时间"],
    }
    for key, kws in keywords.items():
        for i, h in enumerate(headers):
            if any(k in h for k in kws):
                idx_map[key] = i
                break
    # 必须有的列
    required = ["code", "name", "type", "date"]
    if all(k in idx_map for k in required):
        return (
            idx_map.get("code"),
            idx_map.get("name"),
            idx_map.get("type"),
            idx_map.get("price", 3),
            idx_map.get("volume", 4),
            idx_map.get("amount", 5),
            idx_map.get("date"),
        )
    return None


def parse_row_by_columns(row, col_map):
    """用列映射解析一行"""
    if not row or not col_map:
        return None
    try:
        code = row[col_map[0]].strip() if col_map[0] < len(row) else ""
        name = row[col_map[1]].strip() if col_map[1] < len(row) else ""
        type_raw = row[col_map[2]].strip() if col_map[2] < len(row) else ""
        price_str = row[col_map[3]].strip() if col_map[3] < len(row) else "0"
        volume_str = row[col_map[4]].strip() if col_map[4] < len(row) else "0"
        amount_str = row[col_map[5]].strip() if col_map[5] < len(row) else "0"
        date_str = row[col_map[6]].strip() if col_map[6] < len(row) else ""
    except IndexError:
        return None

    if not code or not name:
        return None

    try:
        price = abs(float(price_str.replace(",", "").replace("¥", ""))) if price_str else 0
        volume = abs(int(float(volume_str.replace(",", "")))) if volume_str else 0
        amount = abs(float(amount_str.replace(",", "").replace("¥", ""))) if amount_str else 0
    except ValueError:
        return None

    if "买" in type_raw:
        trade_type = "买入"
    elif "卖" in type_raw:
        trade_type = "卖出"
    else:
        return None

    trade_date = parse_date(date_str)
    if not trade_date:
        return None

    return {
        "stock_code": code,
        "stock_name": name,
        "trade_type": trade_type,
        "price": price,
        "volume": volume,
        "amount": amount,
        "trade_date": trade_date,
    }


# ---- 文件解析 ----
def parse_csv(filepath):
    """解析CSV格式（兼容同花顺和通达信）"""
    trades = []
    col_map = None
    with open(filepath, "r", encoding="gbk", errors="replace") as f:
        reader = csv.reader(f)
        for row in reader:
            if not row:
                continue
            if is_header(row):
                col_map = find_data_columns(row)
                continue
            if col_map:
                trade = parse_row_by_columns(row, col_map)
            else:
                trade = parse_standard_row(row)
            if trade:
                trades.append(trade)
    return trades


def parse_txt(filepath):
    """解析文本格式"""
    trades = []
    col_map = None
    with open(filepath, "r", encoding="gbk", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            cols = line.split("\t")
            if len(cols) < 7:
                cols = re.split(r"\s{2,}", line)
            if len(cols) < 7:
                continue
            if is_header(cols):
                col_map = find_data_columns(cols)
                continue
            if col_map:
                trade = parse_row_by_columns(cols, col_map)
            else:
                trade = parse_standard_row(cols)
            if trade:
                trades.append(trade)
    return trades


def parse_xls(filepath):
    """解析Excel格式"""
    trades = []
    col_map = None
    try:
        if filepath.endswith(".xls"):
            import xlrd
            wb = xlrd.open_workbook(filepath)
            sheet = wb.sheet_by_index(0)
            for row_idx in range(sheet.nrows):
                cols = [str(sheet.cell_value(row_idx, c)) for c in range(sheet.ncols)]
                if len(cols) < 7:
                    continue
                if is_header(cols):
                    col_map = find_data_columns(cols)
                    continue
                if col_map:
                    trade = parse_row_by_columns(cols, col_map)
                else:
                    trade = parse_standard_row(cols)
                if trade:
                    trades.append(trade)
        else:
            from openpyxl import load_workbook
            wb = load_workbook(filepath, read_only=True, data_only=True)
            ws = wb.active
            for row in ws.iter_rows(values_only=True):
                cols = [str(c) if c is not None else "" for c in row]
                if len(cols) < 7:
                    continue
                if is_header(cols):
                    col_map = find_data_columns(cols)
                    continue
                if col_map:
                    trade = parse_row_by_columns(cols, col_map)
                else:
                    trade = parse_standard_row(cols)
                if trade:
                    trades.append(trade)
    except Exception as e:
        print(f"⚠️ 解析Excel失败 {filepath}: {e}")
    return trades


def detect_real_format(filepath):
    """探测文件真实格式（同花顺导出的.xls实际可能是CSV/TSV）"""
    with open(filepath, "rb") as f:
        header = f.read(32)
    # XLS魔数: D0 CF 11 E0 (BIFF) 或 50 4B (ZIP/XLSX)
    if header[:4] in (b"\xd0\xcf\x11\xe0",) or header[:2] == b"PK":
        return "xls"  # 真Excel
    # CSV: 有逗号
    try:
        text = header.decode("gbk", errors="replace")
        if "," in text:
            return "csv"
    except:
        pass
    # 默认当文本/TSV处理
    return "txt"


def parse_file(filepath):
    ext = filepath.lower()
    if ext.endswith(".csv"):
        return parse_csv(filepath)
    elif ext.endswith(".txt"):
        return parse_txt(filepath)
    elif ext.endswith((".xls", ".xlsx")):
        # 探测真实格式——同花顺导出的.xls实际可能是CSV/TSV
        real_fmt = detect_real_format(filepath)
        if real_fmt == "csv":
            return parse_csv(filepath)
        elif real_fmt == "txt":
            return parse_txt(filepath)
        else:
            return parse_xls(filepath)
    return []


def import_trades(trades):
    """导入交易到数据库（自动去重）"""
    try:
        sys.path.insert(0, os.path.join(PROJECT_DIR, "backend"))
        from models import SessionLocal, Trade, init_db, find_duplicate_trade
        init_db()
        db = SessionLocal()
        try:
            imported = 0
            skipped = 0
            for t in trades:
                if find_duplicate_trade(db, t["stock_code"], t["trade_type"],
                                        t["price"], t["volume"], t["amount"], t["trade_date"]):
                    skipped += 1
                    continue
                trade = Trade(
                    stock_code=t["stock_code"],
                    stock_name=t["stock_name"],
                    trade_type=t["trade_type"],
                    price=t["price"],
                    volume=t["volume"],
                    amount=t["amount"],
                    trade_date=t["trade_date"],
                    source="同花顺自动",
                )
                db.add(trade)
                imported += 1
            db.commit()
            return imported, skipped
        finally:
            db.close()
    except Exception as e:
        print(f"❌ 数据库导入失败: {e}")
        return 0, 0


def main():
    print(f"🔍 检查同花顺导出目录: {WATCH_DIR}")
    print(f"   支持的格式: CSV, TXT, XLS, XLSX")
    print(f"   兼容同花顺/通达信格式")

    if not os.path.exists(WATCH_DIR):
        os.makedirs(WATCH_DIR, exist_ok=True)
        print(f"  📁 创建目录: {WATCH_DIR}")
        print(f"  ℹ️  请将同花顺导出路径设为该目录")
        return

    parsed = get_parsed_files()
    total_imported = 0

    for fname in sorted(os.listdir(WATCH_DIR)):
        if not any(fname.lower().endswith(e) for e in [".csv", ".txt", ".xls", ".xlsx"]):
            continue
        if fname in parsed:
            continue

        filepath = os.path.join(WATCH_DIR, fname)
        print(f"  📄 发现新文件: {fname}")
        trades = parse_file(filepath)
        if trades:
            count, skipped = import_trades(trades)
            mark_parsed(fname)
            total_imported += count
            msg = f"     ✅ 导入 {count} 条"
            if skipped:
                msg += f", 跳过 {skipped} 条重复"
            print(msg)
        else:
            print(f"     ⏭️  无有效数据或格式不匹配")

    if total_imported > 0:
        print(f"\n🎉 共导入 {total_imported} 条交易记录")
    else:
        print(f"\n📭 没有新文件需要导入")

    existing = [f for f in os.listdir(WATCH_DIR)
                if any(f.lower().endswith(e) for e in [".csv", ".txt", ".xls", ".xlsx"])]
    print(f"\n📊 目录状态:")
    print(f"  已解析文件: {len(parsed)}")
    print(f"  待处理文件: {len([f for f in existing if f not in parsed])}")
    print(f"  监控目录: {WATCH_DIR}")


if __name__ == "__main__":
    main()
