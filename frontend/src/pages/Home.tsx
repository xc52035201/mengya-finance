import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";

interface MarketItem {
  code: string; name: string; price: string;
  change: string; changePct: string;
  high: string; low: string;
}

interface SectorItem {
  code: string; name: string; price: number; changePct: number;
  pct_180d?: number; pct_30d?: number; pct_5d?: number;
}

interface Stats {
  reviews: number;
  trades: number;
  stocks: number;
}

interface ReviewItem {
  id: number; title: string; content: string; trade_date: string; mood: string;
}

interface PerfData {
  total_realized_pnl: number;
  total_floating_pnl: number;
  buy_count: number;
  sell_count: number;
  total_trades: number;
}

interface SentimentData {
  shanghai: { up: number; down: number; flat: number; total: number };
  shenzhen: { up: number; down: number; flat: number; total: number };
  total: { up: number; down: number; flat: number; total: number };
  volume: { sh: number; sz: number; total: number };
  northbound: { sh_net: number; sz_net: number; total_net: number };
}

type LoadState = "loading" | "loaded" | "error";

export default function Home() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats>({ reviews: 0, trades: 0, stocks: 0 });
  const [perf, setPerf] = useState<PerfData | null>(null);
  const [market, setMarket] = useState<MarketItem[]>([]);
  const [latestReview, setLatestReview] = useState<ReviewItem | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [marketState, setMarketState] = useState<LoadState>("loading");
  const [quote, setQuote] = useState("");
  const [hotSectors, setHotSectors] = useState<SectorItem[]>([]);
  const [decliningSectors, setDecliningSectors] = useState<SectorItem[]>([]);
  const [recoveringSectors, setRecoveringSectors] = useState<SectorItem[]>([]);
  const [sectorStates, setSectorStates] = useState<Record<string, LoadState>>({ hot: "loading", declining: "loading", recovering: "loading" });
  const [sentiment, setSentiment] = useState<SentimentData | null>(null);

  // AI 助理
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMsg, setChatMsg] = useState("");
  const [chatHistory, setChatHistory] = useState<{role: string; text: string}[]>([
    { role: "assistant", text: "你好！我是萌芽理财小助手，可以帮你分析股票、大盘和板块 🚀" }
  ]);
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    setLoadState("loading");
    setMarketState("loading");
    Promise.all([
      fetch("/api/reviews?page=1&page_size=1").then(r => r.json()),
      fetch("/api/trades?page=1&page_size=1").then(r => r.json()),
      fetch("/api/stats").then(r => r.json()).catch(() => null),
      fetch("/api/market").then(r => r.json()).catch(() => ({ data: [] })),
      fetch("/api/quote/random").then(r => r.json()).catch(() => ({})),
      fetch("/api/market/sentiment").then(r => r.json()).catch(() => null),
    ]).then(([reviews, trades, analytics, mkt, q, sent]) => {
      setStats({
        reviews: reviews.total || 0,
        trades: trades.total || 0,
        stocks: analytics?.stock_performance?.length || 0,
      });
      setPerf({
        total_realized_pnl: analytics?.overview?.total_realized_pnl ?? 0,
        total_floating_pnl: analytics?.overview?.total_floating_pnl ?? 0,
        buy_count: analytics?.overview?.buy_count ?? 0,
        sell_count: analytics?.overview?.sell_count ?? 0,
        total_trades: analytics?.overview?.total_trades ?? 0,
      });
      if (reviews.data?.length > 0) {
        setLatestReview(reviews.data[0]);
      }
      setMarket(mkt?.data || []);
      if (q?.quote) setQuote(q.quote);
      if (sent) setSentiment(sent);
      setLoadState("loaded");
      setMarketState(mkt?.data?.length > 0 ? "loaded" : "error");
    }).catch(() => {
      setLoadState("error");
      setMarketState("error");
    });

    const fetchSectors = async (key: string, url: string) => {
      try {
        const res = await fetch(url);
        const data = await res.json();
        const items = data.data || data || [];
        if (key === "hot") setHotSectors(items);
        else if (key === "declining") setDecliningSectors(items);
        else setRecoveringSectors(items);
        setSectorStates(prev => ({ ...prev, [key]: "loaded" }));
      } catch {
        setSectorStates(prev => ({ ...prev, [key]: "error" }));
      }
    };
    fetchSectors("hot", "/api/sectors/hot");
    fetchSectors("declining", "/api/sectors/declining");
    fetchSectors("recovering", "/api/sectors/recovering");
  }, []);

  const getColor = (pct: string | number) => {
    if (typeof pct === "number") return pct > 0 ? "up" : pct < 0 ? "down" : "flat";
    if (pct.startsWith("+")) return "up";
    if (pct.startsWith("-")) return "down";
    return "flat";
  };

  const totalPnl = (perf?.total_realized_pnl ?? 0) + (perf?.total_floating_pnl ?? 0);

  const askAssistant = () => {
    if (!chatMsg.trim() || chatLoading) return;
    const q = chatMsg.trim();
    setChatMsg("");
    setChatLoading(true);
    setChatHistory(h => [...h, { role: "user", text: q }]);
    fetch("/api/ai/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: q,
        context: market.length > 0 ? JSON.stringify(market.map(m => `${m.name}: ${m.price} ${m.changePct}`)) : ""
      }),
    }).then(r => r.json()).then(d => {
      setChatHistory(h => [...h, { role: "assistant", text: d.answer || "😅 暂无法回答" }]);
      setChatLoading(false);
    }).catch(() => {
      setChatHistory(h => [...h, { role: "assistant", text: "😅 网络异常，请稍后再试" }]);
      setChatLoading(false);
    });
  };

  const fmtB = (v: number) => v >= 0 ? `${v.toFixed(2)}亿` : `${v.toFixed(2)}亿`;

  return (
    <div className="home">
      {/* ========== 品牌 Hero ========== */}
      <div className="home-hero">
        <div className="hero-brand">
          <div className="hero-logo">🌱</div>
          <div>
            <h1 className="hero-title">萌芽理财</h1>
            <p className="hero-subtitle">一个真实交易者的每日投资记录</p>
          </div>
        </div>
        <p className="hero-desc">
          每天复盘买卖点、分析板块轮动、用 AI 总结交易纪律。<br />
          不荐股，只展示真实的自己。
        </p>
        <div className="hero-cta">
          <a href="https://weibo.com/u/7225681983" target="_blank" rel="noreferrer" className="cta-weibo">
            📱 关注微博 <strong>@萌芽理财</strong>
            <span className="cta-hint">每日接收投研早报 →</span>
          </a>
        </div>
        {quote && <div className="hero-quote">💬 {quote}</div>}
      </div>

      {/* ========== 大盘行情 ========== */}
      <div className="section-header">
        <span className="section-title">📊 大盘行情</span>
        <span className="section-more" style={{ cursor: "pointer" }} onClick={() => navigate("/screener")}>
          智能选股 →
        </span>
      </div>
      <div className="market-dashboard">
        {marketState === "loading" ? (
          [1, 2, 3, 4].map(i => (
            <div key={i} className="mkt-card loading">
              <div className="mkt-name">加载中...</div>
              <div className="mkt-price">--</div>
            </div>
          ))
        ) : marketState === "error" || market.length === 0 ? (
          <>
            <div className="mkt-card"><div className="mkt-name">上证指数</div><div className="mkt-price mkt-flat">--</div><div className="mkt-change mkt-flat">-- --</div></div>
            <div className="mkt-card"><div className="mkt-name">深证成指</div><div className="mkt-price mkt-flat">--</div><div className="mkt-change mkt-flat">-- --</div></div>
            <div className="mkt-card"><div className="mkt-name">创业板指</div><div className="mkt-price mkt-flat">--</div><div className="mkt-change mkt-flat">-- --</div></div>
            <div className="mkt-card"><div className="mkt-name">科创50</div><div className="mkt-price mkt-flat">--</div><div className="mkt-change mkt-flat">-- --</div></div>
          </>
        ) : (
          market.map((idx) => {
            const color = getColor(idx.changePct);
            return (
              <div key={idx.code} className="mkt-card">
                <div className="mkt-name">{idx.name}</div>
                <div className={`mkt-price mkt-${color}`}>{idx.price}</div>
                <div className={`mkt-change mkt-${color}`}>
                  {idx.change} {idx.changePct}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ========== 大盘情绪仪表盘 ========== */}
      {sentiment && (
        <div className="sentiment-section">
          <div className="section-header">
            <span className="section-title">📈 市场情绪</span>
          </div>
          <div className="sentiment-grid">
            <div className="sentiment-card">
              <div className="sent-label">涨跌家数</div>
              <div className="sent-row">
                <span className="sent-up">↑ {sentiment.total.up}</span>
                <span className="sent-down">↓ {sentiment.total.down}</span>
                <span className="sent-flat">— {sentiment.total.flat}</span>
              </div>
              <div className="sent-sub">沪 {sentiment.shanghai.up}/{sentiment.shanghai.down} · 深 {sentiment.shenzhen.up}/{sentiment.shenzhen.down}</div>
            </div>
            <div className="sentiment-card">
              <div className="sent-label">北向资金</div>
              <div className={`sent-value ${sentiment.northbound.total_net >= 0 ? "up" : "down"}`}>
                {sentiment.northbound.total_net >= 0 ? "+" : ""}{fmtB(sentiment.northbound.total_net)}
              </div>
              <div className="sent-sub">沪股通 {fmtB(sentiment.northbound.sh_net)} · 深股通 {fmtB(sentiment.northbound.sz_net)}</div>
            </div>
            <div className="sentiment-card">
              <div className="sent-label">成交额</div>
              <div className="sent-value flat">
                {sentiment.volume.sh > 0 ? `${(sentiment.volume.sh / 10000).toFixed(0)}亿` : "--"}
              </div>
              <div className="sent-sub">沪市</div>
            </div>
          </div>
        </div>
      )}

      {/* ========== 板块赛道分析 ========== */}
      <div className="sector-section">
        <div className="section-header">
          <span className="section-title">🔥 板块赛道分析</span>
        </div>

        {/* Row 1: 热度最高 */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 8 }}>🔥 热度最高的行业板块</div>
          <div className="sector-row">
            {sectorStates.hot === "loading" ? (
              [1,2,3,4,5].map(i => (
                <div key={i} className="sector-card">
                  <div className="sector-name">加载中...</div>
                  <div className="sector-pct">--</div>
                </div>
              ))
            ) : sectorStates.hot === "error" || hotSectors.length === 0 ? (
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>暂无数据</span>
            ) : (
              hotSectors.slice(0, 5).map(s => (
                <div key={s.code} className="sector-card">
                  <div className="sector-name">{s.name}</div>
                  <div className={`sector-pct ${s.changePct > 0 ? "up" : s.changePct < 0 ? "down" : ""}`}>
                    {s.changePct > 0 ? "+" : ""}{s.changePct.toFixed(2)}%
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Row 2: 半年持续低迷 */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 8 }}>🧊 半年持续低迷板块</div>
          <div className="sector-row">
            {sectorStates.declining === "loading" ? (
              [1,2,3,4,5].map(i => (
                <div key={i} className="sector-card">
                  <div className="sector-name">加载中...</div>
                  <div className="sector-pct">--</div>
                </div>
              ))
            ) : sectorStates.declining === "error" || decliningSectors.length === 0 ? (
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>暂无数据</span>
            ) : (
              decliningSectors.slice(0, 5).map(s => {
                const pct = s.pct_180d ?? 0;
                return (
                  <div key={s.code} className="sector-card">
                    <div className="sector-name">{s.name}</div>
                    <div className={`sector-pct ${pct > 0 ? "up" : pct < 0 ? "down" : ""}`}>
                      {pct > 0 ? "+" : ""}{pct.toFixed(2)}%
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Row 3: 企稳回升 */}
        <div style={{ marginBottom: 0 }}>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 8 }}>🌱 企稳回升板块赛道</div>
          <div className="sector-row">
            {sectorStates.recovering === "loading" ? (
              [1,2,3,4,5].map(i => (
                <div key={i} className="sector-card">
                  <div className="sector-name">加载中...</div>
                  <div className="sector-pct">--</div>
                </div>
              ))
            ) : sectorStates.recovering === "error" || recoveringSectors.length === 0 ? (
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>暂无数据</span>
            ) : (
              recoveringSectors.slice(0, 5).map(s => {
                const pct = s.pct_30d ?? 0;
                return (
                  <div key={s.code} className="sector-card">
                    <div className="sector-name">{s.name}</div>
                    <div className={`sector-pct ${pct > 0 ? "up" : pct < 0 ? "down" : ""}`}>
                      {pct > 0 ? "+" : ""}{pct.toFixed(2)}%
                    </div>
                    <span className="sector-pct-tag recovering">企稳中</span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ========== 个人战绩 ========== */}
      {loadState === "loaded" && (
        <div className="home-performance">
          <div className="section-header">
            <span className="section-title">🏆 个人战绩</span>
          </div>
          <div className="perf-grid">
            <div className="perf-card perf-card-main" onClick={() => navigate("/analytics")}>
              <div className="perf-label">总盈亏</div>
              <div className={`perf-value ${totalPnl >= 0 ? "up" : "down"}`}>
                {totalPnl >= 0 ? "+" : ""}¥{Math.abs(totalPnl).toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </div>
              <div className="perf-sub">
                已实现: ¥{perf.total_realized_pnl.toLocaleString()} · 浮动: ¥{Math.abs(perf.total_floating_pnl).toLocaleString()}
              </div>
            </div>
            <div className="perf-card" onClick={() => navigate("/trades")}>
              <div className="perf-label">交易次数</div>
              <div className="perf-value">{perf.total_trades}</div>
              <div className="perf-sub">{perf.buy_count}次买入 / {perf.sell_count}次卖出</div>
            </div>
            <div className="perf-card" onClick={() => navigate("/analytics")}>
              <div className="perf-label">操作股票</div>
              <div className="perf-value">{stats.stocks}</div>
              <div className="perf-sub">只不同股票</div>
            </div>
            <div className="perf-card" onClick={() => navigate("/reviews")}>
              <div className="perf-label">复盘记录</div>
              <div className="perf-value">{stats.reviews}</div>
              <div className="perf-sub">篇交易复盘</div>
            </div>
          </div>
        </div>
      )}

      {/* ========== 最新复盘 ========== */}
      {latestReview && (
        <div className="home-review-preview" onClick={() => navigate("/reviews")}>
          <div className="section-header">
            <span className="section-title">📝 最新复盘</span>
            <span className="section-more">查看全部 →</span>
          </div>
          <div className="review-card">
            <div className="review-card-header">
              <span className="review-card-title">{latestReview.title}</span>
              <span className="review-card-date">{latestReview.trade_date}</span>
            </div>
            <div className="review-card-body">
              {latestReview.content.slice(0, 200)}
              {latestReview.content.length > 200 ? "..." : ""}
            </div>
          </div>
        </div>
      )}

      {/* ========== 快捷入口 ========== */}
      <div className="section-header">
        <span className="section-title">🚀 快捷入口</span>
      </div>
      <div className="quick-grid">
        <div className="quick-card" onClick={() => navigate("/reviews")}>
          <div className="quick-icon">📝</div>
          <div className="quick-label">写复盘</div>
        </div>
        <div className="quick-card" onClick={() => navigate("/ai/review-analysis")}>
          <div className="quick-icon">🤖</div>
          <div className="quick-label">AI 分析</div>
        </div>
        <div className="quick-card" onClick={() => navigate("/screener")}>
          <div className="quick-icon">🎯</div>
          <div className="quick-label">智能选股</div>
        </div>
        <div className="quick-card" onClick={() => navigate("/trades")}>
          <div className="quick-icon">💹</div>
          <div className="quick-label">导入交割单</div>
        </div>
        <div className="quick-card" onClick={() => navigate("/analytics")}>
          <div className="quick-icon">📈</div>
          <div className="quick-label">看数据</div>
        </div>
        <div className="quick-card" onClick={() => navigate("/ai/guide")}>
          <div className="quick-icon">🎯</div>
          <div className="quick-label">操作指南</div>
        </div>
      </div>

      {/* ========== AI 智能助理浮动气泡 ========== */}
      <div className={`ai-chat-bubble ${chatOpen ? "open" : ""}`} onClick={() => !chatOpen && setChatOpen(true)}>
        {chatOpen ? (
          <div className="ai-chat-panel" onClick={e => e.stopPropagation()}>
            <div className="ai-chat-header">
              <span>🤖 萌芽小助手</span>
              <button className="ai-chat-close" onClick={() => setChatOpen(false)}>✕</button>
            </div>
            <div className="ai-chat-body">
              {chatHistory.map((m, i) => (
                <div key={i} className={`chat-msg ${m.role}`}>
                  {m.text}
                </div>
              ))}
              {chatLoading && <div className="chat-msg assistant">思考中...</div>}
            </div>
            <div className="ai-chat-input-line">
              <input
                className="ai-chat-input"
                placeholder="问股票、大盘、板块..."
                value={chatMsg}
                onChange={e => setChatMsg(e.target.value)}
                onKeyDown={e => e.key === "Enter" && askAssistant()}
                disabled={chatLoading}
              />
              <button className="ai-chat-send" onClick={askAssistant} disabled={chatLoading}>发送</button>
            </div>
          </div>
        ) : (
          <div className="chat-bubble-icon">
            🤖
            <span className="chat-bubble-label">问股</span>
          </div>
        )}
      </div>
    </div>
  );
}
