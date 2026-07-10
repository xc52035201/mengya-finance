import { useState, useEffect } from "react";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie, Legend,
} from "recharts";

interface TradeOp {
  type: string; price: number; volume: number; amount: number;
  pnl: number | null; pnl_pct: number | null;
}

interface TodayStock {
  stock_code: string; stock_name: string;
  buy_count: number; sell_count: number;
  buy_volume: number; sell_volume: number;
  buy_amount: number; sell_amount: number;
  avg_buy_today: number | null; avg_sell_price: number | null;
  hist_buy_cost: number | null; hist_realized_pnl: number | null;
  current_price: number | null;
  trades: TradeOp[];
}

interface TodayOps {
  date: string; has_data: boolean; total_ops: number; stocks: TodayStock[];
}

interface StockPerf {
  stock_code: string; stock_name: string;
  buy_count: number; sell_count: number; total_ops: number;
  buy_amount: number; sell_amount: number;
  avg_buy_price: number; avg_sell_price: number;
  position_size: number; position_value: number; position_avg_cost: number;
  realized_pnl: number; realized_pnl_pct: number;
  floating_pnl: number | null; floating_pnl_pct: number | null;
  current_price: number | null; market_value: number | null;
  total_pnl: number | null; total_pnl_pct: number | null;
  last_trade_date: string; status: string;
}

interface Stats {
  overview: {
    total_trades: number; buy_count: number; sell_count: number;
    total_buy_amount: number; total_sell_amount: number;
    stocks_count: number; first_trade_date: string | null; last_trade_date: string | null;
    total_realized_pnl: number; total_position_value: number; total_floating_pnl: number;
  };
  stock_performance: StockPerf[];
  monthly_stats: Array<{ month: string; trades: number; amount: number }>;
  today_operations: TodayOps;
}

interface MonthlyPnl {
  month: string; pnl: number; buy_amount: number; sell_amount: number; trades: number;
}

interface StockAnalysis {
  stock_code: string; available: boolean; indicators?: any; error?: string;
}

type SortKey = "realized_pnl" | "floating_pnl" | "total_pnl" | "buy_amount" | "sell_amount"
  | "total_ops" | "stock_name" | "stock_code" | "position_size"
  | "position_avg_cost" | "avg_buy_price" | "avg_sell_price" | "current_price";

const COLORS = { up: "#e74c3c", down: "#2ecc71", neutral: "#8899b0" };
const CHART_COLORS = ["#4d9eff", "#e74c3c", "#f0b429", "#7c3aed", "#2ecc71", "#ff8c42"];

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#1a2340", border: "1px solid #2a3d5c", borderRadius: 6, padding: "10px 14px", fontSize: 12, color: "#e8edf5" }}>
      <div style={{ fontWeight: 700, marginBottom: 4, fontSize: 13 }}>{label}</div>
      {payload.map((entry: any, i: number) => (
        <div key={i} style={{ color: entry.color, marginTop: 2 }}>
          {entry.name}: {typeof entry.value === "number" ? entry.value.toLocaleString() : entry.value}
        </div>
      ))}
    </div>
  );
};

export default function Analytics() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [monthlyPnl, setMonthlyPnl] = useState<MonthlyPnl[]>([]);
  const [watcherStatus, setWatcherStatus] = useState<any>(null);
  const [sortKey, setSortKey] = useState<SortKey>("total_pnl");
  const [sortAsc, setSortAsc] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [todayExpanded, setTodayExpanded] = useState(true);
  const [stockAnalyses, setStockAnalyses] = useState<Record<string, StockAnalysis>>({});
  const [analyzingStock, setAnalyzingStock] = useState<string | null>(null);
  const [selectedChart, setSelectedChart] = useState<"pnl" | "stock" | "winrate">("pnl");

  const load = () => {
    fetch("/api/stats").then(r => r.json()).then(d => setStats(d));
    fetch("/api/watcher/status").then(r => r.json()).then(d => setWatcherStatus(d));
    fetch("/api/monthly-pnl").then(r => r.json()).then(d => setMonthlyPnl(d.data || []));
  };

  useEffect(load, []);

  const refresh = () => {
    setRefreshing(true);
    load();
    setTimeout(() => setRefreshing(false), 500);
  };

  const startWatcher = async () => { await fetch("/api/watcher/start", { method: "POST" }); refresh(); };
  const stopWatcher = async () => { await fetch("/api/watcher/stop", { method: "POST" }); refresh(); };

  const deleteStock = async (code: string, name: string) => {
    if (!confirm(`确定删除「${name} (${code})」的所有交易记录？此操作不可撤销！`)) return;
    await fetch(`/api/trades/stock/${code}`, { method: "DELETE" });
    refresh();
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else { setSortKey(key); setSortAsc(false); }
  };

  const sArrow = (k: SortKey) => sortKey === k ? (sortAsc ? " ▲" : " ▼") : "";

  const fmt = (n: number | null | undefined, prefix = "¥") =>
    n !== null && n !== undefined ? `${prefix}${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "-";

  const color = (n: number | null | undefined) =>
    n !== null && n !== undefined ? (n > 0 ? "var(--up)" : n < 0 ? "var(--down)" : "var(--flat)") : undefined;

  const loadStockAnalysis = async (code: string) => {
    if (stockAnalyses[code]) return;
    setAnalyzingStock(code);
    try {
      const res = await fetch(`/api/stock-analysis/${code}?period=3mo`);
      const data = await res.json();
      setStockAnalyses(prev => ({ ...prev, [code]: data }));
    } catch { /* ignore */ }
    setAnalyzingStock(null);
  };

  if (!stats) return <div className="page-title" style={{ padding: 40, textAlign: "center", color: "var(--text-dim)" }}>加载中...</div>;

  const { overview, monthly_stats, today_operations } = stats;

  const sorted = [...stats.stock_performance].sort((a, b) => {
    let cmp = 0;
    switch (sortKey) {
      case "total_pnl": cmp = (a.total_pnl ?? 0) - (b.total_pnl ?? 0); break;
      case "realized_pnl": cmp = a.realized_pnl - b.realized_pnl; break;
      case "floating_pnl": cmp = (a.floating_pnl ?? 0) - (b.floating_pnl ?? 0); break;
      case "buy_amount": cmp = a.buy_amount - b.buy_amount; break;
      case "sell_amount": cmp = a.sell_amount - b.sell_amount; break;
      case "total_ops": cmp = a.total_ops - b.total_ops; break;
      case "position_avg_cost": cmp = a.position_avg_cost - b.position_avg_cost; break;
      case "avg_buy_price": cmp = a.avg_buy_price - b.avg_buy_price; break;
      case "avg_sell_price": cmp = a.avg_sell_price - b.avg_sell_price; break;
      case "stock_name": cmp = a.stock_name.localeCompare(b.stock_name); break;
      case "stock_code": cmp = a.stock_code.localeCompare(b.stock_code); break;
      case "position_size": cmp = a.position_size - b.position_size; break;
      case "current_price": cmp = (a.current_price ?? 0) - (b.current_price ?? 0); break;
    }
    return sortAsc ? cmp : -cmp;
  });

  // 图表数据
  const pnlChartData = monthlyPnl.map(m => ({
    month: m.month,
    "月度盈亏": m.pnl,
    "交易次数": m.trades,
  }));

  const stockPnlData = [...stats.stock_performance]
    .sort((a, b) => Math.abs(b.total_pnl ?? 0) - Math.abs(a.total_pnl ?? 0))
    .slice(0, 10)
    .map(s => ({
      name: s.stock_name,
      "盈亏": s.total_pnl ?? 0,
    }));

  // 胜率统计
  const winStocks = stats.stock_performance.filter(s => (s.total_pnl ?? 0) > 0).length;
  const loseStocks = stats.stock_performance.filter(s => (s.total_pnl ?? 0) < 0).length;
  const flatStocks = stats.stock_performance.length - winStocks - loseStocks;
  const winRateData = [
    { name: "盈利", value: winStocks, color: COLORS.up },
    { name: "亏损", value: loseStocks, color: COLORS.down },
    ...(flatStocks > 0 ? [{ name: "持平", value: flatStocks, color: COLORS.neutral }] : []),
  ];

  const totalPnl = (overview.total_realized_pnl ?? 0) + (overview.total_floating_pnl ?? 0);

  return (
    <div>
      {/* ========== 顶部概览 ========== */}
      <div className="flex-between" style={{ marginBottom: 20 }}>
        <h2 className="page-title" style={{ margin: 0 }}>
          📈 数据分析
          {overview.last_trade_date && (
            <span className="badge">最近交易: {overview.last_trade_date}</span>
          )}
        </h2>
        <button className="btn btn-primary" onClick={refresh} disabled={refreshing}>
          {refreshing ? "⏳ 刷新中..." : "🔄 一键刷新"}
        </button>
      </div>

      {/* ========== 总盈亏大卡片 ========== */}
      <div className="perf-card perf-card-main" style={{ marginBottom: 20, cursor: "default" }}>
        <div className="perf-label">总盈亏（已实现 + 浮动）</div>
        <div className={`perf-value ${totalPnl >= 0 ? "up" : "down"}`}>
          {totalPnl >= 0 ? "+" : ""}¥{Math.abs(totalPnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}
        </div>
        <div className="perf-sub">
          已实现: ¥{overview.total_realized_pnl.toLocaleString()} · 浮动: ¥{overview.total_floating_pnl.toLocaleString()}
          · 总交易 {overview.total_trades} 次 · {overview.stocks_count} 只股票
          {overview.first_trade_date && ` · 始于 ${overview.first_trade_date}`}
        </div>
      </div>

      {/* ========== 图表区域 ========== */}
      <div style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {[
            { key: "pnl", label: "月度盈亏趋势" },
            { key: "stock", label: "个股盈亏排行" },
            { key: "winrate", label: "胜率分布" },
          ].map(tab => (
            <button
              key={tab.key}
              className={`btn ${selectedChart === tab.key ? "btn-primary" : "btn-outline"} btn-sm`}
              onClick={() => setSelectedChart(tab.key as typeof selectedChart)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="chart-area">
          {selectedChart === "pnl" && pnlChartData.length > 0 && (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={pnlChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e2d4a" />
                <XAxis dataKey="month" stroke="#5a6b85" fontSize={11} />
                <YAxis stroke="#5a6b85" fontSize={11} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="月度盈亏" stroke="#e74c3c" strokeWidth={2}
                  dot={{ r: 3, fill: "#e74c3c" }} activeDot={{ r: 5, fill: "#e74c3c" }} />
              </LineChart>
            </ResponsiveContainer>
          )}

          {selectedChart === "stock" && stockPnlData.length > 0 && (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={stockPnlData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#1e2d4a" />
                <XAxis type="number" stroke="#5a6b85" fontSize={11} />
                <YAxis type="category" dataKey="name" stroke="#5a6b85" fontSize={11} width={80} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="盈亏" radius={[0, 4, 4, 0]}>
                  {stockPnlData.map((entry, i) => (
                    <Cell key={i} fill={entry["盈亏"] >= 0 ? COLORS.up : COLORS.down} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}

          {selectedChart === "winrate" && winRateData.length > 0 && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 280 }}>
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie data={winRateData} dataKey="value" nameKey="name"
                    cx="50%" cy="50%" outerRadius={90} innerRadius={50}
                    label={({ name, value, percent }) => `${name} ${value}只 (${(percent * 100).toFixed(0)}%)`}
                  >
                    {winRateData.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          {selectedChart === "pnl" && pnlChartData.length === 0 && (
            <div style={{ padding: 40, textAlign: "center", color: "var(--text-dim)" }}>暂无月度数据</div>
          )}
        </div>
      </div>

      {/* ========== 今日操作 ========== */}
      {today_operations.has_data && (
        <div style={{ marginBottom: 20 }}>
          <div
            className="section-title"
            style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, fontSize: 15, fontWeight: 700 }}
            onClick={() => setTodayExpanded(!todayExpanded)}
          >
            <span>📋 今日操作 · {today_operations.date} · 共 {today_operations.total_ops} 笔</span>
            <span style={{ fontSize: 12, color: "var(--text-dim)" }}>{todayExpanded ? "收起 ▲" : "展开 ▼"}</span>
          </div>
          {todayExpanded && (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>股票</th>
                    <th>方向</th>
                    <th className="num">成交价</th>
                    <th className="num">数量</th>
                    <th className="num">金额</th>
                    <th className="num">买入成本</th>
                    <th className="num">现价</th>
                    <th className="num">盈亏</th>
                    <th className="num">盈亏%</th>
                  </tr>
                </thead>
                <tbody>
                  {today_operations.stocks.map(s => (
                    s.trades.map((t, i) => (
                      <tr key={`${s.stock_code}-${i}`}>
                        {i === 0 && (
                          <td rowSpan={s.trades.length}>
                            <strong>{s.stock_name}</strong>
                            <div style={{ fontSize: 11, color: "var(--text-dim)" }}>{s.stock_code}</div>
                          </td>
                        )}
                        <td className={t.type === "买入" ? "type-buy" : "type-sell"}>
                          {t.type === "买入" ? "🟢 买入" : "🔴 卖出"}
                        </td>
                        <td className="num">¥{t.price.toFixed(2)}</td>
                        <td className="num">{t.volume.toLocaleString()}</td>
                        <td className="num">¥{t.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                        {i === 0 && (
                          <td rowSpan={s.trades.length} className="num" style={{ fontWeight: 600 }}>
                            {s.hist_buy_cost ? `¥${s.hist_buy_cost.toFixed(2)}` : "-"}
                          </td>
                        )}
                        {i === 0 && (
                          <td rowSpan={s.trades.length} className="num" style={{ fontWeight: 600 }}>
                            {s.current_price ? `¥${s.current_price.toFixed(2)}` : "-"}
                          </td>
                        )}
                        <td className="num" style={{ fontWeight: 700, color: color(t.pnl) }}>
                          {t.pnl !== null && t.pnl !== undefined
                            ? `${t.pnl >= 0 ? "+" : ""}¥${Math.abs(t.pnl).toLocaleString()}`
                            : "-"}
                        </td>
                        <td className="num" style={{ color: color(t.pnl_pct) }}>
                          {t.pnl_pct !== null && t.pnl_pct !== undefined
                            ? `${t.pnl_pct >= 0 ? "+" : ""}${t.pnl_pct.toFixed(2)}%`
                            : "-"}
                        </td>
                      </tr>
                    ))
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ========== 概览卡片 ========== */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div className="stat-value">{overview.total_trades}</div>
          <div className="stat-label">总交易次数</div>
        </div>
        <div className="stat-card">
          <div className="stat-value" style={{ fontSize: 20 }}>{overview.buy_count}🟢 / {overview.sell_count}🔴</div>
          <div className="stat-label">买入 / 卖出</div>
        </div>
        <div className="stat-card">
          <div className="stat-value" style={{ color: color(overview.total_realized_pnl) }}>
            {overview.total_realized_pnl > 0 ? "+" : ""}¥{Math.abs(overview.total_realized_pnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div className="stat-label">已实现盈亏</div>
        </div>
        <div className="stat-card">
          <div className="stat-value" style={{ color: color(overview.total_floating_pnl) }}>
            {overview.total_floating_pnl > 0 ? "+" : ""}¥{Math.abs(overview.total_floating_pnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div className="stat-label">浮动盈亏</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{overview.stocks_count}</div>
          <div className="stat-label">操作股票数</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{overview.total_position_value > 0 ? `¥${(overview.total_position_value).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "-"}</div>
          <div className="stat-label">持仓市值</div>
        </div>
      </div>

      {/* ========== 同花顺监控 ========== */}
      <div className="watcher-bar" style={{ marginBottom: 20 }}>
        <div className="status-info">
          <span className={`status-dot ${watcherStatus?.running ? "running" : "stopped"}`} />
          <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            📁 同花顺自动导入
            <span style={{ marginLeft: 12, color: "var(--text-dim)", fontSize: 12 }}>
              监控: E:\ths_exports\ | 已解析: {watcherStatus?.parsed_files ?? 0} 文件
            </span>
          </span>
        </div>
        <div>
          {watcherStatus?.running ? (
            <button className="btn btn-danger btn-sm" onClick={stopWatcher}>停止</button>
          ) : (
            <button className="btn btn-primary btn-sm" onClick={startWatcher}>启动</button>
          )}
        </div>
      </div>

      {/* ========== 个股盈亏排名 + AI技术面分析 ========== */}
      <div className="flex-between" style={{ marginBottom: 12 }}>
        <div className="section-title" style={{ margin: 0, border: "none", padding: 0, fontSize: 15, fontWeight: 700 }}>
          📈 个股盈亏排名
          <span style={{ fontSize: 11, color: "var(--text-dim)", fontWeight: 400, marginLeft: 8 }}>FIFO计算 · 含实时行情浮动盈亏</span>
        </div>
        <span style={{ fontSize: 12, color: "var(--text-dim)" }}>点击列头排序 · 点击股票名查AI分析</span>
      </div>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ cursor: "pointer" }} onClick={() => toggleSort("stock_name")}>股票{sArrow("stock_name")}</th>
              <th style={{ cursor: "pointer" }} onClick={() => toggleSort("stock_code")}>代码{sArrow("stock_code")}</th>
              <th className="num" style={{ cursor: "pointer" }} onClick={() => toggleSort("position_size")}>持仓{sArrow("position_size")}</th>
              <th className="num" style={{ cursor: "pointer" }} onClick={() => toggleSort("position_avg_cost")}>成本价{sArrow("position_avg_cost")}</th>
              <th className="num" style={{ cursor: "pointer" }} onClick={() => toggleSort("current_price")}>现价{sArrow("current_price")}</th>
              <th className="num" style={{ cursor: "pointer" }} onClick={() => toggleSort("total_pnl")}>总盈亏{sArrow("total_pnl")}</th>
              <th className="num" style={{ cursor: "pointer" }} onClick={() => toggleSort("realized_pnl")}>已实现{sArrow("realized_pnl")}</th>
              <th className="num" style={{ cursor: "pointer" }} onClick={() => toggleSort("floating_pnl")}>浮动{sArrow("floating_pnl")}</th>
              <th className="num">技术面</th>
              <th className="num" style={{ cursor: "pointer" }} onClick={() => toggleSort("total_ops")}>操作{sArrow("total_ops")}</th>
              <th className="num">状态</th>
              <th className="num">操作</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((s) => {
              const analysis = stockAnalyses[s.stock_code];
              return (
                <tr key={s.stock_code}>
                  <td>
                    <strong
                      style={{ cursor: "pointer", borderBottom: "1px dashed var(--text-link)" }}
                      onClick={() => loadStockAnalysis(s.stock_code)}
                      title="点击加载AI技术面分析"
                    >
                      {s.stock_name}
                    </strong>
                    {/* AI 技术面气泡 */}
                    {analysis && analysis.available && (
                      <div className="tech-bubble">
                        {analysis.indicators?.rsi && (
                          <span className={`tech-tag ${analysis.indicators.rsi.signal === "超买" ? "tech-overbought" : analysis.indicators.rsi.signal === "超卖" ? "tech-oversold" : "tech-neutral"}`}>
                            RSI {analysis.indicators.rsi.value}
                          </span>
                        )}
                        {analysis.indicators?.macd && (
                          <span className={`tech-tag ${analysis.indicators.macd.direction === "多头" ? "tech-bull" : "tech-bear"}`}>
                            MACD {analysis.indicators.macd.direction}
                          </span>
                        )}
                        {analysis.indicators?.moving_averages?.ma20 && (
                          <span className="tech-tag tech-neutral">
                            MA20 ¥{analysis.indicators.moving_averages.ma20}
                          </span>
                        )}
                        {analysis.indicators?.bollinger && (
                          <span className={`tech-tag ${analysis.indicators.bollinger.position === "上轨之上" ? "tech-overbought" : analysis.indicators.bollinger.position === "下轨之下" ? "tech-oversold" : "tech-neutral"}`}>
                            {analysis.indicators.bollinger.position}
                          </span>
                        )}
                      </div>
                    )}
                    {analyzingStock === s.stock_code && (
                      <span style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 4 }}>分析中...</span>
                    )}
                  </td>
                  <td style={{ color: "var(--text-dim)", fontSize: 12 }}>{s.stock_code}</td>
                  <td className="num">{s.position_size > 0 ? `${s.position_size.toLocaleString()}股` : "-"}</td>
                  <td className="num">{s.position_avg_cost > 0 ? `¥${s.position_avg_cost.toFixed(2)}` : "-"}</td>
                  <td className="num" style={{ fontWeight: 600, color: color(s.current_price ?? 0) }}>
                    {s.current_price ? `¥${s.current_price.toFixed(2)}` : "-"}
                  </td>
                  <td className="num" style={{ fontWeight: 700, color: color(s.total_pnl) }}>
                    {s.total_pnl !== null ? `${s.total_pnl > 0 ? "+" : ""}¥${Math.abs(s.total_pnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "-"}
                  </td>
                  <td className="num" style={{ color: color(s.realized_pnl) }}>
                    {s.realized_pnl !== 0 ? `${s.realized_pnl > 0 ? "+" : ""}¥${Math.abs(s.realized_pnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "-"}
                  </td>
                  <td className="num" style={{ color: color(s.floating_pnl) }}>
                    {s.floating_pnl !== null && s.floating_pnl !== 0 ? `${s.floating_pnl > 0 ? "+" : ""}¥${Math.abs(s.floating_pnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}` : "-"}
                  </td>
                  <td className="num">
                    <button
                      className="btn btn-sm"
                      style={{ fontSize: 10, padding: "2px 6px", background: "var(--bg-card)", border: "1px solid var(--border)" }}
                      onClick={() => loadStockAnalysis(s.stock_code)}
                    >
                      {stockAnalyses[s.stock_code] ? "刷新" : "AI分析"}
                    </button>
                  </td>
                  <td className="num">{s.total_ops}</td>
                  <td className="num">
                    <span className={`tag ${s.status === "持仓中" ? "tag-up" : "tag-down"}`}>
                      {s.status}
                    </span>
                  </td>
                  <td className="num">
                    <button
                      className="btn btn-danger btn-sm"
                      style={{ fontSize: 11, padding: "2px 8px" }}
                      onClick={() => deleteStock(s.stock_code, s.stock_name)}
                    >删除</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ========== 月度统计 ========== */}
      {monthly_stats.length > 0 && (
        <>
          <div className="section-title" style={{ fontSize: 15, fontWeight: 700, marginBottom: 12, marginTop: 24 }}>📅 月度交易统计</div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>月份</th>
                  <th className="num">交易次数</th>
                  <th className="num">交易金额</th>
                </tr>
              </thead>
              <tbody>
                {monthly_stats.map((m) => (
                  <tr key={m.month}>
                    <td>{m.month}</td>
                    <td className="num">{m.trades}</td>
                    <td className="num">¥{m.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
