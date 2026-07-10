import { useState } from "react";

export default function AIProgress() {
  const [result, setResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const startAnalysis = async () => {
    setLoading(true);
    setError("");
    setResult("");
    try {
      const res = await fetch("/api/ai/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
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
          📈 进步总结
          <span className="badge">心得成长记录</span>
        </h2>
      </div>

      <p style={{ color: "var(--text-secondary)", marginBottom: 20, fontSize: 13, lineHeight: 1.7 }}>
        根据今日心得和以往的心得资料来总结您的交易成长历程，发现进步轨迹与待改进的方面。
      </p>

      {/* 功能说明卡片 */}
      <div className="home-profile" style={{ marginBottom: 20 }}>
        <div style={{ fontSize: 36 }}>🌱</div>
        <div className="profile-info">
          <h2 style={{ fontSize: 16, marginBottom: 4 }}>成长轨迹分析</h2>
          <p style={{ fontSize: 13, color: "var(--text-dim)", lineHeight: 1.7 }}>
            AI将综合分析您所有已记录的复盘心得、交易回顾，从多个维度评估您的交易进步情况，
            包括但不限于：交易纪律执行、心态变化、风险控制、策略成熟度等。
          </p>
        </div>
      </div>

      {/* 分析维度 */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>📋</div>
          <div className="stat-label">交易纪律</div>
        </div>
        <div className="stat-card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>🧠</div>
          <div className="stat-label">心态变化</div>
        </div>
        <div className="stat-card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>🛡️</div>
          <div className="stat-label">风险控制</div>
        </div>
        <div className="stat-card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>📈</div>
          <div className="stat-label">策略成熟度</div>
        </div>
        <div className="stat-card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>🎯</div>
          <div className="stat-label">目标达成</div>
        </div>
        <div className="stat-card" style={{ textAlign: "center" }}>
          <div style={{ fontSize: 28, marginBottom: 4 }}>💪</div>
          <div className="stat-label">综合进步</div>
        </div>
      </div>

      <button
        className="btn btn-primary"
        onClick={startAnalysis}
        disabled={loading}
        style={{ padding: "10px 28px", fontSize: 14 }}
      >
        {loading ? "⏳ 分析中..." : "🚀 开始分析"}
      </button>

      {error && (
        <div className="analysis-result" style={{ color: "var(--up)", borderColor: "var(--up)" }}>
          ⚠️ {error}
        </div>
      )}

      {result && !error && (
        <div className="analysis-result">
          {result}
        </div>
      )}
    </div>
  );
}
