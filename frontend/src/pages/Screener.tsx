import { useState, useEffect } from "react";

interface StockItem {
  code: string; name: string; price: number;
  change: number; changePct: number;
  volume: number; amount: number;
  turnover: number; pe: number;
  totalMarketCap: number; floatMarketCap: number;
  volumeRatio: number; amplitude: number;
  high: number; low: number; open: number;
  prevClose: number;
}

interface FilterState {
  changePctMin?: number; changePctMax?: number;
  priceMin?: number; priceMax?: number;
  turnoverMin?: number; turnoverMax?: number;
  peMin?: number; peMax?: number;
  marketCapMin?: number; marketCapMax?: number;
  volumeRatioMin?: number;
  amountMin?: number;
  amplitudeMin?: number;
  sortBy: string;
  order: string;
}

const PRESETS = [
  { label: "涨幅榜", params: { sortBy: "changePct", order: "desc", changePctMin: 0 } },
  { label: "跌幅榜", params: { sortBy: "changePct", order: "asc", changePctMax: 0 } },
  { label: "换手率TOP", params: { sortBy: "turnover", order: "desc", turnoverMin: 5 } },
  { label: "放量突破", params: { sortBy: "changePct", order: "desc", volumeRatioMin: 2, changePctMin: 3 } },
  { label: "低价股", params: { sortBy: "changePct", order: "desc", priceMax: 10 } },
  { label: "大市值", params: { sortBy: "totalMarketCap", order: "desc", marketCapMin: 500 } },
  { label: "小盘股", params: { sortBy: "turnover", order: "desc", marketCapMax: 50 } },
  { label: "低市盈率", params: { sortBy: "pe", order: "asc", peMin: 0, peMax: 15 } },
];

function fmt(v: any, decimals = 2) {
  if (v == null || v === undefined || v === "--") return "--";
  const n = Number(v);
  return isNaN(n) ? "--" : n.toFixed(decimals);
}

function fmtLarge(v: number | undefined | null): string {
  if (v == null || v === 0) return "--";
  const n = Number(v);
  if (n >= 10000) return (n / 10000).toFixed(2) + "万亿";
  if (n >= 1) return n.toFixed(2) + "亿";
  return (n * 10000).toFixed(0) + "万";
}

export default function Screener() {
  const [filters, setFilters] = useState<FilterState>({ sortBy: "changePct", order: "desc" });
  const [results, setResults] = useState<StockItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [activePreset, setActivePreset] = useState<string | null>("涨幅榜");
  const [error, setError] = useState("");

  // 本地过滤字段
  const [f, setF] = useState({
    changePctMin: "", changePctMax: "",
    priceMin: "", priceMax: "",
    turnoverMin: "", turnoverMax: "",
    peMin: "", peMax: "",
    marketCapMin: "", marketCapMax: "",
    volumeRatioMin: "", amountMin: "", amplitudeMin: "",
  });

  const doSearch = (p: number, override?: Partial<FilterState>) => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    const merged = { ...filters, ...override };
    Object.entries(merged).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
    });
    params.set("page", String(p));
    params.set("pageSize", "30");
    fetch(`/api/stock/screener?${params.toString()}`)
      .then(r => r.json())
      .then(d => {
        if (d.error) { setError(d.error); setResults([]); }
        else { setResults(d.stocks || []); setTotal(d.total || 0); }
        setLoading(false);
      })
      .catch(() => { setError("请求失败"); setLoading(false); });
  };

  // 初始加载
  useEffect(() => { doSearch(1); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const applyPreset = (label: string, p: any) => {
    setActivePreset(label);
    setFilters(p);
    setPage(1);
    setF({
      changePctMin: p.changePctMin != null ? String(p.changePctMin) : "",
      changePctMax: p.changePctMax != null ? String(p.changePctMax) : "",
      priceMin: "", priceMax: "",
      turnoverMin: p.turnoverMin != null ? String(p.turnoverMin) : "",
      turnoverMax: "",
      peMin: p.peMin != null ? String(p.peMin) : "",
      peMax: p.peMax != null ? String(p.peMax) : "",
      marketCapMin: p.marketCapMin != null ? String(p.marketCapMin) : "",
      marketCapMax: p.marketCapMax != null ? String(p.marketCapMax) : "",
      volumeRatioMin: p.volumeRatioMin != null ? String(p.volumeRatioMin) : "",
      amountMin: "", amplitudeMin: "",
    });
    doSearch(1, p);
  };

  const applyCustom = () => {
    const p: any = { sortBy: filters.sortBy, order: filters.order };
    if (f.changePctMin) p.changePctMin = Number(f.changePctMin);
    if (f.changePctMax) p.changePctMax = Number(f.changePctMax);
    if (f.priceMin) p.priceMin = Number(f.priceMin);
    if (f.priceMax) p.priceMax = Number(f.priceMax);
    if (f.turnoverMin) p.turnoverMin = Number(f.turnoverMin);
    if (f.turnoverMax) p.turnoverMax = Number(f.turnoverMax);
    if (f.peMin) p.peMin = Number(f.peMin);
    if (f.peMax) p.peMax = Number(f.peMax);
    if (f.marketCapMin) p.marketCapMin = Number(f.marketCapMin);
    if (f.marketCapMax) p.marketCapMax = Number(f.marketCapMax);
    if (f.volumeRatioMin) p.volumeRatioMin = Number(f.volumeRatioMin);
    if (f.amountMin) p.amountMin = Number(f.amountMin);
    if (f.amplitudeMin) p.amplitudeMin = Number(f.amplitudeMin);
    setActivePreset(null);
    setFilters(p);
    setPage(1);
    doSearch(1, p);
  };

  const toggleSort = (field: string) => {
    const order = filters.sortBy === field && filters.order === "desc" ? "asc" : "desc";
    const p = { ...filters, sortBy: field, order };
    setFilters(p);
    setActivePreset(null);
    setPage(1);
    doSearch(1, p);
  };

  const totalPages = Math.ceil(total / 30);

  const colorClass = (v: number) => v > 0 ? "up" : v < 0 ? "down" : "";

  return (
    <div className="screener-page">
      <div className="section-header">
        <span className="section-title">🔍 智能选股器</span>
        <span className="section-more" style={{ cursor: "pointer" }} onClick={() => setShowFilters(!showFilters)}>
          {showFilters ? "收起筛选" : "自定义筛选 ▾"}
        </span>
      </div>

      {/* 预设标签 */}
      <div className="preset-bar">
        {PRESETS.map(p => (
          <button
            key={p.label}
            className={`preset-btn ${activePreset === p.label ? "active" : ""}`}
            onClick={() => applyPreset(p.label, p.params)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* 自定义筛选面板 */}
      {showFilters && (
        <div className="filter-panel">
          <div className="filter-grid">
            {[
              { label: "涨幅≥", key: "changePctMin" },
              { label: "涨幅≤", key: "changePctMax" },
              { label: "股价≥", key: "priceMin" },
              { label: "股价≤", key: "priceMax" },
              { label: "换手率≥", key: "turnoverMin" },
              { label: "换手率≤", key: "turnoverMax" },
              { label: "PE≥", key: "peMin" },
              { label: "PE≤", key: "peMax" },
              { label: "市值≥(亿)", key: "marketCapMin" },
              { label: "市值≤(亿)", key: "marketCapMax" },
              { label: "量比≥", key: "volumeRatioMin" },
              { label: "成交额≥(亿)", key: "amountMin", hint: "单位:亿元" },
              { label: "振幅≥%", key: "amplitudeMin" },
            ].map(item => (
              <div key={item.key} className="filter-field">
                <label>{item.label}</label>
                <input
                  type="number"
                  value={(f as any)[item.key]}
                  onChange={e => setF({ ...f, [item.key]: e.target.value })}
                  placeholder={item.hint || ""}
                />
              </div>
            ))}
          </div>
          <div className="filter-actions">
            <select
              value={filters.sortBy}
              onChange={e => setFilters({ ...filters, sortBy: e.target.value })}
              className="filter-select"
            >
              <option value="changePct">按涨跌幅</option>
              <option value="turnover">按换手率</option>
              <option value="totalMarketCap">按市值</option>
              <option value="price">按股价</option>
              <option value="amount">按成交额</option>
              <option value="pe">按市盈率</option>
              <option value="volumeRatio">按量比</option>
              <option value="amplitude">按振幅</option>
            </select>
            <select
              value={filters.order}
              onChange={e => setFilters({ ...filters, order: e.target.value })}
              className="filter-select"
            >
              <option value="desc">降序 ↓</option>
              <option value="asc">升序 ↑</option>
            </select>
            <button className="filter-apply" onClick={applyCustom}>开始筛选</button>
          </div>
        </div>
      )}

      {/* 结果统计 */}
      <div className="screener-stats">
        {loading ? "搜索中..." : `共 ${total} 只股票`}
      </div>

      {/* 错误提示 */}
      {error && <div className="screener-error">{error}</div>}

      {/* 结果表格 */}
      <div className="screener-table-wrap">
        <table className="screener-table">
          <thead>
            <tr>
              <th>代码</th>
              <th>名称</th>
              <th className="sortable" onClick={() => toggleSort("price")}>
                现价 {filters.sortBy === "price" ? (filters.order === "desc" ? "↓" : "↑") : ""}
              </th>
              <th className="sortable" onClick={() => toggleSort("changePct")}>
                涨幅 {filters.sortBy === "changePct" ? (filters.order === "desc" ? "↓" : "↑") : ""}
              </th>
              <th className="sortable" onClick={() => toggleSort("turnover")}>
                换手率 {filters.sortBy === "turnover" ? (filters.order === "desc" ? "↓" : "↑") : ""}
              </th>
              <th className="sortable" onClick={() => toggleSort("totalMarketCap")}>
                总市值 {filters.sortBy === "totalMarketCap" ? (filters.order === "desc" ? "↓" : "↑") : ""}
              </th>
              <th className="sortable" onClick={() => toggleSort("pe")}>
                PE {filters.sortBy === "pe" ? (filters.order === "desc" ? "↓" : "↑") : ""}
              </th>
              <th className="sortable" onClick={() => toggleSort("volumeRatio")}>
                量比 {filters.sortBy === "volumeRatio" ? (filters.order === "desc" ? "↓" : "↑") : ""}
              </th>
              <th>振幅</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="loading-cell">加载中...</td></tr>
            ) : results.length === 0 ? (
              <tr><td colSpan={9} className="loading-cell">无结果</td></tr>
            ) : (
              results.map((s, i) => (
                <tr key={s.code || i}>
                  <td className="cell-code">{s.code}</td>
                  <td className="cell-name">{s.name}</td>
                  <td className={`cell-price ${colorClass(s.change)}`}>{fmt(s.price)}</td>
                  <td className={`cell-pct ${colorClass(s.changePct)}`}>
                    {s.changePct > 0 ? "+" : ""}{fmt(s.changePct)}%
                  </td>
                  <td>{fmt(s.turnover)}%</td>
                  <td>{fmtLarge(s.totalMarketCap)}</td>
                  <td>{s.pe != null && s.pe > 0 ? fmt(s.pe) : "--"}</td>
                  <td>{s.volumeRatio != null ? fmt(s.volumeRatio) : "--"}</td>
                  <td>{s.amplitude != null ? fmt(s.amplitude) + "%" : "--"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 分页 */}
      {totalPages > 1 && (
        <div className="screener-pages">
          <button disabled={page <= 1} onClick={() => { setPage(page - 1); doSearch(page - 1); }}>上一页</button>
          <span>第 {page}/{totalPages} 页</span>
          <button disabled={page >= totalPages} onClick={() => { setPage(page + 1); doSearch(page + 1); }}>下一页</button>
        </div>
      )}
    </div>
  );
}
