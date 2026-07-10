import { useState, useEffect } from "react";

interface StockPerf {
  stock_code: string;
  stock_name: string;
  buy_count: number;
  sell_count: number;
  total_ops: number;
  buy_amount: number;
  sell_amount: number;
  avg_buy_price: number;
  avg_sell_price: number;
  position_size: number;
  position_value: number;
  position_avg_cost: number;
  realized_pnl: number;
  realized_pnl_pct: number;
  floating_pnl: number | null;
  floating_pnl_pct: number | null;
  current_price: number | null;
  market_value: number | null;
  total_pnl: number | null;
  total_pnl_pct: number | null;
  last_trade_date: string;
  status: string;
}

interface Stats {
  overview: {
    total_trades: number;
    buy_count: number;
    sell_count: number;
    total_buy_amount: number;
    total_sell_amount: number;
    stocks_count: number;
    first_trade_date: string | null;
    last_trade_date: string | null;
    total_realized_pnl: number;
    total_position_value: number;
    total_floating_pnl: number;
  };
  stock_performance: StockPerf[];
  monthly_stats: Array<{ month: string; trades: number; amount: number }>;
}

export default function AITradeAnalysis() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 异步获取统计分析
  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const res = await fetch("/api/stats");
      const data = await res.json();
      setStats(data);
    } catch {
      // 静默失败
    }
    setLoadingStats(false);
  };

  useEffect(() => {
    loadStats();
  }, []);

  const startAnalysis = async () => {
    setLoading(true);
    setError("");
    setResult("");
    try {
      const res = await fetch("/api/ai/trade-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: stats ? JSON.stringify({ stats }) : "{}",
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
      } else {
        setResult(data.result || data.reply || JSON.stringify(data));
      }
    } catch (e: any) {
      setError(e?.message || "请求失败，请检查后端服务");
    }
    setLoading(false);
  };

  const fmt = (n: number | null | undefined, prefix = "¥") =>
    n !== null && n !== undefined ? `${prefix}${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "-";

  const color = (n: number | null | undefined) =>
    n !== null && n !== undefined ? (n > 0 ? "var(--up)" : n < 0 ? "var(--down)" : "var(--flat)") : undefined;

  return (
    <div>
      <div className="flex-between">
        <h2 className="page-title">
          📊 交割单分析
          <span className="badge">基于数据分析栏</span>
        </h2>
      </div>

      <p style={{ color: "var(--text-secondary)", marginBottom: 16, fontSize: 13, lineHeight: 1.7 }}>
        根据数据分析栏的统计结果，对您的整体交易情况进行深度AI分析，找出盈利与亏损的关键因素。
      </p>

      {/* 统计概览卡片 */}
      {loadingStats ? (
        <div className="stats-grid">
          {[1, 2, 3].map((i) => (
            <div key={i} className="stat-card" style={{ opacity: 0.5 }}>
              <div className="stat-value" style={{ fontSize: 18, color: "var(--text-dim)" }}>--</div>
              <div className="stat-label">加载中...</div>
            </div>
          ))}
        </div>
      ) : stats ? (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-value">{stats.overview.total_trades}</div>
              <div className="stat-label">总交易次数</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ fontSize: 18 }}>
                {stats.overview.buy_count}🟢 / {stats.overview.sell_count}🔴
              </div>
              <div className="stat-label">买入 / 卖出</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ color: color(stats.overview.total_realized_pnl) }}>
                {stats.overview.total_realized_pnl > 0 ? "+" : ""}
                {fmt(stats.overview.total_realized_pnl, "¥")}
              </div>
              <div className="stat-label">已实现盈亏</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ color: color(stats.overview.total_floating_pnl) }}>
                {stats.overview.total_floating_pnl > 0 ? "+" : ""}
                {fmt(stats.overview.total_floating_pnl, "¥")}
              </div>
              <div className="stat-label">浮动盈亏</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.overview.stocks_count}</div>
              <div className="stat-label">操作股票数</div>
            </div>
            <div className="stat-card">
              <div className="stat-value" style={{ fontSize: 18, color: "var(--text-secondary)" }}>
                {stats.overview.first_trade_date || "-"} ~ {stats.overview.last_trade_date || "-"}
              </div>
              <div className="stat-label">交易周期</div>
            </div>
          </div>

          {/* 个股盈亏概览 */}
          <div className="section-title">📈 个股盈亏概览</div>
          <div className="data-table-wrap" style={{ marginBottom: 16 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>股票</th>
                  <th className="num">操作次数</th>
                  <th className="num">已实现盈亏</th>
                  <th className="num">浮动盈亏</th>
                  <th className="num">总盈亏</th>
                  <th className="num">状态</th>
                </tr>
              </thead>
              <tbody>
                {stats.stock_performance.slice(0, 10).map((s) => (
                  <tr key={s.stock_code}>
                    <td>
                      <strong>{s.stock_name}</strong>
                      <span style={{ color: "var(--text-dim)", fontSize: 11, marginLeft: 4 }}>{s.stock_code}</span>
                    </td>
                    <td className="num">{s.total_ops}</td>
                    <td className="num" style={{ color: color(s.realized_pnl) }}>
                      {s.realized_pnl > 0 ? "+" : ""}{fmt(s.realized_pnl, "¥")}
                    </td>
                    <td className="num" style={{ color: color(s.floating_pnl) }}>
                      {s.floating_pnl !== null ? `${s.floating_pnl > 0 ? "+" : ""}${fmt(s.floating_pnl, "¥")}` : "-"}
                    </td>
                    <td className="num" style={{ fontWeight: 700, color: color(s.total_pnl) }}>
                      {s.total_pnl !== null ? `${s.total_pnl > 0 ? "+" : ""}${fmt(s.total_pnl, "¥")}` : "-"}
                    </td>
                    <td className="num">
                      <span className={`tag ${s.status === "持仓中" ? "tag-up" : "tag-down"}`}>{s.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="review-card" style={{ textAlign: "center", padding: 32, marginBottom: 16 }}>
          <div style={{ color: "var(--text-dim)", fontSize: 13 }}>
            ⚠️ 无法加载统计数据，请确保后端服务运行正常。
          </div>
        </div>
      )}

      <button
        className="btn btn-primary"
        onClick={startAnalysis}
        disabled={loading || loadingStats}
        style={{ marginTop: 8 }}
      >
        {loading ? "⏳ 分析中..." : "🚀 开始分析"}
      </button>

      {error && (
        <div className="analysis-result" style={{ color: "var(--up)", borderColor: "var(--up)" }}>
          ⚠️ {error}
        </div>
      )}

      {result && !error && (
        <div className="analysis-result">{result}</div>
      )}
    </div>
  );
}
