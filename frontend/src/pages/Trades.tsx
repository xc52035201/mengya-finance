import { useState, useEffect } from "react";

interface Trade {
  id: number;
  stock_code: string;
  stock_name: string;
  trade_type: string;
  price: number;
  volume: number;
  amount: number;
  trade_date: string;
  source: string;
}

export default function Trades() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [csvText, setCsvText] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");

  const load = (p: number) => {
    fetch(`/api/trades?page=${p}&page_size=20`)
      .then((r) => r.json())
      .then((d) => {
        setTrades(d.data);
        setTotal(d.total);
        setPage(d.page);
      });
  };

  useEffect(() => load(1), []);

  const parseCSV = (text: string) => {
    const lines = text.trim().split("\n");
    if (lines.length < 2) return [];

    // 自动识别列位置（同花顺格式）
    const HEADER_KEYWORDS = ["证券代码", "股票代码", "代码", "序号", "成交日期", "合约编号", "时间", "资金账号", "股东代码"];
    const firstLine = lines[0].toLowerCase();

    const isHeader = lines[0].includes("证券") || lines[0].includes("代码") || lines[0].includes("序号") || lines[0].includes("股东");

    let colMap: number[] | null = null;
    let startRow = 0;

    if (isHeader) {
      startRow = 1;
      const sep = lines[0].includes("\t") ? "\t" : ",";
      const headers = lines[0].split(sep).map(h => h.trim());
      const keywords: Record<string, string[]> = {
        code: ["证券代码", "股票代码", "代码"],
        name: ["证券名称", "股票名称", "名称"],
        type: ["买卖标志", "买卖方向", "操作", "方向", "买卖"],
        price: ["成交价格", "成交均价", "成交价", "委托价格"],
        volume: ["成交数量", "成交量", "委托数量", "数量"],
        amount: ["成交金额", "发生金额", "金额"],
        date: ["成交日期", "发生日期", "交易日期", "日期", "时间"],
      };
      const idx: Record<string, number> = {};
      for (const [key, kws] of Object.entries(keywords)) {
        for (let i = 0; i < headers.length; i++) {
          if (kws.some(k => headers[i].includes(k))) {
            idx[key] = i;
            break;
          }
        }
      }
      if (idx.code !== undefined && idx.name !== undefined && idx.type !== undefined && idx.date !== undefined) {
        colMap = [idx.code, idx.name, idx.type, idx.price ?? 3, idx.volume ?? 4, idx.amount ?? 5, idx.date];
      }
    }

    const parseDate = (s: string) => {
      s = s.trim().replace("/", "-");
      if (s.includes(" ")) s = s.split(" ")[0];
      if (s.includes("-")) {
        const parts = s.split("-");
        if (parts[0].length === 2) s = (parseInt(parts[0]) > 20 ? "19" : "20") + s;
        return s;
      }
      if (s.length === 8 && /^\d+$/.test(s)) {
        return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
      }
      return s;
    };

    const parseClean = (s: string) => parseFloat(s.replace(/,/g, "").replace("¥", "")) || 0;

    const result: any[] = [];
    for (let i = startRow; i < lines.length; i++) {
      const cols = lines[i].split("\t").length > 1
        ? lines[i].split("\t")
        : lines[i].split(",");
      if (cols.length < 7) continue;

      if (colMap) {
        // 列映射模式
        const getCol = (idx: number) => idx < cols.length ? cols[idx].trim() : "";
        const code = getCol(colMap[0]);
        const name = getCol(colMap[1]);
        const typeRaw = getCol(colMap[2]);
        const price = parseClean(getCol(colMap[3]));
        const volume = parseInt(String(parseClean(getCol(colMap[4])))) || 0;
        const amount = parseClean(getCol(colMap[5]));
        const dateStr = getCol(colMap[6]);

        if (!code || !name) continue;
        const tradeType = typeRaw.includes("买") ? "买入" : typeRaw.includes("卖") ? "卖出" : null;
        if (!tradeType) continue;

        result.push({
          stock_code: code.replace(/^['"]|['"]$/g, ""),
          stock_name: name.replace(/^['"]|['"]$/g, ""),
          trade_type: tradeType,
          price, volume, amount,
          trade_date: parseDate(dateStr),
        });
      } else {
        // 标准前7列模式
        const code = cols[0].trim();
        const name = cols[1].trim();
        const typeRaw = cols[2].trim();
        const price = parseClean(cols[3]);
        const volume = parseInt(String(parseClean(cols[4]))) || 0;
        const amount = parseClean(cols[5]);
        const dateStr = cols[6].trim();
        const tradeType = typeRaw.includes("买") ? "买入" : typeRaw.includes("卖") ? "卖出" : null;
        if (!code || !name || !tradeType) continue;
        result.push({
          stock_code: code.replace(/^['"]|['"]$/g, ""),
          stock_name: name.replace(/^['"]|['"]$/g, ""),
          trade_type: tradeType,
          price, volume, amount,
          trade_date: parseDate(dateStr),
        });
      }
    }
    return result;
  };

  const importCSV = async () => {
    const tradesData = parseCSV(csvText);
    if (!tradesData.length) {
      alert("未识别到有效交易记录。请检查格式：\n同花顺导出 CSV → 粘贴即可\n格式：证券代码,证券名称,买卖方向,成交价,成交量,成交金额,日期");
      return;
    }
    const res = await fetch("/api/trades/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trades: tradesData }),
    });
    const data = await res.json();
    alert(`✅ 成功导入 ${data.imported} 条记录！`);
    setCsvText("");
    load(1);
  };

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    setUploadMsg("");
    const formData = new FormData();
    formData.append("file", file);
    try {
      const r = await fetch("/api/trades/upload", { method: "POST", body: formData });
      const d = await r.json();
      if (d.ok) {
        setUploadMsg(`✅ 导入 ${d.imported} 条记录`);
        load(1);
      } else {
        setUploadMsg(`❌ ${d.error || "导入失败"}`);
      }
    } catch {
      setUploadMsg("❌ 上传失败");
    }
    setUploading(false);
    setTimeout(() => setUploadMsg(""), 5000);
  };

  const totalPages = Math.ceil(total / 20);

  return (
    <div>
      <div className="flex-between">
        <h2 className="page-title">
          💹 交割单
          <span className="badge">共 {total} 条</span>
        </h2>
      </div>

      <div className="import-area">
        <div className="import-icon">📥</div>
        <div className="import-text">粘贴同花顺导出的交割单数据（CSV格式）</div>
        <textarea
          className="import-input"
          placeholder={
            "同花顺导出格式示例（直接粘贴即可，自动识别列位置）：\n" +
            "证券代码,证券名称,买卖方向,成交价,成交量,成交金额,发生日期\n" +
            "000001,平安银行,买入,12.50,1000,12500,2026-06-20\n" +
            "000858,五粮液,卖出,145.00,200,29000,2026-06-19"
          }
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
        />
        <button className="btn btn-primary mt-12" onClick={importCSV} disabled={!csvText.trim()}>
          导入数据
        </button>
        <p style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
          支持同花顺 / 通达信 CSV、TXT、XLS、XLSX 格式，自动识别列位置
        </p>
      </div>

      {/* 文件上传 */}
      <div
        className="import-area"
        style={{ cursor: "pointer", borderColor: uploading ? "var(--accent)" : undefined }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFileUpload(f); }}
        onClick={() => document.getElementById("file-input")?.click()}
      >
        <input
          id="file-input"
          type="file"
          hidden
          accept=".xls,.xlsx,.csv,.txt"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileUpload(f); }}
        />
        <div className="import-icon">📂</div>
        <div className="import-text">
          {uploading ? "⏳ 上传解析中..." : "点击或拖拽同花顺导出的 .xls 文件到此处"}
        </div>
        {uploadMsg && (
          <p style={{ fontSize: 13, color: "var(--down)", marginTop: 8, fontWeight: 600 }}>{uploadMsg}</p>
        )}
      </div>

      {trades.length > 0 && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>日期</th>
                <th>代码</th>
                <th>名称</th>
                <th>方向</th>
                <th className="num">价格</th>
                <th className="num">数量</th>
                <th className="num">金额</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id}>
                  <td style={{ color: "var(--text-dim)", fontSize: 12 }}>{t.trade_date}</td>
                  <td style={{ fontSize: 12 }}>{t.stock_code}</td>
                  <td><strong>{t.stock_name}</strong></td>
                  <td className={t.trade_type === "买入" ? "type-buy" : "type-sell"}>
                    {t.trade_type === "买入" ? "🟢 买入" : "🔴 卖出"}
                  </td>
                  <td className="num">¥{t.price.toFixed(2)}</td>
                  <td className="num">{t.volume.toLocaleString()}</td>
                  <td className="num">¥{t.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {totalPages > 1 && (
            <div className="pagination">
              <button className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => load(page - 1)}>上一页</button>
              <span className="page-info">{page} / {totalPages}</span>
              <button className="btn btn-outline btn-sm" disabled={page >= totalPages} onClick={() => load(page + 1)}>下一页</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
