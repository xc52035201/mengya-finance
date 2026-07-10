import { useState, useEffect } from "react";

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

export default function ReviewDaily() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [marks, setMarks] = useState<Record<string, "right" | "wrong" | null>>({});
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/stats").then(r => r.json()).then(d => setStats(d));
  }, []);

  const toggleMark = (key: string) => {
    setMarks(prev => {
      const next = { ...prev };
      if (next[key] === "right") next[key] = "wrong";
      else if (next[key] === "wrong") next[key] = null;
      else next[key] = "right";
      return next;
    });
  };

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
            </div>

            {today.stocks.map(s => (
              <div key={s.stock_code} style={{ marginBottom: 16, paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>
                  {s.stock_name} ({s.stock_code})
                  {s.current_price && <span style={{ marginLeft: 8, fontSize: 12, color: "var(--text-dim)" }}>现价 ¥{s.current_price.toFixed(2)}</span>}
                </div>
                {s.trades.map((t, i) => {
                  const key = `${s.stock_code}-${i}`;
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
                          onClick={() => toggleMark(key)}
                        >
                          ✅ 做对
                        </button>
                        <button
                          className={`mark-btn ${mark === "wrong" ? "mark-wrong" : ""}`}
                          onClick={() => toggleMark(key)}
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
