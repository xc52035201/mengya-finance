import { useState, useEffect } from "react";

export default function AIReviewAnalysis() {
  const [opinionBilibili, setOpinionBilibili] = useState("");
  const [opinionDouyin, setOpinionDouyin] = useState("");
  const [opinionWechat, setOpinionWechat] = useState("");
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // 从 localStorage 读取观点数据
  useEffect(() => {
    try {
      const b = localStorage.getItem("opinion_bilibili_text");
      const d = localStorage.getItem("opinion_douyin_text");
      const w = localStorage.getItem("opinion_wechat_text");
      if (b) setOpinionBilibili(b);
      if (d) setOpinionDouyin(d);
      if (w) setOpinionWechat(w);
    } catch {
      // ignore
    }
  }, []);

  const startAnalysis = async () => {
    setLoading(true);
    setError("");
    setResult("");
    try {
      const res = await fetch("/api/ai/review-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          opinion_bilibili_text: opinionBilibili,
          opinion_douyin_text: opinionDouyin,
          opinion_wechat_text: opinionWechat,
        }),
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

  return (
    <div>
      <div className="flex-between">
        <h2 className="page-title">
          🤖 复盘分析
          <span className="badge">对标复盘记录分析</span>
        </h2>
      </div>

      <p style={{ color: "var(--text-secondary)", marginBottom: 16, fontSize: 13, lineHeight: 1.7 }}>
        对标复盘记录给出深度分析，结合已有观点数据（B站、抖音、公众号）进行综合研判。
      </p>

      {/* 已有观点数据展示 */}
      {(opinionBilibili || opinionDouyin || opinionWechat) ? (
        <div style={{ marginBottom: 16 }}>
          <div className="section-title" style={{ marginTop: 0 }}>📋 已有观点数据</div>
          {opinionBilibili && (
            <div className="review-card" style={{ marginBottom: 8 }}>
              <div className="review-header">
                <span className="review-title">📺 B站观点</span>
              </div>
              <div className="review-content" style={{ fontSize: 13 }}>
                {opinionBilibili.slice(0, 200)}
                {opinionBilibili.length > 200 && "..."}
              </div>
            </div>
          )}
          {opinionDouyin && (
            <div className="review-card" style={{ marginBottom: 8 }}>
              <div className="review-header">
                <span className="review-title">🎵 抖音观点</span>
              </div>
              <div className="review-content" style={{ fontSize: 13 }}>
                {opinionDouyin.slice(0, 200)}
                {opinionDouyin.length > 200 && "..."}
              </div>
            </div>
          )}
          {opinionWechat && (
            <div className="review-card" style={{ marginBottom: 8 }}>
              <div className="review-header">
                <span className="review-title">📱 公众号观点</span>
              </div>
              <div className="review-content" style={{ fontSize: 13 }}>
                {opinionWechat.slice(0, 200)}
                {opinionWechat.length > 200 && "..."}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="review-card" style={{ textAlign: "center", padding: 32, marginBottom: 16 }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>📭</div>
          <div style={{ color: "var(--text-dim)", fontSize: 13 }}>
            暂未从 localStorage 读取到观点数据。<br />
            请先在「观点」栏目中录入 B站/抖音/公众号观点内容。
          </div>
        </div>
      )}

      <button
        className="btn btn-primary"
        onClick={startAnalysis}
        disabled={loading}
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
