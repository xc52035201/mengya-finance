import { useState, useEffect, useCallback } from "react";

interface TradeOp {
  type: string; price: number; volume: number; amount: number;
  pnl: number | null; pnl_pct: number | null;
}

interface TodayStock {
  stock_code: string; stock_name: string;
  buy_count: number; sell_count: number;
  trades: TradeOp[];
  current_price: number | null;
}

interface TodayOps {
  date: string; has_data: boolean; total_ops: number; stocks: TodayStock[];
}

interface Stats {
  today_operations: TodayOps;
}

interface MarkRecord {
  id: number;
  trade_date: string;
  stock_code: string;
  op_index: number;
  mark: "right" | "wrong";
}

export default function ReviewDaily() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [marks, setMarks] = useState<Record<string, "right" | "wrong" | null>>({});
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [markStats, setMarkStats] = useState<{ total: number; right: number; wrong: number; win_rate: number } | null>(null);

  // 标记 key: `${stock_code}-${op_index}`，op_index 用交易序号
  const markKey = (s: TodayStock, i: number) => `${s.stock_code}-${i}`;

  useEffect(() => {
    fetch("/api/stats").then(r => r.json()).then(d => setStats(d));
  }, []);

  // 从数据库加载当日标记 + 累计胜率统计
  useEffect(() => {
    const today = stats?.today_operations?.date;
    if (!today) return;
    fetch(`/api/review-marks?trade_date=${today}`)
      .then(r => r.json())
      .then(d => {
        const loaded: Record<string, "right" | "wrong" | null> = {};
        (d?.data || []).forEach((m: MarkRecord) => {
          loaded[`${m.stock_code}-${m.op_index}`] = m.mark;
        });
        setMarks(loaded);
      })
      .catch(() => {});
    fetch("/api/review-marks/stats")
      .then(r => r.json())
      .then(d => setMarkStats({ total: d.total, right: d.right, wrong: d.wrong, win_rate: d.win_rate }))
      .catch(() => {});
  }, [stats?.today_operations?.date]);

  // 切换标记并立即持久化到数据库
  const toggleMark = useCallback((key: string, stockCode: string, opIndex: number, tradeDate: string) => {
    setMarks(prev => {
      const cur = prev[key];
      let nextVal: "right" | "wrong" | null;
      if (cur === "right") nextVal = "wrong";
      else if (cur === "wrong") nextVal = null;
      else nextVal = "right";

      if (nextVal) {
        fetch("/api/review-marks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            trade_date: tradeDate,
            stock_code: stockCode,
            op_index: opIndex,
            mark: nextVal,
          }),
        })
          .then(() => fetch("/api/review-marks/stats").then(r => r.json()))
          .then(d => setMarkStats({ total: d.total, right: d.right, wrong: d.wrong, win_rate: d.win_rate }))
          .catch(() => alert("标记保存失败"));
      } else {
        // 取消标记 → 删除数据库记录
        const m = marks[key];
        if (m) {
          fetch(`/api/review-marks?trade_date=${tradeDate}`)
            .then(r => r.json())
            .then(d => {
              const rec = (d?.data || []).find((x: MarkRecord) => x.stock_code === stockCode && x.op_index === opIndex);
              if (rec) return fetch(`/api/review-marks/${rec.id}`, { method: "DELETE" });
            })
            .then(() => fetch("/api/review-marks/stats").then(r => r.json()))
            .then(d => setMarkStats({ total: d.total, right: d.right, wrong: d.wrong, win_rate: d.win_rate }))
            .catch(() => {});
        }
      }
      return { ...prev, [key]: nextVal };
    });
  }, [marks]);

  const saveReview = async () => {
    if (!summary.trim() && Object.keys(marks).length === 0) return;
    setSaving(true);
    try {
      const markText = Object.entries(marks)
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v === "right" ? "✅ 做对" : "❌ 做错"}`)
        .join("\n");
      const content = [
        markText ? `## 操作标记\n${markText}\n` : "",
        summary ? `## 复盘小结\n${summary}` : "",
      ].filter(Boolean).join("\n\n");

      await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `今日复盘 - ${stats?.today_operations?.date || new Date().toISOString().slice(0, 10)}`,
          content: content || "今日无操作",
          trade_date: stats?.today_operations?.date || new Date().toISOString().slice(0, 10),
          mood: "中性",
        }),
      });
      setSaved(true);
      setSummary("");
      setTimeout(() => setSaved(false), 3000);
    } catch {
      alert("保存失败");
    }
    setSaving(false);
  };

  const today = stats?.today_operations;

  return (
    <div>
      <h2 className="page-title">📋 今日操作复盘</h2>

      {/* 胜率统计卡 */}
      {markStats && markStats.total > 0 && (
        <div className="review-card" style={{ cursor: "default", marginBottom: 20, display: "flex", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>累计胜率</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: markStats.win_rate >= 50 ? "var(--up)" : "var(--down)" }}>
              {markStats.win_rate}%
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>做对</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: "var(--up)" }}>✅ {markStats.right}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>做错</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: "var(--down)" }}>❌ {markStats.wrong}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>总标记</div>
            <div style={{ fontSize: 20, fontWeight: 600 }}>{markStats.total}</div>
          </div>
        </div>
      )}

      {!stats ? (
        <div className="page-title" style={{ fontSize: 14, color: "var(--text-dim)" }}>加载中...</div>
      ) : !today?.has_data ? (
        <div className="import-area" style={{ cursor: "default", padding: "40px 20px" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📭</div>
          <div style={{ fontSize: 14, color: "var(--text-dim)" }}>今天暂无交易记录</div>
          <div style={{ fontSize: 12, color: "var(--text-dim)", marginTop: 8 }}>
            导入交割单后，这里会显示今日的操作记录供你复盘
          </div>
        </div>
      ) : (
        <>
          <div className="review-card" style={{ cursor: "default", marginBottom: 20 }}>
            <div style={{ fontWeight: 600, marginBottom: 12 }}>
              📅 {today.date} · 共 {today.total_ops} 笔操作
              <span style={{ fontSize: 12, color: "var(--text-dim)", marginLeft: 8 }}>
                （标记已自动保存，刷新不丢失）
              </span>
            </div>

            {today.stocks.map(s => (
              <div key={s.stock_code} style={{ marginBottom: 16, paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>
                  {s.stock_name} ({s.stock_code})
                  {s.current_price && <span style={{ marginLeft: 8, fontSize: 12, color: "var(--text-dim)" }}>现价 ¥{s.current_price.toFixed(2)}</span>}
                </div>
                {s.trades.map((t, i) => {
                  const key = markKey(s, i);
                  const mark = marks[key];
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6, fontSize: 13 }}>
                      <span className={t.type === "买入" ? "type-buy" : "type-sell"}>
                        {t.type === "买入" ? "🟢" : "🔴"} {t.type}
                      </span>
                      <span style={{ color: "var(--text-secondary)" }}>¥{t.price.toFixed(2)}</span>
                      <span style={{ color: "var(--text-dim)" }}>× {t.volume}股</span>
                      <span style={{ color: "var(--text-dim)" }}>= ¥{t.amount.toLocaleString()}</span>
                      {t.pnl !== null && (
                        <span style={{ color: t.pnl >= 0 ? "var(--up)" : "var(--down)", fontWeight: 600 }}>
                          {t.pnl >= 0 ? "+" : ""}¥{Math.abs(t.pnl).toLocaleString()}
                        </span>
                      )}
                      <div className="mark-row">
                        <button
                          className={`mark-btn ${mark === "right" ? "mark-right" : ""}`}
                          onClick={() => toggleMark(key, s.stock_code, i, today.date)}
                        >
                          ✅ 做对
                        </button>
                        <button
                          className={`mark-btn ${mark === "wrong" ? "mark-wrong" : ""}`}
                          onClick={() => toggleMark(key, s.stock_code, i, today.date)}
                        >
                          ❌ 做错
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* 复盘小结 */}
          <div className="review-form">
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 8 }}>✍️ 复盘小结</div>
            <textarea
              style={{
                width: "100%", minHeight: 120, background: "var(--bg-input)",
                border: "1px solid var(--border)", borderRadius: 4, padding: 10,
                color: "var(--text)", fontFamily: "inherit", fontSize: 13, resize: "vertical",
              }}
              placeholder="今天做对了什么？哪里可以做得更好？有什么感悟？"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <button className="btn btn-primary" onClick={saveReview} disabled={saving}>
                {saving ? "⏳ 保存中..." : "💾 保存复盘"}
              </button>
              {saved && <span style={{ color: "var(--down)", fontSize: 13, alignSelf: "center" }}>✅ 已保存！</span>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
