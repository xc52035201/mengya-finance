import { useState, useEffect, useCallback } from "react";

interface WatchItem {
  id: number; stock_code: string; stock_name: string;
  note: string; added_at: string;
  group_id?: number; group_name?: string;
}

interface GroupItem {
  id: number; name: string; sort_order: number; stock_count?: number;
}

interface SearchResult {
  code: string; name: string; market: string;
}

interface StockAnalysis {
  stock_code: string; available: boolean; name?: string;
  indicators?: any;
}

interface OverviewData {
  stock_code: string; stock_name: string; price: number | null;
  sector: string; pct_5d: number | null; pct_30d: number | null;
  pct_180d: number | null; pct_1d: number | null;
}

export default function Watchlist() {
  // === 自选股 ===
  const [stocks, setStocks] = useState<WatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState("");

  // === 分组 ===
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [activeGroup, setActiveGroup] = useState<number | null>(null); // null = 全部
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  // === 全市股票搜索 ===
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [watchedCodes, setWatchedCodes] = useState<Set<string>>(new Set());

  // === 展开分析 ===
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [analyses, setAnalyses] = useState<Record<string, StockAnalysis>>({});
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [aiResults, setAiResults] = useState<Record<string, string>>({});
  const [aiLoading, setAiLoading] = useState<Record<string, boolean>>({});
  const [overview, setOverview] = useState<Record<string, OverviewData>>({});

  // === 导入区 ===
  const [importText, setImportText] = useState("");

  // === 组选择器状态 ===
  const [openSelector, setOpenSelector] = useState<number | null>(null);

  // === 加载函数 ===
  const loadStocks = useCallback(() => {
    setLoading(true);
    fetch("/api/watchlist").then(r => r.json()).then(d => {
      const list: WatchItem[] = d.data || [];
      setStocks(list);
      setWatchedCodes(new Set(list.map(s => s.stock_code)));
      setLoading(false);
      fetch("/api/watchlist/overview").then(r => r.json()).then(ov => {
        const m: Record<string, OverviewData> = {};
        (ov.data || []).forEach((o: OverviewData) => { m[o.stock_code] = o; });
        setOverview(m);
      }).catch(() => {});
    }).catch(() => setLoading(false));
  }, []);

  const loadGroups = useCallback(() => {
    fetch("/api/watchlist/groups").then(r => r.json()).then(d => {
      setGroups(d.data || []);
    }).catch(() => {});
  }, []);

  const loadAll = useCallback(() => {
    loadStocks();
    loadGroups();
  }, [loadStocks, loadGroups]);

  useEffect(loadAll, [loadAll]);

  // === 搜索全市股票 ===
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.trim().length < 1) {
      setSearchResults([]);
      setShowResults(false);
      return;
    }
    const timer = setTimeout(() => {
      setSearching(true);
      setShowResults(true);
      fetch(`/api/stocks/search?q=${encodeURIComponent(searchQuery.trim())}`)
        .then(r => r.json())
        .then(d => {
          const results = Array.isArray(d.data) ? d.data : [];
          setSearchResults(results);
          setSearching(false);
        })
        .catch(() => { setSearching(false); setSearchResults([]); });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // === 添加到自选股 ===
  const addToWatch = async (code: string, name: string) => {
    const res = await fetch("/api/watchlist/add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, name }),
    });
    if (res.ok) {
      setMsg(`✅ 已添加 ${name} (${code})`);
      loadStocks();
      setSearchQuery("");
      setShowResults(false);
    } else {
      const err = await res.json();
      setMsg(`⚠️ ${err.detail || "添加失败"}`);
    }
    setTimeout(() => setMsg(""), 3000);
  };

  // === 导入 ===
  const doImport = async () => {
    const lines = importText.trim().split("\n").filter(Boolean);
    const stocksData: { code: string; name: string }[] = [];
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length >= 1 && /^\d{6}$/.test(parts[0])) {
        stocksData.push({ code: parts[0], name: parts.slice(1).join(" ") || parts[0] });
      }
    }
    if (!stocksData.length) { setMsg("❌ 未识别到有效股票代码"); return; }
    const res = await fetch("/api/watchlist/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stocks: stocksData }),
    });
    const data = await res.json();
    setMsg(`✅ 导入 ${data.imported} 只，跳过 ${data.skipped} 只`);
    setImportText("");
    loadStocks();
    setTimeout(() => setMsg(""), 4000);
  };

  // === 删除 ===
  const doDelete = async (id: number) => {
    await fetch(`/api/watchlist/${id}`, { method: "DELETE" });
    setExpanded(prev => { const n = { ...prev }; delete n[id]; return n; });
    loadStocks();
  };

  // === 创建分组 ===
  const createGroup = async () => {
    if (!newGroupName.trim()) return;
    const res = await fetch("/api/watchlist/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newGroupName.trim() }),
    });
    if (res.ok) {
      loadGroups();
      setShowCreateGroup(false);
      setNewGroupName("");
    } else {
      const err = await res.json();
      setMsg(`⚠️ ${err.detail || "创建失败"}`);
      setTimeout(() => setMsg(""), 3000);
    }
  };

  // === 删除分组 ===
  const deleteGroup = async (id: number) => {
    await fetch(`/api/watchlist/groups/${id}`, { method: "DELETE" });
    if (activeGroup === id) setActiveGroup(null);
    loadGroups();
    loadStocks();
  };

  // === 设置分组 ===
  const setGroup = async (watchId: number, groupId: number | null) => {
    await fetch(`/api/watchlist/${watchId}/group`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ group_id: groupId }),
    });
    setOpenSelector(null);
    loadStocks();
    loadGroups();
  };

  // === 展开分析 ===
  const toggleExpand = async (item: WatchItem) => {
    if (expanded[item.id]) {
      setExpanded(prev => ({ ...prev, [item.id]: false }));
      return;
    }
    if (!analyses[item.stock_code]) {
      setLoadingId(item.id);
      try {
        const res = await fetch(`/api/stock-analysis/${item.stock_code}?period=3mo`);
        const data = await res.json();
        setAnalyses(prev => ({ ...prev, [item.stock_code]: data }));
      } catch { /* ignore */ }
      setLoadingId(null);
    }
    setExpanded(prev => ({ ...prev, [item.id]: true }));
  };

  // === AI 分析 ===
  const runAiAnalysis = async (code: string) => {
    if (aiLoading[code]) return;
    setAiLoading(prev => ({ ...prev, [code]: true }));
    setAiResults(prev => ({ ...prev, [code]: "" }));
    try {
      const res = await fetch(`/api/ai/stock/${code}/stream`, { method: "POST" });
      if (!res.ok) { setAiResults(prev => ({ ...prev, [code]: "⚠️ 请求失败" })); return; }
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.type === "text") {
              setAiResults(prev => ({ ...prev, [code]: (prev[code] || "") + data.text }));
            } else if (data.type === "status") {
              setAiResults(prev => ({ ...prev, [code]: data.text }));
            } else if (data.error) {
              setAiResults(prev => ({ ...prev, [code]: `⚠️ ${data.error}` }));
            }
          } catch { /* ignore */ }
        }
      }
    } catch {
      setAiResults(prev => ({ ...prev, [code]: "⚠️ 请求失败" }));
    }
    setAiLoading(prev => ({ ...prev, [code]: false }));
  };

  // === 过滤 ===
  const filtered = activeGroup === null
    ? stocks
    : stocks.filter(s => s.group_id === activeGroup);

  // === 样式 ===
  const color = (n: number | null | undefined) =>
    n !== null && n !== undefined ? (n > 0 ? "var(--up)" : n < 0 ? "var(--down)" : "var(--flat)") : undefined;
  const fmtPct = (n: number | null | undefined) =>
    n !== null && n !== undefined ? `${n > 0 ? "+" : ""}${n.toFixed(2)}%` : "-";
  const highlight = (text: string) => <>{text}</>;

  // === 分组名 ===
  const groupName = (gid?: number) => {
    if (!gid) return null;
    const g = groups.find(g => g.id === gid);
    return g?.name || null;
  };

  return (
    <div>
      <h2 className="page-title">🔍 查股票</h2>

      {/* 消息 */}
      {msg && <p style={{ fontSize: 13, marginBottom: 12, color: msg.startsWith("✅") ? "var(--down)" : "var(--up)", fontWeight: 600 }}>{msg}</p>}

      {/* ===== 全市股票搜索 ===== */}
      <div className="stock-search-wrapper">
        <div className="stock-search-bar">
          <span className="search-icon">🔍</span>
          <input
            className="search-input"
            type="text"
            placeholder="搜索全市股票（代码或名称）..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            onFocus={() => searchResults.length > 0 && setShowResults(true)}
          />
          {searchQuery && (
            <span className="search-clear" onClick={() => { setSearchQuery(""); setShowResults(false); }}>✕</span>
          )}
        </div>

        {showResults && (
          <div className="search-dropdown">
            {searching ? (
              <div className="search-loading">搜索中...</div>
            ) : searchResults.length === 0 ? (
              <div className="search-loading">未找到匹配股票</div>
            ) : (
              searchResults.slice(0, 15).map(r => (
                <div key={`${r.market}_${r.code}`} className="search-dropdown-item">
                  <span className="result-name">{r.name}</span>
                  <span className="result-code">{r.code}</span>
                  <span className="result-mkt">{r.market}</span>
                  {watchedCodes.has(r.code) ? (
                    <span className="result-action added">✓</span>
                  ) : (
                    <span className="result-action" onClick={() => addToWatch(r.code, r.name)}>+</span>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* ===== 导入区 ===== */}
      <details style={{ marginBottom: 16 }}>
        <summary style={{ fontSize: 13, color: "var(--text-dim)", cursor: "pointer", marginBottom: 8 }}>📥 从同花顺批量导入</summary>
        <div className="import-area" style={{ padding: 16 }}>
          <div className="import-text">粘贴同花顺自选股（代码+名称，每行一只）</div>
          <textarea className="import-input" placeholder="603938  三孚股份\n000001  平安银行" value={importText} onChange={e => setImportText(e.target.value)} rows={3} />
          <button className="btn btn-primary btn-sm" onClick={doImport} disabled={!importText.trim()}>导入自选股</button>
        </div>
      </details>

      {/* ===== 分组标签栏 ===== */}
      <div className="group-tabs">
        <div
          className={`group-tab ${activeGroup === null ? "active" : ""}`}
          onClick={() => setActiveGroup(null)}
        >
          全部 <span className="tab-count">{stocks.length}</span>
        </div>
        {groups.map(g => (
          <div
            key={g.id}
            className={`group-tab ${activeGroup === g.id ? "active" : ""}`}
            onClick={() => setActiveGroup(g.id)}
          >
            {g.name} <span className="tab-count">{g.stock_count || 0}</span>
            <span className="tab-remove" onClick={e => { e.stopPropagation(); deleteGroup(g.id); }}>✕</span>
          </div>
        ))}
        <div className="group-tab-add" onClick={() => setShowCreateGroup(true)} title="新建分组">+</div>
      </div>

      {/* ===== 自选股列表 ===== */}
      {loading ? (
        <p style={{ color: "var(--text-dim)", textAlign: "center", padding: 40 }}>加载中...</p>
      ) : stocks.length === 0 ? (
        <div className="import-area" style={{ cursor: "default", padding: "40px 20px" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>📭</div>
          <div style={{ fontSize: 14, color: "var(--text-dim)" }}>还没有自选股，在搜索框搜股票添加</div>
        </div>
      ) : (
        <div>
          <div className="flex-between" style={{ marginBottom: 10 }}>
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              {activeGroup ? `分组内 ${filtered.length} 只` : `共 ${stocks.length} 只`}
            </span>
          </div>

          {filtered.map(item => {
            const isOpen = expanded[item.id];
            const analysis = analyses[item.stock_code];
            const isLoading = loadingId === item.id;
            const aiResult = aiResults[item.stock_code];
            const isAiLoading = aiLoading[item.stock_code];
            const ov = overview[item.stock_code];
            const gName = groupName(item.group_id);

            return (
              <div key={item.id} className="watch-card" style={{ marginBottom: 8 }}>
                <div className="watch-card-header" onClick={() => toggleExpand(item)}>
                  <div className="watch-name-row">
                    <span className="watch-star">⭐</span>
                    <div>
                      <strong className="watch-name">{highlight(item.stock_name)}</strong>
                      <span className="watch-code" style={{ marginLeft: 8 }}>{highlight(item.stock_code)}</span>
                      {gName && <span className="stock-group-badge">{gName}</span>}
                      {ov && (
                        <div className="watch-meta">
                          <span className="watch-price">{ov.price ? `¥${ov.price.toFixed(2)}` : "--"}</span>
                          {ov.sector && <span className="watch-sector">{ov.sector}</span>}
                          {ov.pct_1d !== null && (
                            <span className={`watch-pct ${ov.pct_1d >= 0 ? "up" : "down"}`} style={{ marginLeft: 8 }}>
                              今 {ov.pct_1d >= 0 ? "+" : ""}{ov.pct_1d.toFixed(2)}%
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="watch-actions">
                    {ov && (
                      <div className="watch-periods">
                        {ov.pct_5d !== null && (
                          <span className={`watch-pct-tag ${ov.pct_5d >= 0 ? "up" : "down"}`}>
                            5日 {ov.pct_5d >= 0 ? "+" : ""}{ov.pct_5d.toFixed(1)}%
                          </span>
                        )}
                        {ov.pct_30d !== null && (
                          <span className={`watch-pct-tag ${ov.pct_30d >= 0 ? "up" : "down"}`}>
                            30日 {ov.pct_30d >= 0 ? "+" : ""}{ov.pct_30d.toFixed(1)}%
                          </span>
                        )}
                      </div>
                    )}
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

                {/* 操作行：分组 + 删除 */}
                <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 12px 8px" }}>
                  <div className="group-selector">
                    <button
                      className={`group-selector-btn ${item.group_id ? "has-group" : ""}`}
                      onClick={() => setOpenSelector(openSelector === item.id ? null : item.id)}
                    >
                      {item.group_id ? `📁 ${gName}` : "📁 分组"}
                    </button>
                    {openSelector === item.id && (
                      <div className="group-selector-dropdown">
                        <div
                          className={`group-selector-item ${!item.group_id ? "active" : ""}`}
                          onClick={() => setGroup(item.id, null)}
                        >
                          无分组
                        </div>
                        {groups.map(g => (
                          <div
                            key={g.id}
                            className={`group-selector-item ${item.group_id === g.id ? "active" : ""}`}
                            onClick={() => setGroup(item.id, g.id)}
                          >
                            {g.name}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <button className="btn btn-danger btn-sm" onClick={() => doDelete(item.id)} style={{ fontSize: 11, padding: "2px 10px", marginLeft: "auto" }}>
                    ✕ 删除
                  </button>
                </div>

                {isOpen && analysis?.available && (
                  <div className="watch-detail">
                    <div className="watch-detail-grid">
                      <div className="watch-detail-item">
                        <div className="wd-label">均线</div>
                        <div className="wd-value" style={{ fontSize: 11 }}>
                          MA5: ¥{analysis.indicators!.moving_averages.ma5?.toFixed(2) ?? "-"}<br />
                          MA10: ¥{analysis.indicators!.moving_averages.ma10?.toFixed(2) ?? "-"}<br />
                          MA20: ¥{analysis.indicators!.moving_averages.ma20?.toFixed(2) ?? "-"}
                        </div>
                      </div>
                      <div className="watch-detail-item">
                        <div className="wd-label">RSI</div>
                        <div className="wd-value">
                          <span className={`wd-tag ${analysis.indicators!.rsi.signal === "超买" ? "wd-danger" : analysis.indicators!.rsi.signal === "超卖" ? "wd-success" : "wd-neutral"}`}>
                            {analysis.indicators!.rsi.value}
                          </span>
                          <div style={{ fontSize: 10, color: "var(--text-dim)" }}>{analysis.indicators!.rsi.signal}</div>
                        </div>
                      </div>
                      <div className="watch-detail-item">
                        <div className="wd-label">MACD</div>
                        <div className="wd-value">
                          <span className={`wd-tag ${analysis.indicators!.macd.direction === "多头" ? "wd-bull" : "wd-bear"}`}>
                            {analysis.indicators!.macd.direction}
                          </span>
                          <div style={{ fontSize: 10, color: "var(--text-dim)" }}>柱: {analysis.indicators!.macd.histogram?.toFixed(2)}</div>
                        </div>
                      </div>
                      <div className="watch-detail-item">
                        <div className="wd-label">布林带</div>
                        <div className="wd-value">
                          <span className={`wd-tag ${analysis.indicators!.bollinger.position === "上轨之上" ? "wd-danger" : analysis.indicators!.bollinger.position === "下轨之下" ? "wd-success" : "wd-neutral"}`}>
                            {analysis.indicators!.bollinger.position}
                          </span>
                        </div>
                      </div>
                      <div className="watch-detail-item">
                        <div className="wd-label">涨跌幅</div>
                        <div className="wd-value" style={{ fontSize: 12 }}>
                          <span style={{ color: color(analysis.indicators!.performance?.pct_1d) }}>今日: {fmtPct(analysis.indicators!.performance?.pct_1d)}</span><br />
                          <span style={{ color: color(analysis.indicators!.performance?.pct_5d) }}>5日: {fmtPct(analysis.indicators!.performance?.pct_5d)}</span>
                        </div>
                      </div>
                      <div className="watch-detail-item">
                        <div className="wd-label">支撑/阻力</div>
                        <div className="wd-value" style={{ fontSize: 12 }}>
                          ¥{analysis.indicators!.support_resistance.support.toFixed(2)} / ¥{analysis.indicators!.support_resistance.resistance.toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <div className="watch-ai-actions">
                      <button
                        className="btn btn-sm"
                        onClick={() => runAiAnalysis(item.stock_code)}
                        disabled={isAiLoading}
                        style={{
                          background: isAiLoading ? "var(--bg-card)" : "linear-gradient(135deg, #4d9eff, #7c3aed)",
                          border: "none", color: "#fff", padding: "6px 16px", fontSize: 12
                        }}
                      >
                        {isAiLoading ? "⏳ AI分析中..." : "🤖 AI综合分析"}
                      </button>
                    </div>

                    {aiResult && (
                      <div className="ai-result-box" style={{ marginTop: 10 }}>
                        <div className="ai-result-content">{aiResult}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ===== 新建分组对话框 ===== */}
      {showCreateGroup && (
        <div className="create-group-overlay" onClick={() => setShowCreateGroup(false)}>
          <div className="create-group-dialog" onClick={e => e.stopPropagation()}>
            <h3>新建分组</h3>
            <input
              type="text"
              placeholder="输入分组名称（如：龙头、观察、长线）"
              value={newGroupName}
              onChange={e => setNewGroupName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && createGroup()}
              autoFocus
            />
            <div className="dialog-actions">
              <button className="btn btn-outline btn-sm" onClick={() => setShowCreateGroup(false)}>取消</button>
              <button className="btn btn-primary btn-sm" onClick={createGroup} disabled={!newGroupName.trim()}>创建</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
