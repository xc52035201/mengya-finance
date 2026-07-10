import { useState, useEffect } from "react";

interface WatchItem {
  id: number; stock_code: string; stock_name: string;
  note: string; added_at: string;
}

interface StockAnalysis {
  stock_code: string; available: boolean; name?: string;
  indicators?: {
    rsi: { value: number; signal: string };
    macd: { macd: number; signal: number; histogram: number; direction: string };
    moving_averages: { current: number; ma5: number; ma10: number; ma20: number; ma60: number };
    bollinger: { upper: number; mid: number; lower: number; position: string };
    volume: { current: number; avg_20: number; ratio: number };
    performance: { pct_1d: number; pct_5d: number };
    support_resistance: { support: number; resistance: number };
  };
}

export default function Watchlist() {
  const [stocks, setStocks] = useState<WatchItem[]>([]);
  const [importText, setImportText] = useState("");
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [analyses, setAnalyses] = useState<Record<string, StockAnalysis>>({});
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  const load = () => {
    setLoading(true);
    fetch("/api/watchlist").then(r => r.json()).then(d => {
      setStocks(d.data || []);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(load, []);

  const doImport = async () => {
    const lines = importText.trim().split("\n").filter(Boolean);
    const stocks: { code: string; name: string }[] = [];
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 1 && /^\d{6}$/.test(parts[0])) {
        stocks.push({ code: parts[0], name: parts.slice(1).join(" ") || parts[0] });
      }
    }
    if (!stocks.length) { setMsg("❌ 未识别到有效股票代码"); return; }
    const res = await fetch("/api/watchlist/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stocks }),
    });
    const data = await res.json();
    setMsg(`✅ 导入 ${data.imported} 只，跳过 ${data.skipped} 只（已存在）`);
    setImportText("");
    load();
    setTimeout(() => setMsg(""), 4000);
  };

  const doDelete = async (id: number) => {
    await fetch(`/api/watchlist/${id}`, { method: "DELETE" });
    setExpanded(prev => { const n = { ...prev }; delete n[id]; return n; });
    load();
  };

  const toggleExpand = async (item: WatchItem) => {
    const code = item.stock_code;
    if (expanded[item.id]) {
      setExpanded(prev => ({ ...prev, [item.id]: false }));
      return;
    }
    if (!analyses[code]) {
      setLoadingId(item.id);
      try {
        const res = await fetch(`/api/stock-analysis/${code}?period=3mo`);
        const data = await res.json();
        setAnalyses(prev => ({ ...prev, [code]: data }));
      } catch { /* ignore */ }
      setLoadingId(null);
    }
    setExpanded(prev => ({ ...prev, [item.id]: true }));
  };

  const color = (n: number | null | undefined) =>
    n !== null && n !== undefined ? (n > 0 ? "var(--up)" : n < 0 ? "var(--down)" : "var(--flat)") : undefined;

  const fmtPct = (n: number | null | undefined) =>
    n !== null && n !== undefined ? `${n > 0 ? "+" : ""}${n.toFixed(2)}%` : "-";

  return (
    <div>
      <h2 className="page-title">⭐ 自选股</h2>

      {/* 导入区 */}
      <div className="import-area">
        <div className="import-icon">📥</div>
        <div className="import-text">粘贴同花顺自选股（代码+名称，每行一只）</div>
        <textarea
          className="import-input"
          placeholder={
            "同花顺自选股导出格式，直接粘贴：\n" +
            "603938  三孚股份\n" +
            "000001  平安银行\n" +
            "600519  贵州茅台"
          }
          value={importText}
          onChange={e => setImportText(e.target.value)}
          rows={6}
        />
        <button className="btn btn-primary mt-12" onClick={doImport} disabled={!importText.trim()}>
          导入自选股
        </button>
        {msg && <p style={{ fontSize: 13, marginTop: 8, color: "var(--down)", fontWeight: 600 }}>{msg}</p>}
        <p style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
          支持 6位代码+名称 格式，自动去重
        </p>
      </div>

      {/* 列表 */}
      {loading ? (
        <p style={{ color: "var(--text-dim)", textAlign: "center", padding: 40 }}>加载中...</p>
      ) : stocks.length === 0 ? (
        <div className="import-area" style={{ cursor: "default", padding: "40px 20px" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📭</div>
          <div style={{ fontSize: 14, color: "var(--text-dim)" }}>
            还没有自选股，从同花顺导出粘贴到上方
          </div>
        </div>
      ) : (
        <div style={{ marginTop: 20 }}>
          <div className="flex-between" style={{ marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: "var(--text-secondary)", fontWeight: 500 }}>
              共 {stocks.length} 只自选股 · 点击展开技术分析
            </span>
          </div>

          {stocks.map(item => {
            const isOpen = expanded[item.id];
            const analysis = analyses[item.stock_code];
            const isLoading = loadingId === item.id;

            return (
              <div key={item.id} className="watch-card" style={{ marginBottom: 8 }}>
                <div className="watch-card-header" onClick={() => toggleExpand(item)}>
                  <div className="watch-name-row">
                    <span className="watch-star">⭐</span>
                    <strong className="watch-name">{item.stock_name}</strong>
                    <span className="watch-code">{item.stock_code}</span>
                  </div>
                  <div className="watch-actions">
                    {analysis?.indicators?.rsi && (
                      <span className={`tech-tag ${analysis.indicators.rsi.signal === "超买" ? "tech-overbought" : analysis.indicators.rsi.signal === "超卖" ? "tech-oversold" : "tech-neutral"}`}>
                        RSI {analysis.indicators.rsi.value}
                      </span>
                    )}
                    {isLoading ? (
                      <span style={{ fontSize: 11, color: "var(--text-dim)" }}>分析中...</span>
                    ) : (
                      <span className="expand-arrow" style={{ transform: isOpen ? "rotate(90deg)" : "none" }}>▶</span>
                    )}
                  </div>
                </div>

                {isOpen && analysis?.available && (
                  <div className="watch-detail">
                    <div className="watch-detail-grid">
                      {/* 均线 */}
                      <div className="watch-detail-item">
                        <div className="wd-label">均线</div>
                        <div className="wd-value">
                          MA5: <span className="wd-num">¥{analysis.indicators!.moving_averages.ma5?.toFixed(2) ?? "-"}</span><br />
                          MA10: <span className="wd-num">¥{analysis.indicators!.moving_averages.ma10?.toFixed(2) ?? "-"}</span><br />
                          MA20: <span className="wd-num">¥{analysis.indicators!.moving_averages.ma20?.toFixed(2) ?? "-"}</span><br />
                          MA60: <span className="wd-num">¥{analysis.indicators!.moving_averages.ma60?.toFixed(2) ?? "-"}</span>
                        </div>
                      </div>
                      {/* RSI */}
                      <div className="watch-detail-item">
                        <div className="wd-label">RSI(14)</div>
                        <div className="wd-value">
                          <span className={`wd-tag ${analysis.indicators!.rsi.signal === "超买" ? "wd-danger" : analysis.indicators!.rsi.signal === "超卖" ? "wd-success" : "wd-neutral"}`}>
                            {analysis.indicators!.rsi.value}
                          </span>
                          <div style={{ fontSize: 11, marginTop: 2, color: "var(--text-dim)" }}>
                            {analysis.indicators!.rsi.signal}
                          </div>
                        </div>
                      </div>
                      {/* MACD */}
                      <div className="watch-detail-item">
                        <div className="wd-label">MACD</div>
                        <div className="wd-value">
                          <span className={`wd-tag ${analysis.indicators!.macd.direction === "多头" ? "wd-bull" : "wd-bear"}`}>
                            {analysis.indicators!.macd.direction}
                          </span>
                          <div style={{ fontSize: 10, marginTop: 2, color: "var(--text-dim)" }}>
                            DIF: {analysis.indicators!.macd.macd?.toFixed(2)}<br />
                            DEA: {analysis.indicators!.macd.signal?.toFixed(2)}<br />
                            柱: {analysis.indicators!.macd.histogram?.toFixed(2)}
                          </div>
                        </div>
                      </div>
                      {/* 布林带 */}
                      <div className="watch-detail-item">
                        <div className="wd-label">布林带</div>
                        <div className="wd-value">
                          <span className={`wd-tag ${analysis.indicators!.bollinger.position === "上轨之上" ? "wd-danger" : analysis.indicators!.bollinger.position === "下轨之下" ? "wd-success" : "wd-neutral"}`}>
                            {analysis.indicators!.bollinger.position}
                          </span>
                          <div style={{ fontSize: 10, marginTop: 2, color: "var(--text-dim)" }}>
                            上轨: ¥{analysis.indicators!.bollinger.upper?.toFixed(2)}<br />
                            中轨: ¥{analysis.indicators!.bollinger.mid?.toFixed(2)}<br />
                            下轨: ¥{analysis.indicators!.bollinger.lower?.toFixed(2)}
                          </div>
                        </div>
                      </div>
                      {/* 涨跌幅 */}
                      <div className="watch-detail-item">
                        <div className="wd-label">涨跌幅</div>
                        <div className="wd-value">
                          <span style={{ color: color(analysis.indicators!.performance?.pct_1d) }}>
                            今日: {fmtPct(analysis.indicators!.performance?.pct_1d)}
                          </span><br />
                          <span style={{ color: color(analysis.indicators!.performance?.pct_5d) }}>
                            5日: {fmtPct(analysis.indicators!.performance?.pct_5d)}
                          </span>
                        </div>
                      </div>
                      {/* 支撑阻力 */}
                      <div className="watch-detail-item">
                        <div className="wd-label">支撑 / 阻力</div>
                        <div className="wd-value">
                          <span className="wd-num">¥{analysis.indicators!.support_resistance.support.toFixed(2)}</span>
                          <span style={{ color: "var(--text-dim)", margin: "0 4px" }}>/</span>
                          <span className="wd-num">¥{analysis.indicators!.support_resistance.resistance.toFixed(2)}</span>
                          <div style={{ fontSize: 10, marginTop: 2, color: "var(--text-dim)" }}>
                            现价: ¥{analysis.indicators!.moving_averages.current.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div style={{ marginTop: 10, textAlign: "right" }}>
                      <button className="btn btn-danger btn-sm" onClick={() => doDelete(item.id)} style={{ fontSize: 11, padding: "2px 10px" }}>
                        ✕ 删除
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
