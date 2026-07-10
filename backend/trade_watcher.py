"""
同花顺交割单自动监控导入
支持同花顺标准CSV/TXT格式，兼容通达信格式
"""
import os
import csv
import re
from datetime import date
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler
from models import Trade, SessionLocal, engine, Base, find_duplicate_trade

WATCH_DIR = "E:/ths_exports"
PARSED_LOG = os.path.join(WATCH_DIR, ".parsed_files.txt")

HEADER_KEYWORDS = ["证券代码", "股票代码", "代码", "序号", "成交日期", "合约编号", "时间", "资金账号", "股东代码"]

def is_header(row):
    first = (row[0] or "").strip() if row else ""
    return any(k in first for k in HEADER_KEYWORDS)

def parse_date(date_str):
    date_str = date_str.strip().replace("/", "-")
    if " " in date_str:
        date_str = date_str.split(" ")[0]
    if "-" in date_str:
        parts = date_str.split("-")
        if len(parts[0]) == 2:
            date_str = "20" + date_str
        return date.fromisoformat(date_str)
    elif len(date_str) == 8 and date_str.isdigit():
        return date(int(date_str[:4]), int(date_str[4:6]), int(date_str[6:8]))
    return None

def find_data_columns(cols):
    """自动识别列位置"""
    headers = [h.strip() for h in cols]
    idx = {}
    keywords = {
        "code": ["证券代码", "股票代码", "代码"],
        "name": ["证券名称", "股票名称", "名称"],
        "type": ["买卖标志", "买卖方向", "买卖", "操作", "方向"],
        "price": ["成交价格", "成交均价", "成交价", "委托价格"],
        "volume": ["成交数量", "成交量", "委托数量", "数量"],
        "amount": ["成交金额", "发生金额", "金额", "成交金额"],
        "date": ["成交日期", "发生日期", "交易日期", "日期", "时间"],
    }
    for key, kws in keywords.items():
        for i, h in enumerate(headers):
            if any(k in h for k in kws):
                idx[key] = i
                break
    required = ["code", "name", "type", "date"]
    if all(k in idx for k in required):
        return (
            idx.get("code"), idx.get("name"), idx.get("type"),
            idx.get("price", 3), idx.get("volume", 4), idx.get("amount", 5), idx.get("date"),
        )
    return None

def parse_row_by_columns(row, col_map):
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
    return {"stock_code": code, "stock_name": name, "trade_type": trade_type,
            "price": price, "volume": volume, "amount": amount, "trade_date": trade_date}

def parse_standard_row(cols):
    if len(cols) < 7:
        return None
    try:
        price = float(cols[3]) if cols[3] else 0
        volume = int(float(cols[4])) if cols[4] else 0
        amount = float(cols[5]) if cols[5] else 0
    except (ValueError, IndexError):
        return None
    trade_type = "买入" if "买" in cols[2] else ("卖出" if "卖" in cols[2] else None)
    if not trade_type:
        return None
    trade_date = parse_date(cols[6])
    if not trade_date:
        return None
    return {"stock_code": cols[0].strip(), "stock_name": cols[1].strip(),
            "trade_type": trade_type, "price": price, "volume": volume,
            "amount": amount, "trade_date": trade_date}

def _parse_csv(filepath):
    trades = []; col_map = None
    with open(filepath, "r", encoding="gbk", errors="replace") as f:
        for row in csv.reader(f):
            if not row or len(row) < 7: continue
            if is_header(row):
                col_map = find_data_columns(row); continue
            t = parse_row_by_columns(row, col_map) if col_map else parse_standard_row(row)
            if t: trades.append(t)
    return trades

def _parse_txt(filepath):
    trades = []; col_map = None
    with open(filepath, "r", encoding="gbk", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line: continue
            cols = line.split("\t")
            if len(cols) < 7: cols = re.split(r"\s{2,}", line)
            if len(cols) < 7: continue
            if is_header(cols):
                col_map = find_data_columns(cols); continue
            t = parse_row_by_columns(cols, col_map) if col_map else parse_standard_row(cols)
            if t: trades.append(t)
    return trades

def _parse_xls(filepath):
    """解析.xls文件，如果xlrd失败则作为TSV/CSV兜底（同花顺导出常见）"""
    trades = []; col_map = None

    # 先尝试用TSV解析（同花顺.xls实际是Tab分隔的文本）
    try:
        with open(filepath, "r", encoding="gbk", errors="replace") as f:
            lines = f.readlines()
        if lines:
            # 检查第一行是否含表头关键字
            first_line = lines[0].strip()
            if any(k in first_line for k in HEADER_KEYWORDS):
                return _parse_txt(filepath)
    except Exception:
        pass

    # 再用xlrd/openpyxl
    try:
        if filepath.endswith(".xls"):
            import xlrd
            wb = xlrd.open_workbook(filepath)
            sheet = wb.sheet_by_index(0)
            for r in range(sheet.nrows):
                cols = [str(sheet.cell_value(r, c)) for c in range(sheet.ncols)]
                if len(cols) < 7: continue
                if is_header(cols):
                    col_map = find_data_columns(cols); continue
                t = parse_row_by_columns(cols, col_map) if col_map else parse_standard_row(cols)
                if t: trades.append(t)
        else:
            from openpyxl import load_workbook
            wb = load_workbook(filepath, read_only=True, data_only=True)
            for row in wb.active.iter_rows(values_only=True):
                cols = [str(c) if c is not None else "" for c in row]
                if len(cols) < 7: continue
                if is_header(cols):
                    col_map = find_data_columns(cols); continue
                t = parse_row_by_columns(cols, col_map) if col_map else parse_standard_row(cols)
                if t: trades.append(t)
    except Exception as e:
        print(f"⚠️ 解析Excel失败: {e}")
    return trades

def parse_file(filepath):
    ext = filepath.lower()
    if ext.endswith(".csv"): return _parse_csv(filepath)
    elif ext.endswith(".txt"): return _parse_txt(filepath)
    elif ext.endswith((".xls", ".xlsx")): return _parse_xls(filepath)
    return []

def get_parsed_files() -> set:
    if not os.path.exists(PARSED_LOG): return set()
    with open(PARSED_LOG, "r") as f:
        return set(line.strip() for line in f if line.strip())

def mark_parsed(filepath: str):
    with open(PARSED_LOG, "a") as f:
        f.write(os.path.basename(filepath) + "\n")

class ThsFileHandler(FileSystemEventHandler):
    def _import(self, filepath: str):
        parsed = get_parsed_files()
        fname = os.path.basename(filepath)
        if fname in parsed or not filepath.lower().endswith((".csv", ".txt", ".xls", ".xlsx")):
            return
        print(f"📥 检测到新交割单: {fname}")
        trades = parse_file(filepath)
        if not trades:
            print(f"  跳过: 未解析到有效数据"); return
        db = SessionLocal()
        try:
            imported = 0
            skipped = 0
            for t in trades:
                if find_duplicate_trade(db, t["stock_code"], t["trade_type"],
                                        t["price"], t["volume"], t["amount"], t["trade_date"]):
                    skipped += 1
                    continue
                db.add(Trade(
                    stock_code=t["stock_code"], stock_name=t["stock_name"],
                    trade_type=t["trade_type"], price=t["price"],
                    volume=t["volume"], amount=t["amount"],
                    trade_date=t["trade_date"], source="同花顺自动",
                ))
                imported += 1
            db.commit()
            mark_parsed(filepath)
            print(f"  ✅ 成功导入 {imported} 条记录")
        except Exception as e:
            db.rollback()
            print(f"  ❌ 导入失败: {e}")
        finally:
            db.close()
    def on_created(self, event):
        if not event.is_directory and event.src_path.lower().endswith((".csv", ".txt", ".xls", ".xlsx")):
            self._import(event.src_path)
    def on_modified(self, event):
        if not event.is_directory and event.src_path.lower().endswith((".csv", ".txt", ".xls", ".xlsx")):
            self._import(event.src_path)

_observer = None

def start_monitor():
    global _observer
    if _observer: return
    os.makedirs(WATCH_DIR, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    for f in os.listdir(WATCH_DIR):
        if f.lower().endswith((".csv", ".txt", ".xls", ".xlsx")) and f not in get_parsed_files():
            ThsFileHandler()._import(os.path.join(WATCH_DIR, f))
    event_handler = ThsFileHandler()
    _observer = Observer()
    _observer.schedule(event_handler, WATCH_DIR, recursive=False)
    _observer.start()
    print(f"🔍 同花顺监控已启动, 监控目录: {WATCH_DIR}")

def stop_monitor():
    global _observer
    if _observer:
        _observer.stop(); _observer.join(); _observer = None
        print("🛑 同花顺监控已停止")

def get_monitor_status() -> dict:
    return {
        "running": _observer is not None and _observer.is_alive(),
        "watch_dir": WATCH_DIR,
        "parsed_files": len(get_parsed_files()),
    }
