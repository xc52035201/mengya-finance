import { Component, ReactNode } from "react";
import { Routes, Route } from "react-router-dom";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Reviews from "./pages/Reviews";
import AIAssistant from "./pages/AIAssistant";
import Trades from "./pages/Trades";
import Analytics from "./pages/Analytics";
import UpAnalysis from "./pages/UpAnalysis";

// 新页面
import OpinionBilibili from "./pages/OpinionBilibili";
import OpinionDouyin from "./pages/OpinionDouyin";
import OpinionWechat from "./pages/OpinionWechat";
import AIReviewAnalysis from "./pages/AIReviewAnalysis";
import AITradeAnalysis from "./pages/AITradeAnalysis";
import AIGuide from "./pages/AIGuide";
import AIProgress from "./pages/AIProgress";
import ReviewDaily from "./pages/ReviewDaily";
import ReviewThoughts from "./pages/ReviewThoughts";
import Watchlist from "./pages/Watchlist";
import Screener from "./pages/Screener";
import HistoryPage from "./pages/HistoryPage";

class ErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null };
  static getDerivedStateFromError(e: any) { return { error: e?.message || String(e) }; }
  componentDidCatch(e: any, info: any) {
    const msg = `[REACT-ERROR] ${e?.message || e}\n${info?.componentStack || ""}`.slice(0, 500);
    fetch("/api/ai/analyze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: "LOG:" + msg }) }).catch(() => { });
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 40, color: "#e74c3c", background: "#0a0e17", minHeight: "100vh", fontSize: 14 }}>
          <h2>⚠️ 页面渲染错误</h2>
          <pre style={{ marginTop: 16, color: "#8899b0", whiteSpace: "pre-wrap" }}>{this.state.error}</pre>
          <button
            style={{ marginTop: 16, padding: "8px 20px", background: "#4d9eff", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer" }}
            onClick={() => window.location.reload()}
          >
            刷新页面
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <Layout>
        <Routes>
          {/* 首页 */}
          <Route path="/" element={<Home />} />

          {/* 查股票 — 第二位置 */}
          <Route path="/watchlist" element={<Watchlist />} />

          {/* 智能选股 */}
          <Route path="/screener" element={<Screener />} />

          {/* 复盘（原有） */}
          <Route path="/reviews" element={<Reviews />} />

          {/* 复盘子栏目 */}
          <Route path="/review/daily" element={<ReviewDaily />} />
          <Route path="/review/thoughts" element={<ReviewThoughts />} />

          {/* AI（原有） */}
          <Route path="/ai" element={<AIAssistant />} />

          {/* AI子栏目 */}
          <Route path="/ai/review-analysis" element={<AIReviewAnalysis />} />
          <Route path="/ai/trade-analysis" element={<AITradeAnalysis />} />
          <Route path="/ai/guide" element={<AIGuide />} />
          <Route path="/ai/progress" element={<AIProgress />} />
          <Route path="/ai/history" element={<HistoryPage />} />

          {/* 交易 */}
          <Route path="/trades" element={<Trades />} />

          {/* 分析 */}
          <Route path="/analytics" element={<Analytics />} />

          {/* B站观点（原有重定向到子栏目） */}
          <Route path="/up" element={<UpAnalysis />} />

          {/* 观点子栏目 */}
          <Route path="/opinion/bilibili" element={<OpinionBilibili />} />
          <Route path="/opinion/douyin" element={<OpinionDouyin />} />
          <Route path="/opinion/wechat" element={<OpinionWechat />} />
        </Routes>
      </Layout>
    </ErrorBoundary>
  );
}
